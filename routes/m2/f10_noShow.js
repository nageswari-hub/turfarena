// Express router for the /api/m2 mount (M2-F10: No-Show Penalty & Grace Period Rules).
const express = require('express');
const mongoose = require('mongoose');
const Booking = require('../../models/Booking');
const { authMiddleware, requireRole } = require('../../middleware/auth');

const router = express.Router();

const noShowPolicySchema = new mongoose.Schema(
  {
    key: { type: String, default: 'default', unique: true },
    graceMinutes: { type: Number, default: 15, min: 0, max: 60 },
    excludeFromRefunds: { type: Boolean, default: true },
    penaltyNote: { type: String, default: 'Missed check-in past grace period', maxlength: 140 },
    updatedBy: { type: String, default: '' }
  },
  { timestamps: true }
);

const noShowRecordSchema = new mongoose.Schema(
  {
    bookingId: { type: String, required: true, unique: true, index: true },
    turfId: { type: String, required: true },
    date: { type: String, required: true },
    hour: { type: Number, required: true },
    teamName: { type: String, required: true },
    graceMinutesUsed: { type: Number, default: 15 },
    refundExcluded: { type: Boolean, default: true },
    markedBy: { type: String, default: '' },
    markedAt: { type: Date, default: Date.now }
  },
  { timestamps: true }
);

const NoShowPolicy = mongoose.models.M2NoShowPolicy || mongoose.model('M2NoShowPolicy', noShowPolicySchema);
const NoShowRecord = mongoose.models.M2NoShowRecord || mongoose.model('M2NoShowRecord', noShowRecordSchema);

async function getPolicy() {
  let policy = await NoShowPolicy.findOne({ key: 'default' }).lean();
  if (!policy) {
    policy = (await NoShowPolicy.create({ key: 'default' })).toObject();
  }
  return policy;
}

router.get('/noshow-policy', authMiddleware, requireRole('owner'), async (req, res, next) => {
  try {
    const [policy, records] = await Promise.all([
      getPolicy(),
      NoShowRecord.find({}).sort({ markedAt: -1 }).limit(100).lean()
    ]);
    res.json({ policy, records });
  } catch (err) {
    next(err);
  }
});

router.put('/noshow-policy', authMiddleware, requireRole('owner'), async (req, res, next) => {
  try {
    const graceMinutes = Number(req.body?.graceMinutes);
    if (!Number.isInteger(graceMinutes) || graceMinutes < 0 || graceMinutes > 60) {
      return res.status(400).json({ error: 'graceMinutes must be an integer between 0 and 60.' });
    }
    const excludeFromRefunds = req.body?.excludeFromRefunds !== false;
    const penaltyNote = String(req.body?.penaltyNote || 'Missed check-in past grace period').trim().slice(0, 140);

    const policy = await NoShowPolicy.findOneAndUpdate(
      { key: 'default' },
      { $set: { graceMinutes, excludeFromRefunds, penaltyNote, updatedBy: req.user.name } },
      { upsert: true, new: true }
    ).lean();

    res.json({ policy });
  } catch (err) {
    next(err);
  }
});

router.post('/bookings/:id/noshow', authMiddleware, requireRole('owner'), async (req, res, next) => {
  try {
    const bookingId = String(req.params.id || '').trim();
    const booking = await Booking.findOne({ id: bookingId });
    if (!booking) return res.status(404).json({ error: 'Booking not found.' });
    if (booking.status === 'cancelled' || booking.status === 'rain_refunded') {
      return res.status(400).json({ error: 'Closed or refunded booking cannot be marked no-show.' });
    }

    const existing = await NoShowRecord.findOne({ bookingId }).lean();
    if (existing) {
      return res.status(409).json({ error: 'Booking is already flagged as a no-show.', record: existing });
    }

    const policy = await getPolicy();
    const record = await NoShowRecord.create({
      bookingId: booking.id,
      turfId: booking.turfId,
      date: booking.date,
      hour: booking.hour,
      teamName: booking.teamName,
      graceMinutesUsed: policy.graceMinutes,
      refundExcluded: true,
      markedBy: req.user.name
    });

    booking.refundAmount = 0;
    booking.refundNote = `No-Show Penalty (${policy.graceMinutes}m grace expired — excluded from refunds)`;
    await booking.save();

    res.json({
      record: record.toObject(),
      booking: booking.toObject(),
      refundExcluded: true
    });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
module.exports.NoShowRecord = NoShowRecord;

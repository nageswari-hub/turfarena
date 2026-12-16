// Express router for the /api/m2 mount (M2-F15: Owner Split-Payment Follow-Up View).
const express = require('express');
const mongoose = require('mongoose');
const Booking = require('../../models/Booking');
const { authMiddleware, requireRole } = require('../../middleware/auth');

const router = express.Router();

const ownerNudgeSchema = new mongoose.Schema(
  {
    bookingId: { type: String, required: true, index: true },
    captainName: { type: String, required: true },
    unpaidShares: { type: Number, required: true },
    remainingAmount: { type: Number, required: true },
    note: { type: String, default: 'Owner payment reminder for pending split booking', maxlength: 140 },
    nudgedBy: { type: String, default: '' },
    nudgedAt: { type: Date, default: Date.now }
  },
  { timestamps: true }
);

const OwnerNudge = mongoose.models.M2OwnerNudge || mongoose.model('M2OwnerNudge', ownerNudgeSchema);

router.get('/pending-splits', authMiddleware, requireRole('owner'), async (req, res, next) => {
  try {
    const bookings = await Booking.find({ status: 'split_pending' })
      .sort({ date: 1, hour: 1 })
      .lean();

    const ids = bookings.map((b) => b.id);
    const nudges = ids.length
      ? await OwnerNudge.find({ bookingId: { $in: ids } }).sort({ nudgedAt: -1 }).lean()
      : [];

    const nudgeMap = new Map();
    for (const n of nudges) {
      if (!nudgeMap.has(n.bookingId)) {
        nudgeMap.set(n.bookingId, { lastNudgedAt: n.nudgedAt, nudgeCount: 0 });
      }
      nudgeMap.get(n.bookingId).nudgeCount += 1;
    }

    const pendingSplits = bookings.map((b) => {
      const paidAmount = (b.teammates || [])
        .filter((t) => t.paid)
        .reduce((sum, t) => sum + Number(t.amount || 0), 0);
      const remainingAmount = Math.max(0, Number(b.amount || 0) - paidAmount);
      const paidShares = (b.teammates || []).filter((t) => t.paid).length;
      const totalShares = b.splitTotalShares || (b.teammates || []).length || 1;
      const meta = nudgeMap.get(b.id) || { lastNudgedAt: null, nudgeCount: 0 };

      return {
        id: b.id,
        turfId: b.turfId,
        date: b.date,
        hour: b.hour,
        teamName: b.teamName,
        captainName: b.captainName,
        amount: b.amount,
        paidAmount,
        remainingAmount,
        paidShares,
        totalShares,
        splitLink: b.splitLink || '',
        lastNudgedAt: meta.lastNudgedAt,
        nudgeCount: meta.nudgeCount
      };
    });

    res.json({ pendingSplits });
  } catch (err) {
    next(err);
  }
});

router.post('/bookings/:id/nudge', authMiddleware, requireRole('owner'), async (req, res, next) => {
  try {
    const bookingId = String(req.params.id || '').trim();
    const booking = await Booking.findOne({ id: bookingId }).lean();
    if (!booking) return res.status(404).json({ error: 'Booking not found.' });
    if (booking.status !== 'split_pending') {
      return res.status(400).json({ error: 'Only pending split bookings can be nudged.' });
    }

    const paidAmount = (booking.teammates || [])
      .filter((t) => t.paid)
      .reduce((sum, t) => sum + Number(t.amount || 0), 0);
    const remainingAmount = Math.max(0, Number(booking.amount || 0) - paidAmount);
    const unpaidShares = (booking.teammates || []).filter((t) => !t.paid).length;
    const note = String(req.body?.note || 'Please complete pending teammate split shares before kickoff.')
      .trim()
      .slice(0, 140);

    const nudge = await OwnerNudge.create({
      bookingId: booking.id,
      captainName: booking.captainName,
      unpaidShares,
      remainingAmount,
      note,
      nudgedBy: req.user.name,
      nudgedAt: new Date()
    });

    res.status(201).json({
      nudge: nudge.toObject(),
      lastNudgedAt: nudge.nudgedAt
    });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
module.exports.OwnerNudge = OwnerNudge;

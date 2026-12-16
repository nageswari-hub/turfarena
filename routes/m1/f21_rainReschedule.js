// Mounted at /api/m1 alongside the other M1 routers.
const router = require('express').Router();
const { randomUUID } = require('crypto');
const { authMiddleware } = require('../../middleware/auth');
const { isPeakHour } = require('../../utils/slotPricing');
const Booking = require('../../models/Booking');
const Turf = require('../../models/Turf');
const SlotOverride = require('../../models/SlotOverride');
const RainAlert = require('../../models/RainAlert');
const SlotHold = require('../../models/SlotHold');
const User = require('../../models/User');
const Ledger = require('../../models/m1/WalletTransaction');

function reject(status, message) {
  throw Object.assign(new Error(message), { status });
}

function summary(b, turf) {
  return {
    id: b.id, bookingRef: b.bookingRef || b.id, turfId: b.turfId, turfName: turf.name,
    date: b.date, hour: b.hour, status: b.status, amount: b.amount, isPeak: b.isPeak,
    refundAmount: b.refundAmount || 0, refundNote: b.refundNote || ''
  };
}

async function eligibility(b, session = null) {
  if (b.rainRescheduledAt || !['confirmed', 'rain_refunded'].includes(b.status)) {
    return 'This booking is closed or already rescheduled.';
  }
  const original = { turfId: b.turfId, date: b.date, hour: b.hour };
  const override = await SlotOverride.exists({ ...original, status: 'rain_affected' }).session(session);
  if (!override) {
    const alert = await RainAlert.findOne({ bookingId: b.id, turfId: b.turfId }).session(session).lean();
    if (!alert || !Number.isFinite(alert.measuredRainfallMm) || !(alert.thresholdMm > 0) ||
        alert.measuredRainfallMm < alert.thresholdMm) return 'No verified rain disruption for this booking.';
  }
  if (b.status === 'confirmed' && !b.refundAmount) return null;
  if (b.status !== 'rain_refunded' || b.refundNote !== 'Rain Policy: 100% Instant Wallet Credit' ||
      !Number.isFinite(b.refundAmount) || b.refundAmount <= 0) {
    return 'The previous refund cannot be reversed automatically.';
  }
  const paid = (b.teammates || []).reduce((sum, t) => sum + (t.paid ? t.amount : 0), 0);
  if (paid < b.amount || Math.round(paid * 100) !== Math.round(b.refundAmount * 100)) {
    return 'The refunded payment does not cover this booking.';
  }
  const credits = await Ledger.find({ userId: b.playerId, bookingId: b.id, type: 'credit' })
    .select('amount reason').limit(2).session(session).lean();
  if (credits.length !== 1 || credits[0].amount !== b.refundAmount || !/rain/i.test(credits[0].reason)) {
    return 'The rain wallet credit could not be verified.';
  }
  return null;
}

router.get('/rain-eligible', authMiddleware, async (req, res, next) => {
  try {
    const rows = await Booking.find({
      playerId: req.user._id, status: { $in: ['confirmed', 'rain_refunded'] },
      rainRescheduledAt: { $exists: false }
    }).sort({ date: -1, hour: -1 }).lean();
    const bookings = [];
    let refundBlocked = false;
    for (const row of rows) {
      const reason = await eligibility(row);
      if (reason) {
        if (row.status === 'rain_refunded') refundBlocked = true;
        continue;
      }
      const turf = await Turf.findOne({ id: row.turfId, archived: { $ne: true } }).lean();
      if (turf) bookings.push(summary(row, turf));
    }
    res.set('Cache-Control', 'private, no-store').json({ bookings, refundBlocked });
  } catch (err) {
    next(err);
  }
});

async function reverseCredit(b, session) {
  const wallet = await User.collection.findOneAndUpdate(
    { _id: b.playerId, walletBalance: { $gte: b.refundAmount } },
    { $inc: { walletBalance: -b.refundAmount } },
    { session, returnDocument: 'after', includeResultMetadata: false, projection: { walletBalance: 1 } }
  );
  if (!Number.isFinite(wallet?.walletBalance)) reject(409, 'The rain credit is unavailable for reversal.');
  await Ledger.create([{
    userId: b.playerId, bookingId: b.id, type: 'debit', amount: b.refundAmount,
    reason: 'Rain credit reversed for free reschedule', balanceAfter: wallet.walletBalance
  }], { session });
  return wallet.walletBalance;
}

router.post('/bookings/:id/reschedule', authMiddleware, async (req, res, next) => {
  const { id } = req.params;
  const { newDate: date, newHour: hour, reverseAmount = 0 } = req.body || {};
  if (!/^[A-Za-z0-9_-]{1,96}$/.test(id) || typeof date !== 'string' ||
      !/^\d{4}-\d{2}-\d{2}$/.test(date) || !Number.isFinite(Date.parse(date)) ||
      new Date(date).toISOString().slice(0, 10) !== date ||
      !Number.isInteger(hour) || hour < 6 || hour > 23) {
    return res.status(400).json({ error: 'Invalid booking, date or hour.' });
  }
  const start = Date.parse(date + 'T' + String(hour).padStart(2, '0') + ':00:00+05:30');
  try {
    await Promise.all([Booking.init(), SlotHold.init()]);
    const result = await Booking.db.transaction(async session => {
      const owner = { id, playerId: req.user._id };
      const b = await Booking.findOne(owner).session(session).lean();
      if (!b) reject(404, 'Booking not found.');
      if (start <= Date.now() || (date === b.date && hour === b.hour)) reject(400, 'Choose a different future slot.');
      const reason = await eligibility(b, session);
      if (reason) reject(409, reason);
      if (reverseAmount !== (b.refundAmount || 0)) reject(409, 'Review the rain credit reversal before confirming.');
      const turf = await Turf.findOne({ id: b.turfId, archived: { $ne: true } }).session(session).lean();
      if (!turf) reject(404, 'Venue unavailable.');
      let availability;
      try {
        availability = require('../../utils/availability');
      } catch (err) {
        if (!(err instanceof SyntaxError) && err.code !== 'MODULE_NOT_FOUND') throw err;
        reject(503, 'Slot availability cannot be verified right now.');
      }
      const blocked = await availability.blockedHours(b.turfId, date);
      if (blocked.has(hour)) reject(409, 'This slot is unavailable: ' + blocked.get(hour).status);
      const other = await Booking.find({
        id: { $ne: id }, playerId: b.playerId, date, status: { $in: ['confirmed', 'split_pending'] }
      }).select('hour').session(session).lean();
      if (other.length >= 4 || other.some(slot => slot.hour === hour)) reject(409, 'This conflicts with your existing bookings.');

      // Serialize against checkout holds using their unique turf/date/hour key.
      const target = { turfId: b.turfId, date, hour };
      const holdId = randomUUID();
      await SlotHold.updateOne({ ...target, expiresAt: { $lte: new Date() } }, {
        $set: { holdId, userId: b.playerId, expiresAt: new Date(start) }
      }, { session, upsert: true });
      const walletBalance = b.refundAmount ? await reverseCredit(b, session) : undefined;
      // A persisted marker survives future weather alerts without changing the shared schema.
      const updated = await Booking.collection.findOneAndUpdate({
        ...owner, _id: b._id, date: b.date, hour: b.hour, status: b.status,
        rainRescheduledAt: { $exists: false }
      }, {
        $set: {
          date, hour, status: 'confirmed', isPeak: isPeakHour(turf, hour),
          rainRescheduledAt: new Date(), rainOriginalSlot: { date: b.date, hour: b.hour },
          refundAmount: 0, refundNote: '', updatedAt: new Date()
        },
        $inc: { __v: 1 }
      }, { session, returnDocument: 'after', includeResultMetadata: false });
      if (!updated) reject(409, 'Booking changed. Refresh before trying again.');
      await SlotHold.deleteOne({ ...target, holdId }, { session });
      return { booking: summary(updated, turf), additionalCharge: 0, reversedCredit: b.refundAmount || 0, walletBalance };
    });
    res.json(result);
  } catch (err) {
    if (err.code === 11000) return res.status(409).json({ error: 'Another player claimed that slot.' });
    if (err.status) return res.status(err.status).json({ error: err.message });
    next(err);
  }
});

module.exports = router;

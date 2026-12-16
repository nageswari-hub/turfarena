// Mounted at /api/m1, following the F13 router convention.
const router = require('express').Router();
const { authMiddleware } = require('../../middleware/auth');
const { selectedSlots, blockedHours } = require('../../utils/availability');
const { quoteSlots } = require('../../utils/slotPricing');
const Booking = require('../../models/Booking');
const SlotHold = require('../../models/SlotHold');
const Turf = require('../../models/Turf');

function validate(req, res, next) {
  const { turfId, startDate, hours, repeatWeeks } = req.body || {};
  if (!Number.isInteger(repeatWeeks) || repeatWeeks < 2 || repeatWeeks > 4) {
    return res.status(400).json({ error: 'Choose 2 to 4 weeks.' });
  }
  if (!Array.isArray(hours) || hours.length > 4) {
    return res.status(400).json({ error: 'Select 1 to 4 consecutive hours.' });
  }
  req.body.slots = hours.map(hour => ({ turfId, date: startDate, hour }));
  selectedSlots(req, res, next);
}

async function bookWeek(user, turf, date, hours, quote, receipt) {
  const day = { turfId: turf.id, date };
  const blocked = await blockedHours(turf.id, date, false);
  const conflict = hours.find(hour => blocked.has(hour));
  if (conflict !== undefined) return { reason: conflict + ':00 · ' + blocked.get(conflict).status };

  const holds = await SlotHold.find({
    ...day, hour: { $in: hours }, expiresAt: { $gt: new Date() }
  }).lean();
  if (holds.some(h => String(h.userId) !== String(user._id))) return { reason: 'In Checkout' };
  if (!receipt) return { reason: 'Verified payment and checkout required.', paymentRequired: true };

  const { holdId, transactionRef } = receipt;
  if (receipt.status !== 'paid' || typeof holdId !== 'string' || !holdId ||
      String(receipt.userId) !== String(user._id) || receipt.currency !== quote.currency ||
      receipt.amountPaise !== Math.round(quote.totalPayable * 100) ||
      typeof transactionRef !== 'string' || !transactionRef.trim()) {
    return { reason: 'Payment verification failed.', paymentRequired: true };
  }
  if (holds.length !== hours.length || holds.some(h => h.holdId !== holdId)) {
    return { reason: 'Checkout hold missing or expired.' };
  }

  const bookingRef = 'BK-' + holdId;
  const documents = quote.items.map(({ hour, totalPayable, isPeak }, index) => ({
    ...day, hour, isPeak, bookingRef, amount: totalPayable,
    id: bookingRef + (hours.length > 1 ? '-' + (index + 1) : ''),
    playerId: user._id, captainName: user.name, teamName: user.teamName || user.name,
    status: 'confirmed', paymentMode: 'full',
    ...(index === 0 && { paymentRef: transactionRef }),
    teammates: [{ name: user.name + ' (C)', paid: true, amount: totalPayable }]
  }));
  const owner = { userId: user._id, holdId };
  try {
    await Booking.init();
    await Booking.db.transaction(async session => {
      const count = await SlotHold.countDocuments(owner).session(session);
      if (count !== hours.length) throw new Error('HOLD_CHANGED');
      const result = await SlotHold.deleteMany({
        ...owner, ...day, hour: { $in: hours }, expiresAt: { $gt: new Date() }
      }, { session });
      if (result.deletedCount !== hours.length) throw new Error('HOLD_CHANGED');
      // Existing unique reservation and payment indexes arbitrate simultaneous submissions.
      await Booking.insertMany(documents, { session });
    });
    return { bookingRef, hours, totalPayable: quote.totalPayable };
  } catch (err) {
    if (err.code === 11000) return { reason: 'Slot or payment already used.' };
    if (err.message === 'HOLD_CHANGED') return { reason: 'Checkout hold expired or changed.' };
    throw err;
  }
}

router.post('/bookings/recurring', authMiddleware, validate, async (req, res, next) => {
  try {
    const { turfId, date: startDate, hours } = req.selection;
    const { repeatWeeks } = req.body;
    const start = new Date(startDate);
    const dates = Array.from({ length: repeatWeeks }, (_, week) => {
      const day = new Date(start);
      day.setUTCDate(day.getUTCDate() + week * 7);
      return day.toISOString().split('T')[0];
    });
    const today = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
    if (startDate < today || dates.some(date => date.length !== 10)) {
      return res.status(400).json({ error: 'Choose a valid start date from today onward.' });
    }
    const turf = await Turf.findOne({ id: turfId, archived: { $ne: true } }).lean();
    if (!turf) return res.status(404).json({ error: 'Venue not found.' });
    const quote = quoteSlots(turf, hours);
    const bookings = [];
    const skipped = [];
    for (const date of dates) {
      // Only server middleware can provide receipts. Never read them from the request body.
      const receipt = req.verifiedPayments?.[date] || (date === startDate ? req.verifiedPayment : undefined);
      const result = await bookWeek(req.user, turf, date, hours, quote, receipt);
      (result.reason ? skipped : bookings).push({ date, ...result });
    }
    res.json({ bookings, skipped, currency: quote.currency, estimatedTotal: Math.round(quote.totalPayable * 100) * repeatWeeks / 100 });
  } catch (err) {
    next(err);
  }
});

module.exports = router;

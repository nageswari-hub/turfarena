// Mounted at /api/m1 alongside the other M1 routers.
const router = require('express').Router();
const { authMiddleware } = require('../../middleware/auth');
const { selectedSlots, blockedHours } = require('../../utils/availability');
const { quoteSlots } = require('../../utils/slotPricing');
const Booking = require('../../models/Booking');
const SlotHold = require('../../models/SlotHold');
const Turf = require('../../models/Turf');
const User = require('../../models/User');
const WalletTransaction = require('../../models/m1/WalletTransaction');

function reject(status, message) {
  throw Object.assign(new Error(message), { status });
}

router.post('/bookings/wallet-pay', authMiddleware, selectedSlots, async (req, res, next) => {
  const { turfId, date, hours } = req.selection;
  const { holdId, expectedTotal } = req.body;
  if (typeof holdId !== 'string' || !/^[a-zA-Z0-9_-]{1,96}$/.test(holdId)) {
    return res.status(400).json({ error: 'A valid checkout hold is required.' });
  }
  const userId = req.user._id;
  const bookingRef = 'BK-' + holdId;
  const paymentRef = 'wallet-' + holdId;
  const start = Date.parse(date + 'T' + String(hours[0]).padStart(2, '0') + ':00:00+05:30');
  try {
    await Promise.all([Booking.init(), WalletTransaction.init()]);
    const result = await Booking.db.transaction(async session => {
      if (start <= Date.now()) reject(400, 'Choose a future slot.');
      const turf = await Turf.findOne({ id: turfId, archived: { $ne: true } }).session(session).lean();
      if (!turf) reject(404, 'Venue not found.');
      const quote = quoteSlots(turf, hours);
      const amount = quote.totalPayable;
      const cost = Math.round(amount * 100);
      if (!Number.isSafeInteger(cost) || cost <= 0 || quote.items.some(item => item.totalPayable <= 0)) {
        reject(503, 'Venue pricing is unavailable.');
      }
      if (expectedTotal !== undefined && expectedTotal !== amount) {
        reject(409, 'The price changed. Review the new quote before paying.');
      }

      const blocked = await blockedHours(turfId, date, false);
      if (hours.some(hour => blocked.has(hour))) reject(409, 'A selected slot is no longer available.');
      const existing = await Booking.find({
        playerId: userId, date, status: { $in: ['confirmed', 'split_pending'] }
      }).select('hour').session(session).lean();
      if (existing.some(b => hours.includes(b.hour))) reject(409, 'You already booked this hour.');
      if (existing.length + hours.length > 4) reject(400, 'Daily limit is four booked hours.');

      // F19 reads this same per-user field. Never initialize a missing wallet.
      const wallet = await User.collection.findOne({ _id: userId }, {
        session, projection: { walletBalance: 1 }
      });
      const balance = wallet?.walletBalance;
      const paise = Math.round(balance * 100);
      if (!Number.isFinite(balance) || !Number.isSafeInteger(paise)) {
        reject(503, 'Personal wallet unavailable.');
      }
      if (paise < cost) reject(400, 'Insufficient wallet balance.');
      const balanceAfter = (paise - cost) / 100;

      // Only this owner can consume the whole live hold, once. A failed write
      // restores the hold along with the original balance.
      const owner = { userId, holdId };
      const count = await SlotHold.countDocuments(owner).session(session);
      if (count !== hours.length) reject(409, 'Hold expired, changed or already used.');
      const consumed = await SlotHold.deleteMany({
        ...owner, turfId, date, hour: { $in: hours }, expiresAt: { $gt: new Date() }
      }, { session });
      if (consumed.deletedCount !== hours.length) reject(409, 'Checkout hold is no longer valid.');

      const debit = await User.collection.updateOne(
        { _id: userId, walletBalance: balance },
        { $set: { walletBalance: balanceAfter } }, { session }
      );
      if (debit.modifiedCount !== 1) reject(409, 'Balance changed. Please refresh your wallet.');

      const bookings = await Booking.insertMany(quote.items.map((item, index) => ({
        id: bookingRef + (hours.length > 1 ? '-' + (index + 1) : ''),
        bookingRef, playerId: userId, turfId, date, hour: item.hour,
        captainName: req.user.name, teamName: req.user.teamName || req.user.name,
        amount: item.totalPayable, isPeak: item.isPeak, status: 'confirmed', paymentMode: 'full',
        ...(index === 0 && { paymentRef }),
        teammates: [{ name: req.user.name, paid: true, amount: item.totalPayable }]
      })), { session });
      await WalletTransaction.create([{
        userId, type: 'debit', amount, bookingId: bookingRef,
        reason: 'Wallet booking · ' + turf.name + ' · ' + date, balanceAfter
      }], { session });
      return { status: 'confirmed', bookingRef, bookings, totalPayable: amount, walletBalance: balanceAfter };
    });
    res.status(201).json(result);
  } catch (err) {
    if (err.code === 11000) return res.status(409).json({ error: 'Slot or payment already used. Check your bookings.' });
    if (err.status) return res.status(err.status).json({ error: err.message });
    next(err);
  }
});

module.exports = router;

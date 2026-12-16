// Mounted at /api/m1 alongside the other M1 routers.
const router = require('express').Router();
const { authMiddleware } = require('../../middleware/auth');
const Booking = require('../../models/Booking');
const PlatformConfig = require('../../models/PlatformConfig');
const User = require('../../models/User');

function reject(status, message) {
  throw Object.assign(new Error(message), { status });
}

// F17 exports only its router. Match its kickoff time, paid shares and rounding
// using the booking and rules read in the cancellation transaction.
function refundFor(booking, rules) {
  const { fullRefundHours: full, partialRefundHours: partial, partialRefundPercent: percent } = rules || {};
  if (![full, partial, percent].every(Number.isFinite) || full < partial ||
      partial < 0 || percent < 0 || percent > 100) {
    reject(503, 'Cancellation rules are unavailable or invalid.');
  }
  const start = Date.parse(booking.date + 'T' + String(booking.hour).padStart(2, '0') + ':00:00');
  const hours = (start - Date.now()) / 3600000;
  const paid = (booking.teammates || []).filter(share => share.paid === true)
    .reduce((sum, share) => sum + Number(share.amount), 0);
  if (!Number.isInteger(booking.hour) || booking.hour < 0 || booking.hour > 23 ||
      !Number.isFinite(hours) || hours <= 0 || !Number.isFinite(paid) || paid <= 0) {
    reject(400, 'Only upcoming bookings with payments can be cancelled.');
  }
  const amount = Math.round(paid * 100) / 100;
  if (hours >= full) return amount;
  return hours >= partial ? Math.round(amount * percent / 100) : 0;
}

router.post('/bookings/:id/cancel', authMiddleware, async (req, res, next) => {
  const { id } = req.params;
  if (!/^[A-Za-z0-9_-]{1,96}$/.test(id)) return res.status(400).json({ error: 'Invalid booking ID.' });
  const owner = { id, playerId: req.user._id };
  try {
    const result = await Booking.db.transaction(async session => {
      const booking = await Booking.findOne(owner).session(session).lean();
      if (!booking) reject(404, 'Booking not found.');
      if (!['confirmed', 'split_pending'].includes(booking.status)) {
        reject(400, 'This booking has already been cancelled or closed.');
      }
      const config = await PlatformConfig.findOne({ key: 'default' }).select('rules').session(session).lean();
      const refundAmount = refundFor(booking, config?.rules);
      if (req.body?.expectedRefund !== undefined && req.body.expectedRefund !== refundAmount) {
        reject(409, 'The refund changed. Review the latest quote before confirming.');
      }

      // Cancelled rows leave the active reservation index and availability query.
      const changed = await Booking.updateOne(
        { ...owner, _id: booking._id, status: booking.status },
        { $set: { status: 'cancelled', refundAmount, refundNote: 'Self-service cancellation' },
          $inc: { __v: 1 } },
        { session }
      );
      if (changed.modifiedCount !== 1) reject(400, 'Booking already cancelled.');

      // Only credit an existing user-owned balance. Never create a wallet or
      // use the shared PlatformConfig demo balance.
      const wallet = await User.collection.findOneAndUpdate(
        { _id: req.user._id, walletBalance: { $type: 'number' } },
        { $inc: { walletBalance: refundAmount } },
        { session, returnDocument: 'after', includeResultMetadata: false, projection: { walletBalance: 1 } }
      );
      if (!Number.isFinite(wallet?.walletBalance)) {
        reject(503, 'Personal wallet unavailable. Your booking has not been cancelled.');
      }
      return {
        bookingId: id, status: 'cancelled', refundAmount, walletBalance: wallet.walletBalance,
        turfId: booking.turfId, date: booking.date, hour: booking.hour
      };
    });
    res.json(result);
  } catch (err) {
    if (err.status) return res.status(err.status).json({ error: err.message });
    next(err);
  }
});

module.exports = router;

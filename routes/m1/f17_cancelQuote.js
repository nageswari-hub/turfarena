// Mounted at /api/m1 alongside the other M1 routers.
const router = require('express').Router();
const { authMiddleware } = require('../../middleware/auth');
const Booking = require('../../models/Booking');
const PlatformConfig = require('../../models/PlatformConfig');
const Turf = require('../../models/Turf');

const active = ['confirmed', 'split_pending'];
const fields = 'id bookingRef turfId date hour status teammates.paid teammates.amount';
const hourMs = 3600000;

function eligibility(booking, now) {
  if (!active.includes(booking.status) || !Number.isInteger(booking.hour) ||
      booking.hour < 0 || booking.hour > 23) return null;
  // Match the existing cancellation route's server-local kickoff time.
  const start = Date.parse(booking.date + 'T' + String(booking.hour).padStart(2, '0') + ':00:00');
  if (!Number.isFinite(start) || start <= now) return null;
  const paid = (booking.teammates || []).filter(share => share.paid === true)
    .reduce((sum, share) => sum + Number(share.amount), 0);
  if (!Number.isFinite(paid) || paid <= 0) return null;
  return { paidAmount: Math.round(paid * 100) / 100, hoursRemaining: (start - now) / hourMs };
}

// History omits payment shares. Return only eligible rows without exposing teammates.
router.get('/cancel-eligible', authMiddleware, async (req, res, next) => {
  try {
    const rows = await Booking.find({ playerId: req.user._id, status: { $in: active } })
      .select(fields).sort({ date: 1, hour: 1 }).lean();
    const now = Date.now();
    const eligible = rows.filter(row => eligibility(row, now));
    const ids = [...new Set(eligible.map(row => row.turfId))];
    const turfs = ids.length ? await Turf.find({ id: { $in: ids } }, 'id name').lean() : [];
    const names = new Map(turfs.map(turf => [turf.id, turf.name]));
    const bookings = eligible.map(({ id, bookingRef, turfId, date, hour }) => ({
      id, bookingRef: bookingRef || id, turfName: names.get(turfId) || turfId, date, hour
    }));
    res.set('Cache-Control', 'private, no-store').json({ bookings });
  } catch (err) {
    next(err);
  }
});

router.get('/bookings/:id/cancel-quote', authMiddleware, async (req, res, next) => {
  res.set('Cache-Control', 'private, no-store');
  const { id } = req.params;
  if (!/^[A-Za-z0-9_-]{1,96}$/.test(id)) return res.status(400).json({ error: 'Invalid booking ID.' });
  try {
    const booking = await Booking.findOne({ id, playerId: req.user._id }).select(fields).lean();
    if (!booking) return res.status(404).json({ error: 'Booking not found.' });
    if (!active.includes(booking.status)) {
      return res.status(409).json({ error: 'This booking is already closed.' });
    }
    const config = await PlatformConfig.findOne({ key: 'default' }).select('rules').lean();
    const { fullRefundHours: full, partialRefundHours: partial, partialRefundPercent: percent } = config?.rules || {};
    if (![full, partial, percent].every(Number.isFinite) ||
        full < partial || partial < 0 || percent < 0 || percent > 100) {
      return res.status(503).json({ error: 'Cancellation rules are unavailable or invalid.' });
    }
    const eligible = eligibility(booking, Date.now());
    if (!eligible) return res.status(409).json({ error: 'Only upcoming bookings with payments are eligible.' });
    const { paidAmount, hoursRemaining } = eligible;
    let refundPercentage, applicableRule, cutoff;
    if (hoursRemaining >= full) {
      refundPercentage = 100;
      applicableRule = `At least ${full} hours before kickoff`;
      cutoff = full;
    } else if (hoursRemaining >= partial) {
      refundPercentage = percent;
      applicableRule = `At least ${partial} but less than ${full} hours before kickoff`;
      cutoff = partial;
    } else {
      refundPercentage = 0;
      applicableRule = `Less than ${partial} hours before kickoff`;
      cutoff = 0;
    }
    // Existing cancellation rounds partial refunds to whole rupees.
    const refundAmount = hoursRemaining >= full ? paidAmount : Math.round(paidAmount * refundPercentage / 100);
    res.json({
      bookingId: id, currency: 'INR', paidAmount, refundPercentage, refundAmount,
      applicableRule, hoursRemaining, nextChangeMs: Math.ceil((hoursRemaining - cutoff) * hourMs)
    });
  } catch (err) {
    next(err);
  }
});

module.exports = router;

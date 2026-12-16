// Mounted at /api/m1 alongside the other M1 routers.
const router = require('express').Router();
const jwt = require('jsonwebtoken');
const { authMiddleware } = require('../../middleware/auth');
const Booking = require('../../models/Booking');
const Turf = require('../../models/Turf');

const fields = 'id bookingRef turfId date hour amount status refundAmount teammates.paid teammates.amount';
const time = hour => String(hour).padStart(2, '0') + ':00';

function fullyPaid(booking) {
  if (booking.status !== 'confirmed' || booking.refundAmount > 0 || !(booking.amount > 0)) return false;
  // Booking creation and split settlement record paid amounts per teammate.
  const paid = (booking.teammates || []).reduce((sum, share) =>
    share.paid === true && share.amount > 0 ? sum + Number(share.amount) : sum, 0);
  return Math.round(paid * 100) >= Math.round(booking.amount * 100);
}

function expiration({ date, hour }) {
  if (!Number.isInteger(hour) || hour < 0 || hour > 23) return NaN;
  const start = Date.parse(date + 'T' + time(hour) + ':00+05:30');
  return Math.floor(start / 1000) + 3600;
}

function summary(booking, turf) {
  return {
    bookingId: booking.id, bookingRef: booking.bookingRef || booking.id,
    turfId: booking.turfId, turf: turf || booking.turfId, date: booking.date,
    startTime: time(booking.hour), endTime: time(booking.hour + 1)
  };
}

// F15 history does not expose payment shares. Filter here before showing a pass button.
router.get('/passes', authMiddleware, async (req, res, next) => {
  try {
    const today = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
    const rows = await Booking.find({
      playerId: req.user._id, status: 'confirmed', date: { $gte: today }
    }).select(fields).sort({ date: 1, hour: 1 }).lean();
    const eligible = rows.filter(b => fullyPaid(b) && expiration(b) * 1000 > Date.now());
    const ids = [...new Set(eligible.map(b => b.turfId))];
    const turfs = ids.length ? await Turf.find({ id: { $in: ids } }, 'id name').lean() : [];
    const names = new Map(turfs.map(t => [t.id, t.name]));
    res.set('Cache-Control', 'private, no-store').json({
      bookings: eligible.map(b => summary(b, names.get(b.turfId)))
    });
  } catch (err) {
    next(err);
  }
});

router.get('/bookings/:id/pass', authMiddleware, async (req, res, next) => {
  res.set('Cache-Control', 'private, no-store');
  const { id } = req.params;
  if (!/^[A-Za-z0-9_-]{1,96}$/.test(id)) return res.status(400).json({ error: 'Invalid booking ID.' });
  try {
    const booking = await Booking.findOne({ id, playerId: req.user._id }).select(fields).lean();
    if (!booking) return res.status(404).json({ error: 'Booking not found.' });
    if (!fullyPaid(booking)) {
      return res.status(409).json({ error: 'A confirmed, fully paid booking is required.' });
    }
    const exp = expiration(booking);
    if (!Number.isFinite(exp) || exp * 1000 <= Date.now()) {
      return res.status(410).json({ error: 'The check-in window has ended.' });
    }
    const secret = process.env.CHECKIN_SECRET;
    if (!secret?.trim()) return res.status(503).json({ error: 'Pass signing is not configured.' });
    const turf = await Turf.findOne({ id: booking.turfId }, 'name').lean();
    const token = jwt.sign({ bookingId: booking.id, exp }, secret, {
      algorithm: 'HS256', audience: 'check-in', noTimestamp: true
    });
    res.json({ ...summary(booking, turf?.name), token, expiresAt: new Date(exp * 1000) });
  } catch (err) {
    next(err);
  }
});

module.exports = router;

// Mounted at /api/m1, following the other M1 routers.
const router = require('express').Router();
const { authMiddleware } = require('../../middleware/auth');
const Booking = require('../../models/Booking');
const Turf = require('../../models/Turf');

const filters = new Map([
  ['all', {}],
  ['confirmed', { status: 'confirmed' }],
  ['split', { status: 'split_pending' }],
  ['refunded', { $or: [
    { status: 'rain_refunded' },
    { status: 'cancelled', refundAmount: { $gt: 0 } }
  ] }]
]);

function positiveInteger(value) {
  return typeof value === 'string' && /^[1-9]\d*$/.test(value) && Number.isSafeInteger(Number(value));
}

router.get('/bookings/mine', authMiddleware, async (req, res, next) => {
  const { status = 'all', page = '1', limit = '10' } = req.query;
  const filter = typeof status === 'string' && filters.get(status.toLowerCase() || 'all');
  if (!filter) return res.status(400).json({ error: 'Choose All, Confirmed, Split or Refunded.' });
  if (!positiveInteger(page) || !positiveInteger(limit)) {
    return res.status(400).json({ error: 'Page and limit must be positive integers.' });
  }
  const currentPage = Number(page);
  const pageSize = Math.min(Number(limit), 50);
  const offset = (currentPage - 1) * pageSize;
  if (!Number.isSafeInteger(offset)) return res.status(400).json({ error: 'Page number is too large.' });

  try {
    const query = { playerId: req.user._id, ...filter };
    const [totalRecords, rows] = await Promise.all([
      Booking.countDocuments(query),
      Booking.find(query).select('id bookingRef turfId date hour amount status refundAmount createdAt -_id')
        .sort({ createdAt: -1, _id: -1 }).skip(offset).limit(pageSize).lean()
    ]);
    const ids = [...new Set(rows.map(row => row.turfId))];
    const turfs = ids.length ? await Turf.find({ id: { $in: ids } }, 'id name').lean() : [];
    const names = new Map(turfs.map(turf => [turf.id, turf.name]));
    const bookings = rows.map(row => ({
      ...row,
      bookingRef: row.bookingRef || row.id,
      turfName: names.get(row.turfId) || row.turfId
    }));
    res.set('Cache-Control', 'private, no-store').json({
      totalRecords, totalPages: Math.ceil(totalRecords / pageSize), currentPage, bookings
    });
  } catch (err) {
    next(err);
  }
});

module.exports = router;

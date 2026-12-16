// Mounted at /api/m1 alongside the other M1 routers.
const router = require('express').Router();
const { authMiddleware } = require('../../middleware/auth');
const Review = require('../../models/m1/Review');
const Booking = require('../../models/Booking');
const Turf = require('../../models/Turf');

function completed(booking) {
  if (booking.status !== 'confirmed' || !Number.isInteger(booking.hour) ||
      booking.hour < 0 || booking.hour > 23) return false;
  const start = Date.parse(booking.date + 'T' + String(booking.hour).padStart(2, '0') + ':00:00+05:30');
  return start + 3600000 <= Date.now();
}

router.get('/review-eligible', authMiddleware, async (req, res, next) => {
  try {
    const rows = await Booking.find({ playerId: req.user._id, status: 'confirmed' })
      .select('id turfId date hour status -_id').sort({ date: -1, hour: -1 }).lean();
    const finished = rows.filter(completed);
    const reviewed = new Set(await Review.distinct('bookingId', {
      bookingId: { $in: finished.map(b => b.id) }
    }));
    res.set('Cache-Control', 'private, no-store').json({
      bookings: finished.filter(b => !reviewed.has(b.id))
    });
  } catch (err) {
    next(err);
  }
});

async function checkTurf(req, res, next) {
  res.set('Cache-Control', 'private, no-store');
  const { id } = req.params;
  if (!/^[a-z0-9][a-z0-9_-]{0,63}$/i.test(id)) return res.status(400).json({ error: 'Invalid turf ID.' });
  try {
    if (!await Turf.exists({ id })) return res.status(404).json({ error: 'Turf not found.' });
    next();
  } catch (err) {
    next(err);
  }
}

router.get('/turfs/:id/reviews', authMiddleware, checkTurf, async (req, res, next) => {
  try {
    const [result] = await Review.aggregate([
      { $match: { turfId: req.params.id } },
      { $sort: { createdAt: -1, _id: -1 } },
      { $facet: {
        totals: [{ $group: { _id: null, average: { $avg: '$rating' }, count: { $sum: 1 } } }],
        reviews: [{ $limit: 10 }, { $project: { _id: 0, rating: 1, comment: 1, createdAt: 1 } }]
      } }
    ]);
    const totals = result.totals[0];
    res.json({
      averageRating: totals ? Number(totals.average.toFixed(2)) : null,
      reviewCount: totals?.count || 0,
      reviews: result.reviews
    });
  } catch (err) {
    next(err);
  }
});

router.post('/turfs/:id/reviews', authMiddleware, checkTurf, async (req, res, next) => {
  const { bookingId, rating, comment = '' } = req.body || {};
  const turfId = req.params.id;
  if (typeof bookingId !== 'string' || !/^[a-z0-9_-]{1,96}$/i.test(bookingId)) {
    return res.status(400).json({ error: 'Select a valid booking.' });
  }
  if (!Number.isInteger(rating) || rating < 1 || rating > 5) {
    return res.status(400).json({ error: 'Choose a rating from 1 to 5 stars.' });
  }
  if (typeof comment !== 'string' || comment.length > 1000) {
    return res.status(400).json({ error: 'Comments must be at most 1,000 characters.' });
  }
  try {
    const booking = await Booking.findOne({ id: bookingId, turfId, playerId: req.user._id })
      .select('date hour status').lean();
    if (!booking) return res.status(404).json({ error: 'Booking not found for this turf.' });
    if (!completed(booking)) return res.status(400).json({ error: 'Only completed bookings can be reviewed.' });
    await Review.init();
    const review = await Review.create({ userId: req.user._id, turfId, bookingId, rating, comment });
    res.status(201).json({ rating: review.rating, comment: review.comment, createdAt: review.createdAt });
  } catch (err) {
    if (err.code === 11000) return res.status(409).json({ error: 'This booking has already been reviewed.' });
    next(err);
  }
});

module.exports = router;

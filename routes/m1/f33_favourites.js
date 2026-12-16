// Mounted at /api/m1 alongside the other M1 routers.
const router = require('express').Router();
const { authMiddleware } = require('../../middleware/auth');
const FavouriteTurf = require('../../models/m1/FavouriteTurf');
const Turf = require('../../models/Turf');
const Venue = require('../../models/Venue');
const Review = require('../../models/m1/Review');

const validTurfId = id => typeof id === 'string' && /^[a-z0-9][a-z0-9_-]{0,63}$/i.test(id);

async function getRatingMap(turfIds) {
  if (!turfIds.length) return new Map();
  const rows = await Review.aggregate([
    { $match: { turfId: { $in: turfIds } } },
    { $group: { _id: '$turfId', averageRating: { $avg: '$rating' }, reviewCount: { $sum: 1 } } }
  ]);
  return new Map(rows.map(r => [
    r._id,
    {
      averageRating: Number(r.averageRating.toFixed(2)),
      reviewCount: r.reviewCount
    }
  ]));
}

function formatTurfDetails(turf, location, ratingInfo, savedAt) {
  return {
    id: turf.id,
    name: turf.name,
    surface: turf.surface,
    size: turf.size,
    dimensions: turf.dimensions || '',
    location: location || '',
    offPeakRate: turf.offPeakRate,
    peakRate: turf.peakRate,
    peakStart: turf.peakStart,
    peakEnd: turf.peakEnd,
    averageRating: ratingInfo ? ratingInfo.averageRating : null,
    reviewCount: ratingInfo ? ratingInfo.reviewCount : 0,
    savedAt: savedAt || null
  };
}

router.get('/favourites', authMiddleware, async (req, res, next) => {
  res.set('Cache-Control', 'private, no-store');
  try {
    const saved = await FavouriteTurf.find({ userId: req.user._id })
      .sort({ createdAt: -1 })
      .lean();

    const turfIds = saved.map(f => f.turfId);
    if (!turfIds.length) {
      return res.json({ favourites: [], turfIds: [] });
    }

    const [turfs, venue, ratingMap] = await Promise.all([
      Turf.find({ id: { $in: turfIds }, archived: { $ne: true } }).lean(),
      Venue.findOne({ key: 'default' }).select('complexName address -_id').lean(),
      getRatingMap(turfIds)
    ]);

    const turfById = new Map(turfs.map(t => [t.id, t]));
    const location = venue?.address || venue?.complexName || '';

    const favourites = [];
    for (const entry of saved) {
      const turf = turfById.get(entry.turfId);
      if (!turf) continue;
      favourites.push(formatTurfDetails(turf, location, ratingMap.get(turf.id), entry.createdAt));
    }

    res.json({
      favourites,
      turfIds: favourites.map(f => f.id)
    });
  } catch (err) {
    next(err);
  }
});

router.post('/favourites/:turfId', authMiddleware, async (req, res, next) => {
  res.set('Cache-Control', 'private, no-store');
  const { turfId } = req.params;
  if (!validTurfId(turfId)) {
    return res.status(400).json({ error: 'Invalid turf ID.' });
  }

  try {
    const turf = await Turf.findOne({ id: turfId, archived: { $ne: true } }).lean();
    if (!turf) {
      return res.status(404).json({ error: 'Turf not found.' });
    }

    await FavouriteTurf.init();
    const created = await FavouriteTurf.create({ userId: req.user._id, turfId });

    const [venue, ratingMap] = await Promise.all([
      Venue.findOne({ key: 'default' }).select('complexName address -_id').lean(),
      getRatingMap([turfId])
    ]);
    const location = venue?.address || venue?.complexName || '';

    res.status(201).json({
      favourite: formatTurfDetails(turf, location, ratingMap.get(turfId), created.createdAt)
    });
  } catch (err) {
    if (err.code === 11000) {
      return res.status(409).json({ error: 'Turf is already in your favourites.' });
    }
    next(err);
  }
});

router.delete('/favourites/:turfId', authMiddleware, async (req, res, next) => {
  res.set('Cache-Control', 'private, no-store');
  const { turfId } = req.params;
  if (!validTurfId(turfId)) {
    return res.status(400).json({ error: 'Invalid turf ID.' });
  }

  try {
    const deleted = await FavouriteTurf.findOneAndDelete({
      userId: req.user._id,
      turfId
    }).lean();

    if (!deleted) {
      return res.status(404).json({ error: 'Favourite turf not found.' });
    }

    res.json({ deleted: true, turfId });
  } catch (err) {
    next(err);
  }
});

module.exports = router;

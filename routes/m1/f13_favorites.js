// Express router for the /api/m1 mount.
const router = require('express').Router();
const mongoose = require('mongoose');
const { authMiddleware } = require('../../middleware/auth');
const { validTurfId } = require('../../utils/availability');
const Turf = require('../../models/Turf');
const Booking = require('../../models/Booking');

const schema = new mongoose.Schema({
  userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  turfId: { type: String, required: true }
});
schema.index({ userId: 1, turfId: 1 }, { unique: true });
const Favorite = mongoose.models.M1Favorite || mongoose.model('M1Favorite', schema);

function authenticated(action) {
  return [authMiddleware, async (req, res, next) => {
    try {
      res.set('Cache-Control', 'private, no-store');
      await action(req, res);
    } catch (err) {
      next(err);
    }
  }];
}

// Fetch all star states without one request per venue.
router.get('/favorites', ...authenticated(async (req, res) => {
  const turfIds = await Favorite.distinct('turfId', { userId: req.user._id });
  res.json({ turfIds });
}));

async function favorite(req, res) {
  const { turfId } = req.params;
  if (!validTurfId(turfId)) return res.status(400).json({ error: 'Invalid turf ID.' });
  if (!await Turf.exists({ id: turfId, archived: { $ne: true } })) {
    return res.status(404).json({ error: 'Venue not found.' });
  }
  const key = { userId: req.user._id, turfId };
  if (req.method === 'GET') {
    return res.json({ turfId, favorite: Boolean(await Favorite.exists(key)) });
  }
  const desired = req.body?.favorite;
  if (desired !== undefined && typeof desired !== 'boolean') {
    return res.status(400).json({ error: 'Favorite must be true or false.' });
  }
  const add = desired ?? !await Favorite.exists(key);
  if (add) {
    await Favorite.updateOne(key, { $setOnInsert: key }, { upsert: true });
  } else {
    await Favorite.deleteOne(key);
  }
  res.json({ turfId, favorite: add });
}

router.get('/favorites/:turfId', ...authenticated(favorite));
router.post('/favorites/:turfId', ...authenticated(favorite));

router.get('/last-booking', ...authenticated(async (req, res) => {
  const owned = { playerId: req.user._id, status: 'confirmed' };
  const activeIds = await Turf.distinct('id', { archived: { $ne: true } });
  const latest = await Booking.findOne({
    ...owned, turfId: { $in: activeIds }, hour: { $gte: 6, $lte: 23 }
  }).sort({ createdAt: -1, _id: -1 }).select('turfId date hour bookingRef').lean();
  if (!latest) return res.json({ booking: null });
  const { turfId, date, hour, bookingRef } = latest;
  const hours = bookingRef ? await Booking.distinct('hour', {
    ...owned, bookingRef, turfId, date, hour: { $gte: 6, $lte: 23 }
  }) : [hour];
  res.json({ booking: { turfId, date, hours: hours.sort((a, b) => a - b) } });
}));

module.exports = router;

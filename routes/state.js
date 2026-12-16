const express = require('express');
const Turf = require('../models/Turf');
const { validTurfId, validDate, blockedHours } = require('../utils/availability');
const { isPeakHour, getSlotPrice, quoteSlots } = require('../utils/slotPricing');
const { isDbConnected } = require('../config/db');
const { getHydratedState, resetDemoData } = require('../utils/seed');

const router = express.Router();
router.use('/slots', require('./slotHolds'));

router.get('/health', (req, res) => {
  res.json({
    ok: true,
    dbConnected: isDbConnected(),
    database: 'mongodb-atlas'
  });
});

router.get('/turfs', async (req, res, next) => {
  const { search = '', sport = '', maxRate } = req.query;
  if (typeof search !== 'string' || search.length > 100 || /[\x00-\x1f]/.test(search)) {
    return res.status(400).json({ error: 'Search must be text up to 100 characters.' });
  }
  if (typeof sport !== 'string' || !['', 'all', '7v7', '5v5', 'box cricket'].includes(sport.toLowerCase())) {
    return res.status(400).json({ error: 'Choose All, 7v7, 5v5 or Box Cricket.' });
  }
  const filter = { archived: { $ne: true } };
  if (search.trim()) {
    filter.name = new RegExp(search.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
  }
  if (sport && sport.toLowerCase() !== 'all') {
    filter.size = new RegExp('\\b' + sport + '\\b', 'i');
  }
  if (maxRate !== undefined) {
    if (typeof maxRate !== 'string' || !/^\d+(?:\.\d{1,2})?$/.test(maxRate) ||
        Number(maxRate) > Number.MAX_SAFE_INTEGER) {
      return res.status(400).json({ error: 'Enter a non-negative hourly price.' });
    }
    filter.offPeakRate = { $lte: Number(maxRate) };
  }
  try {
    res.json(await Turf.find(filter).sort({ id: 1 }).lean());
  } catch (err) {
    next(err);
  }
});

router.get('/turfs/:id', async (req, res, next) => {
  const { id } = req.params;
  if (!validTurfId(id)) {
    return res.status(400).json({ error: 'Invalid turf ID.' });
  }
  try {
    const turf = await Turf.findOne({ id, archived: { $ne: true } }, '-_id -__v');
    if (!turf) return res.status(404).json({ error: 'Venue not found.' });
    res.json({ ...turf.toObject(), sport: turf.size });
  } catch (err) {
    next(err);
  }
});

router.get('/slots/quote', async (req, res, next) => {
  const { turfId, hours } = req.query;
  if (!validTurfId(turfId)) return res.status(400).json({ error: 'Invalid turf ID.' });
  if (typeof hours !== 'string' || !/^(?:0?[6-9]|1\d|2[0-3])(?:,(?:0?[6-9]|1\d|2[0-3])){0,17}$/.test(hours)) {
    return res.status(400).json({ error: 'Select comma-separated hours from 6 to 23.' });
  }
  const selected = hours.split(',').map(Number);
  if (new Set(selected).size !== selected.length) {
    return res.status(400).json({ error: 'Select each hour only once.' });
  }
  try {
    const turf = await Turf.findOne({ id: turfId, archived: { $ne: true } }).lean();
    if (!turf) return res.status(404).json({ error: 'Venue not found.' });
    res.set('Cache-Control', 'no-store').json(quoteSlots(turf, selected));
  } catch (err) {
    next(err);
  }
});

router.get('/slots', async (req, res, next) => {
  const { turfId, date } = req.query;
  if (!validTurfId(turfId)) return res.status(400).json({ error: 'Invalid turf ID.' });
  if (!validDate(date)) {
    return res.status(400).json({ error: 'Use a valid date in YYYY-MM-DD format.' });
  }
  try {
    const turf = await Turf.findOne({ id: turfId, archived: { $ne: true } }).lean();
    if (!turf) return res.status(404).json({ error: 'Venue not found.' });
    const blocked = await blockedHours(turfId, date);
    const time = hour => String(hour).padStart(2, '0') + ':00';
    const slots = Array.from({ length: 18 }, (_, index) => {
      const hour = index + 6;
      return {
        hour, startTime: time(hour), endTime: time(hour + 1),
        price: getSlotPrice(turf, hour), isPeak: isPeakHour(turf, hour),
        bookable: !blocked.has(hour), status: 'Available', ...blocked.get(hour)
      };
    });
    res.set('Cache-Control', 'no-store').json(slots);
  } catch (err) {
    next(err);
  }
});

router.get('/state', async (req, res, next) => {
  try {
    const state = await getHydratedState();
    res.json(state);
  } catch (err) {
    next(err);
  }
});

router.post('/reset', async (req, res, next) => {
  try {
    await resetDemoData();
    const state = await getHydratedState();
    res.json({ message: 'Demo data reset in MongoDB Atlas', state });
  } catch (err) {
    next(err);
  }
});

module.exports = router;

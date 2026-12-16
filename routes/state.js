const express = require('express');
const Turf = require('../models/Turf');
const { isDbConnected } = require('../config/db');
const { getHydratedState, resetDemoData } = require('../utils/seed');

const router = express.Router();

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
  if (!/^[a-zA-Z0-9][a-zA-Z0-9_-]{0,63}$/.test(id)) {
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

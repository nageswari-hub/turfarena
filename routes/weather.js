const express = require('express');
const Turf = require('../models/Turf');
const { getTurfWeather } = require('../utils/weatherService');

const router = express.Router();

router.get('/alerts/feed', async (req, res, next) => {
  try {
    const turfs = await Turf.find({}).lean();
    const alerts = [];
    const errors = [];

    for (const turf of turfs) {
      try {
        const weather = await getTurfWeather(turf);
        const isRaining =
          weather.observedRainfallMm > 0 ||
          String(weather.condition).toLowerCase().includes('rain');
        if (isRaining) {
          alerts.push({
            turfId: weather.turfId,
            turfName: weather.turfName,
            location: weather.location,
            observationTime: weather.observationTime,
            condition: weather.condition,
            observedRainfallMm: weather.observedRainfallMm
          });
        }
      } catch (err) {
        errors.push({ turfId: turf.id, error: err.message });
      }
    }

    res.json({ alerts, errors });
  } catch (err) {
    next(err);
  }
});

router.get('/:turfId', async (req, res, next) => {
  try {
    const turf = await Turf.findOne({ id: req.params.turfId }).lean();
    if (!turf) return res.status(404).json({ error: 'Turf not found' });

    const weather = await getTurfWeather(turf);
    res.json(weather);
  } catch (err) {
    next(err);
  }
});

module.exports = router;

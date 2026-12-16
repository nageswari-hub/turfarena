const express = require('express');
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

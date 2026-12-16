const express = require('express');
const mongoose = require('mongoose');
const Tournament = require('../../models/Tournament');

const router = express.Router();

const ALLOWED_CATEGORIES = [
  'General announcement',
  'Weather update',
  'Match schedule notice',
  'Tournament rule notice',
  'Important alert'
];

router.get('/', async (req, res, next) => {
  try {
    const { tournamentId } = req.query;
    let tournament = null;

    if (tournamentId) {
      if (mongoose.Types.ObjectId.isValid(tournamentId)) {
        tournament = await Tournament.findById(tournamentId).lean();
      }
      if (!tournament) {
        tournament = await Tournament.findOne({ id: String(tournamentId) }).lean();
      }
      if (!tournament) {
        return res.status(404).json({ error: 'Tournament not found.' });
      }
    } else {
      tournament = await Tournament.findOne({}).lean();
    }

    if (!tournament) {
      return res.json({ tournamentId: null, announcements: [] });
    }

    const list = [...(tournament.announcements || [])].sort(
      (a, b) => new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime()
    );

    res.json({
      tournamentId: tournament.id,
      tournamentName: tournament.name,
      announcements: list
    });
  } catch (err) {
    next(err);
  }
});

router.post('/', async (req, res, next) => {
  try {
    const { title, message, category = 'General announcement', tournamentId } = req.body;
    if (!title || !String(title).trim() || !message || !String(message).trim()) {
      return res.status(400).json({ error: 'Both title and message are required.' });
    }
    if (!ALLOWED_CATEGORIES.includes(category)) {
      return res.status(400).json({ error: 'Invalid announcement category.' });
    }

    let tournament = null;
    if (tournamentId) {
      if (mongoose.Types.ObjectId.isValid(tournamentId)) {
        tournament = await Tournament.findById(tournamentId);
      }
      if (!tournament) {
        tournament = await Tournament.findOne({ id: String(tournamentId) });
      }
    } else {
      tournament = await Tournament.findOne({});
    }

    if (!tournament) {
      return res.status(404).json({ error: 'Tournament not found.' });
    }

    const entry = {
      title: String(title).trim(),
      message: String(message).trim(),
      category,
      tournamentId: tournament.id,
      createdBy: req.user?.email || 'admin',
      createdAt: new Date()
    };

    tournament.announcements = tournament.announcements || [];
    tournament.announcements.push(entry);
    tournament.markModified('announcements');
    await tournament.save();

    res.status(201).json({ announcement: entry });
  } catch (err) {
    next(err);
  }
});

module.exports = router;

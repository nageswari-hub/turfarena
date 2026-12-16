const express = require('express');
const mongoose = require('mongoose');
const Tournament = require('../../models/Tournament');

const router = express.Router();

const EVENT_SCORE_MAP = {
  goal: 1,
  Goal: 1,
  'Penalty Goal': 1,
  '+1 Run': 1,
  '+4 Runs': 4,
  '+6 Runs': 6
};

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
      return res.json({ tournamentId: null, scoringType: 'goals', leaders: [] });
    }

    const scoringType = tournament.rulebook?.scoringType === 'runs' ? 'runs' : 'goals';
    const playerStats = new Map();

    for (const match of tournament.matches || []) {
      for (const ev of match.events || []) {
        if (ev.deleted) continue;
        const pts = EVENT_SCORE_MAP[ev.type] || 0;
        if (pts <= 0) continue;

        const playerName = String(ev.playerId || ev.detail || 'Unknown Player').trim();
        const teamName = String(ev.team || 'Unknown Team').trim();
        const key = `${playerName.toLowerCase()}::${teamName.toLowerCase()}`;

        if (!playerStats.has(key)) {
          playerStats.set(key, {
            playerName,
            teamName,
            total: 0,
            matches: new Set()
          });
        }
        const entry = playerStats.get(key);
        entry.total += pts;
        entry.matches.add(match.id);
      }
    }

    const sorted = Array.from(playerStats.values())
      .map((item) => ({
        playerName: item.playerName,
        teamName: item.teamName,
        total: item.total,
        matchesPlayed: item.matches.size
      }))
      .sort(
        (a, b) =>
          b.total - a.total ||
          a.matchesPlayed - b.matchesPlayed ||
          a.playerName.localeCompare(b.playerName)
      )
      .slice(0, 10)
      .map((item, idx) => ({
        rank: idx + 1,
        ...item
      }));

    res.json({
      tournamentId: tournament.id,
      tournamentName: tournament.name,
      scoringType,
      leaders: sorted
    });
  } catch (err) {
    next(err);
  }
});

module.exports = router;

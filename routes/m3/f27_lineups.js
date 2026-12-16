const express = require('express');
const Tournament = require('../../models/Tournament');

const router = express.Router();

router.put('/:id/lineups', async (req, res, next) => {
  try {
    const { teamA = [], teamB = [] } = req.body;
    if (!Array.isArray(teamA) || !Array.isArray(teamB)) {
      return res.status(400).json({ error: 'teamA and teamB must be arrays of player names/IDs.' });
    }

    const tournament = await Tournament.findOne({});
    const match = tournament?.matches.find((m) => m.id === req.params.id);
    if (!match) return res.status(404).json({ error: 'Match not found.' });

    if (match.status !== 'scheduled') {
      return res.status(400).json({ error: 'Lineups can only be updated before match kickoff (scheduled status).' });
    }

    const maxSquadSize = tournament.rulebook?.maxSquadSize || 11;
    const cleanA = teamA.map((p) => String(p).trim()).filter(Boolean);
    const cleanB = teamB.map((p) => String(p).trim()).filter(Boolean);

    if (cleanA.length > maxSquadSize || cleanB.length > maxSquadSize) {
      return res.status(400).json({ error: `Lineup exceeds maxSquadSize of ${maxSquadSize}.` });
    }

    if (new Set(cleanA.map((p) => p.toLowerCase())).size !== cleanA.length) {
      return res.status(400).json({ error: 'Duplicate players are not allowed in Team A lineup.' });
    }
    if (new Set(cleanB.map((p) => p.toLowerCase())).size !== cleanB.length) {
      return res.status(400).json({ error: 'Duplicate players are not allowed in Team B lineup.' });
    }

    match.lineups = { teamA: cleanA, teamB: cleanB };
    tournament.markModified('matches');
    await tournament.save();

    res.json({
      matchId: match.id,
      lineups: match.lineups,
      maxSquadSize
    });
  } catch (err) {
    next(err);
  }
});

module.exports = router;

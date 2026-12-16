const express = require('express');
const Tournament = require('../../models/Tournament');

const router = express.Router();

router.patch('/:id/mvp', async (req, res, next) => {
  try {
    const { mvpPlayer, team, mvpCount } = req.body;
    if (!mvpPlayer || !String(mvpPlayer).trim()) {
      return res.status(400).json({ error: 'mvpPlayer is required.' });
    }

    const tournament = await Tournament.findOne({});
    const match = tournament?.matches.find((m) => m.id === req.params.id);
    if (!match) return res.status(404).json({ error: 'Match not found.' });

    if (team && team !== match.teamA && team !== match.teamB) {
      return res.status(400).json({ error: 'Selected player team does not belong to this match.' });
    }

    const countVal = mvpCount !== undefined ? Number(mvpCount) : 1;
    if (!Number.isInteger(countVal) || countVal < 1) {
      return res.status(400).json({ error: 'mvpCount must be a positive integer.' });
    }

    match.mvpPlayer = String(mvpPlayer).trim();
    match.mvpTeam = team || match.mvpTeam || '';
    match.mvpCount = countVal;

    match.events = match.events || [];
    match.events.push({
      minute: 90,
      team: team || match.teamA,
      type: 'MVP Highlight',
      playerId: String(mvpPlayer).trim(),
      detail: `Match MVP: ${String(mvpPlayer).trim()}`
    });

    await tournament.save();
    res.json({
      matchId: match.id,
      mvpPlayer: match.mvpPlayer,
      mvpTeam: match.mvpTeam,
      mvpCount: match.mvpCount
    });
  } catch (err) {
    next(err);
  }
});

module.exports = router;

const express = require('express');
const Tournament = require('../../models/Tournament');

const router = express.Router();

router.post('/:id/walkover', async (req, res, next) => {
  try {
    const { winnerTeam, reason } = req.body;
    if (!winnerTeam || !String(winnerTeam).trim()) {
      return res.status(400).json({ error: 'winnerTeam is required.' });
    }
    if (!reason || !String(reason).trim()) {
      return res.status(400).json({ error: 'A forfeiture reason is required.' });
    }

    const tournament = await Tournament.findOne({});
    const match = tournament?.matches.find((m) => m.id === req.params.id);
    if (!match) return res.status(404).json({ error: 'Match not found.' });

    if (match.status === 'completed') {
      return res.status(409).json({ error: 'Match is already completed.' });
    }

    const winner = String(winnerTeam).trim();
    if (winner !== match.teamA && winner !== match.teamB) {
      return res.status(400).json({ error: 'Selected winner does not belong to this match.' });
    }

    const forfeitingTeam = winner === match.teamA ? match.teamB : match.teamA;
    match.scoreA = winner === match.teamA ? 3 : 0;
    match.scoreB = winner === match.teamB ? 3 : 0;
    match.winner = winner;
    match.status = 'completed';

    match.events = match.events || [];
    match.events.push({
      minute: 1,
      team: winner,
      type: 'Walkover',
      detail: `Walkover (3-0) awarded to ${winner} (${forfeitingTeam} forfeited: ${String(reason).trim()})`,
      createdBy: req.user?.email || 'admin',
      timestamp: new Date()
    });

    if (match.nextMatchId) {
      const nextMatch = tournament.matches.find((m) => m.id === match.nextMatchId);
      if (nextMatch) {
        if (match.nextSlot === 'A') nextMatch.teamA = winner;
        if (match.nextSlot === 'B') nextMatch.teamB = winner;
      }
    } else {
      tournament.status = 'completed';
      tournament.champion = winner;
      tournament.completedAt = new Date();
      tournament.finalMatchId = match.id;
    }

    await tournament.save();
    res.json({
      matchId: match.id,
      winner,
      forfeitingTeam,
      score: `${match.scoreA}-${match.scoreB}`,
      reason: String(reason).trim()
    });
  } catch (err) {
    next(err);
  }
});

module.exports = router;

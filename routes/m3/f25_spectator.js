const express = require('express');
const mongoose = require('mongoose');
const Tournament = require('../../models/Tournament');

const router = express.Router();

router.get('/scoreboard', async (req, res, next) => {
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
      return res.json({ tournament: null, matches: [] });
    }

    const publicMatches = (tournament.matches || []).map((m) => ({
      id: m.id,
      round: m.round,
      roundLabel: m.roundLabel,
      matchNo: m.matchNo,
      teamA: m.teamA,
      teamB: m.teamB,
      scoreA: m.scoreA,
      scoreB: m.scoreB,
      status: m.status,
      winner: m.winner || '',
      date: m.date,
      hour: m.hour,
      nextMatchId: m.nextMatchId || null,
      nextSlot: m.nextSlot || null,
      mvpPlayer: m.mvpPlayer || '',
      tieBreaker: m.tieBreaker?.winner
        ? {
            type: m.tieBreaker.type,
            scoreA: m.tieBreaker.scoreA,
            scoreB: m.tieBreaker.scoreB,
            winner: m.tieBreaker.winner
          }
        : null
    }));

    res.json({
      tournament: {
        id: tournament.id,
        name: tournament.name,
        sport: tournament.sport,
        format: tournament.format,
        date: tournament.date,
        status: tournament.status || 'active',
        champion: tournament.champion || '',
        teams: tournament.teams || []
      },
      matches: publicMatches
    });
  } catch (err) {
    next(err);
  }
});

module.exports = router;

const express = require('express');
const Tournament = require('../../models/Tournament');

const router = express.Router();

router.get('/active/print-summary', async (req, res, next) => {
  try {
    const tournament = await Tournament.findOne({}).lean();
    if (!tournament) {
      return res.status(404).json({ error: 'No active tournament found.' });
    }

    const seededTeams = (tournament.registeredTeams || [])
      .filter((t) => t.status === 'approved')
      .sort((a, b) => (a.seedRank ?? Number.MAX_SAFE_INTEGER) - (b.seedRank ?? Number.MAX_SAFE_INTEGER))
      .map((t) => ({ teamName: t.teamName, seedRank: t.seedRank || null }));

    const matches = (tournament.matches || []).map((m) => ({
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
      turfId: m.turfId,
      date: m.date,
      hour: m.hour,
      stage: m.stage || 'knockout',
      groupName: m.groupName || null
    }));

    res.json({
      tournament: {
        id: tournament.id,
        name: tournament.name,
        sport: tournament.sport,
        format: tournament.format,
        date: tournament.date,
        status: tournament.status || 'active',
        champion: tournament.champion || ''
      },
      teams: seededTeams.length ? seededTeams : (tournament.teams || []).map((name) => ({ teamName: name, seedRank: null })),
      groups: tournament.hybridConfig?.groups || [],
      matches
    });
  } catch (err) {
    next(err);
  }
});

module.exports = router;

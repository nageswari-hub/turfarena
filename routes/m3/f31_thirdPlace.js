const express = require('express');
const Tournament = require('../../models/Tournament');

const router = express.Router();

router.post('/active/third-place', async (req, res, next) => {
  try {
    const tournament = await Tournament.findOne({});
    if (!tournament) return res.status(404).json({ error: 'No active tournament found.' });

    const existing = (tournament.matches || []).find((m) => m.id === 'M-3RD');
    if (existing) {
      return res.status(409).json({ error: '3rd-Place Playoff match (M-3RD) has already been generated.' });
    }

    const sf1 = (tournament.matches || []).find((m) => m.id === 'M-SF1');
    const sf2 = (tournament.matches || []).find((m) => m.id === 'M-SF2');
    if (!sf1 || !sf2) {
      return res.status(400).json({ error: 'Both Semifinal matches (M-SF1 and M-SF2) must exist.' });
    }

    if (sf1.status !== 'completed' || !sf1.winner || sf2.status !== 'completed' || !sf2.winner) {
      return res.status(400).json({ error: 'Both Semifinals must be completed with a winner before generating the 3rd-Place Playoff.' });
    }

    const loser1 = sf1.winner === sf1.teamA ? sf1.teamB : sf1.teamA;
    const loser2 = sf2.winner === sf2.teamA ? sf2.teamB : sf2.teamA;

    const thirdPlaceMatch = {
      id: 'M-3RD',
      round: sf1.round,
      roundLabel: '3rd-Place Playoff',
      matchNo: (tournament.matches || []).length + 1,
      teamA: loser1,
      teamB: loser2,
      scoreA: 0,
      scoreB: 0,
      status: 'scheduled',
      winner: '',
      turfId: tournament.turfId,
      date: tournament.date,
      hour: 20,
      nextMatchId: null,
      nextSlot: null,
      events: []
    };

    tournament.matches.push(thirdPlaceMatch);
    await tournament.save();

    res.status(201).json({ match: thirdPlaceMatch });
  } catch (err) {
    next(err);
  }
});

module.exports = router;

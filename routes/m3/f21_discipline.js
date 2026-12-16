const express = require('express');
const mongoose = require('mongoose');
const Tournament = require('../../models/Tournament');

const router = express.Router();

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
      return res.json({ tournamentId: null, records: [] });
    }

    const playerMap = new Map();

    for (const match of tournament.matches || []) {
      for (const ev of match.events || []) {
        if (ev.deleted) continue;
        const typeNorm = String(ev.type || '').toLowerCase();
        const isYellow = typeNorm === 'yellow_card' || typeNorm === 'yellow card';
        const isRed = typeNorm === 'red_card' || typeNorm === 'red card';
        if (!isYellow && !isRed) continue;

        const playerName = String(ev.playerId || ev.detail || 'Unknown Player').trim();
        const teamName = String(ev.team || 'Unknown Team').trim();
        const key = `${playerName.toLowerCase()}::${teamName.toLowerCase()}`;

        if (!playerMap.has(key)) {
          playerMap.set(key, {
            playerName,
            teamName,
            yellowCards: 0,
            redCards: 0,
            matchRefs: new Set()
          });
        }
        const rec = playerMap.get(key);
        if (isYellow) rec.yellowCards += 1;
        if (isRed) rec.redCards += 1;
        rec.matchRefs.add(match.id);
      }
    }

    const records = Array.from(playerMap.values())
      .map((rec) => {
        const suspended = rec.redCards >= 1 || rec.yellowCards >= 2;
        let reason = 'Active';
        if (rec.redCards >= 1) reason = 'Red Card Suspension';
        else if (rec.yellowCards >= 2) reason = '2 Yellow Cards Suspension';

        return {
          playerName: rec.playerName,
          teamName: rec.teamName,
          yellowCards: rec.yellowCards,
          redCards: rec.redCards,
          matchRefs: Array.from(rec.matchRefs),
          suspended,
          reason
        };
      })
      .sort((a, b) => Number(b.suspended) - Number(a.suspended) || b.redCards - a.redCards || b.yellowCards - a.yellowCards);

    res.json({
      tournamentId: tournament.id,
      tournamentName: tournament.name,
      records
    });
  } catch (err) {
    next(err);
  }
});

module.exports = router;

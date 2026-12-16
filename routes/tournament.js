const express = require('express');
const Tournament = require('../models/Tournament');
const { getHydratedState } = require('../utils/seed');

const router = express.Router();

const SPORT_RULEBOOK_PRESETS = {
  football: { halfDuration: 45, maxSquadSize: 11, scoringType: 'goals' },
  'box cricket': { halfDuration: 20, maxSquadSize: 8, scoringType: 'runs' }
};

function getDefaultRulebook(sport) {
  const normalized = String(sport || '').toLowerCase();
  if (normalized.includes('cricket')) {
    return { ...SPORT_RULEBOOK_PRESETS['box cricket'] };
  }
  return { ...SPORT_RULEBOOK_PRESETS.football };
}

function resolveRulebook(sport, inputRulebook) {
  const base = getDefaultRulebook(sport);
  if (!inputRulebook || typeof inputRulebook !== 'object') {
    return { rulebook: base };
  }

  const rulebook = { ...base };

  if (inputRulebook.scoringType !== undefined) {
    if (!['goals', 'runs'].includes(inputRulebook.scoringType)) {
      return { error: 'Invalid scoringType. Must be "goals" or "runs".' };
    }
    rulebook.scoringType = inputRulebook.scoringType;
  }

  if (inputRulebook.halfDuration !== undefined) {
    const duration = Number(inputRulebook.halfDuration);
    if (!Number.isFinite(duration) || duration < 1 || duration > 180) {
      return { error: 'Invalid halfDuration. Must be between 1 and 180 minutes.' };
    }
    rulebook.halfDuration = duration;
  }

  if (inputRulebook.maxSquadSize !== undefined) {
    const squadSize = Number(inputRulebook.maxSquadSize);
    if (!Number.isInteger(squadSize) || squadSize < 1 || squadSize > 30) {
      return { error: 'Invalid maxSquadSize. Must be an integer between 1 and 30.' };
    }
    rulebook.maxSquadSize = squadSize;
  }

  return { rulebook };
}

router.post('/generate', async (req, res, next) => {
  try {
    const { name, sport, format, turfId, date, teams, shuffle, rulebook: inputRulebook } = req.body;
    const { rulebook, error: rulebookError } = resolveRulebook(sport, inputRulebook);
    if (rulebookError) {
      return res.status(400).json({ error: rulebookError });
    }
    const count = Number(format) === 16 ? 16 : Number(format) === 4 ? 4 : 8;
    let pool = (Array.isArray(teams) ? teams : [])
      .map((t) => String(t).trim())
      .filter(Boolean)
      .slice(0, count);

    while (pool.length < count) {
      pool.push(`Wildcard FC ${pool.length + 1}`);
    }

    if (shuffle) {
      pool = [...pool].sort(() => Math.random() - 0.5);
    }

    const matches = [];
    if (count === 4) {
      matches.push(
        {
          id: 'M-SF1',
          round: 1,
          roundLabel: 'Semifinals',
          matchNo: 1,
          teamA: pool[0],
          teamB: pool[1],
          scoreA: 0,
          scoreB: 0,
          status: 'scheduled',
          winner: '',
          turfId,
          date,
          hour: 18,
          nextMatchId: 'M-FIN',
          nextSlot: 'A',
          events: []
        },
        {
          id: 'M-SF2',
          round: 1,
          roundLabel: 'Semifinals',
          matchNo: 2,
          teamA: pool[2],
          teamB: pool[3],
          scoreA: 0,
          scoreB: 0,
          status: 'scheduled',
          winner: '',
          turfId,
          date,
          hour: 19,
          nextMatchId: 'M-FIN',
          nextSlot: 'B',
          events: []
        },
        {
          id: 'M-FIN',
          round: 2,
          roundLabel: 'Championship Final',
          matchNo: 3,
          teamA: 'TBD (SF1)',
          teamB: 'TBD (SF2)',
          scoreA: 0,
          scoreB: 0,
          status: 'scheduled',
          winner: '',
          turfId,
          date,
          hour: 21,
          nextMatchId: null,
          nextSlot: null,
          events: []
        }
      );
    } else if (count === 16) {
      // Standard seeded 16-team placement: 8 Round of 16 -> 4 Quarterfinals -> 2 Semifinals -> 1 Final (15 matches)
      const r16Pairs = [
        [pool[0], pool[15]],
        [pool[7], pool[8]],
        [pool[3], pool[12]],
        [pool[4], pool[11]],
        [pool[1], pool[14]],
        [pool[6], pool[9]],
        [pool[2], pool[13]],
        [pool[5], pool[10]]
      ];
      for (let i = 0; i < 8; i++) {
        matches.push({
          id: `M-R16-${i + 1}`,
          round: 1,
          roundLabel: 'Round of 16',
          matchNo: i + 1,
          teamA: r16Pairs[i][0],
          teamB: r16Pairs[i][1],
          scoreA: 0,
          scoreB: 0,
          status: 'scheduled',
          winner: '',
          turfId,
          date,
          hour: 10 + i,
          nextMatchId: `M-QF${Math.floor(i / 2) + 1}`,
          nextSlot: i % 2 === 0 ? 'A' : 'B',
          events: []
        });
      }
      for (let i = 0; i < 4; i++) {
        matches.push({
          id: `M-QF${i + 1}`,
          round: 2,
          roundLabel: 'Quarterfinals',
          matchNo: 9 + i,
          teamA: `TBD (R16-${i * 2 + 1})`,
          teamB: `TBD (R16-${i * 2 + 2})`,
          scoreA: 0,
          scoreB: 0,
          status: 'scheduled',
          winner: '',
          turfId,
          date,
          hour: 18 + i,
          nextMatchId: i < 2 ? 'M-SF1' : 'M-SF2',
          nextSlot: i % 2 === 0 ? 'A' : 'B',
          events: []
        });
      }
      matches.push(
        {
          id: 'M-SF1',
          round: 3,
          roundLabel: 'Semifinals',
          matchNo: 13,
          teamA: 'TBD (QF1)',
          teamB: 'TBD (QF2)',
          scoreA: 0,
          scoreB: 0,
          status: 'scheduled',
          winner: '',
          turfId,
          date,
          hour: 22,
          nextMatchId: 'M-FIN',
          nextSlot: 'A',
          events: []
        },
        {
          id: 'M-SF2',
          round: 3,
          roundLabel: 'Semifinals',
          matchNo: 14,
          teamA: 'TBD (QF3)',
          teamB: 'TBD (QF4)',
          scoreA: 0,
          scoreB: 0,
          status: 'scheduled',
          winner: '',
          turfId,
          date,
          hour: 22,
          nextMatchId: 'M-FIN',
          nextSlot: 'B',
          events: []
        },
        {
          id: 'M-FIN',
          round: 4,
          roundLabel: 'Championship Final',
          matchNo: 15,
          teamA: 'TBD (SF1)',
          teamB: 'TBD (SF2)',
          scoreA: 0,
          scoreB: 0,
          status: 'scheduled',
          winner: '',
          turfId,
          date,
          hour: 23,
          nextMatchId: null,
          nextSlot: null,
          events: []
        }
      );
    } else {
      const qfHours = [15, 16, 17, 18];
      for (let i = 0; i < 4; i++) {
        matches.push({
          id: `M-QF${i + 1}`,
          round: 1,
          roundLabel: 'Quarterfinals',
          matchNo: i + 1,
          teamA: pool[i * 2],
          teamB: pool[i * 2 + 1],
          scoreA: 0,
          scoreB: 0,
          status: 'scheduled',
          winner: '',
          turfId,
          date,
          hour: qfHours[i],
          nextMatchId: i < 2 ? 'M-SF1' : 'M-SF2',
          nextSlot: i % 2 === 0 ? 'A' : 'B',
          events: []
        });
      }
      matches.push(
        {
          id: 'M-SF1',
          round: 2,
          roundLabel: 'Semifinals',
          matchNo: 5,
          teamA: 'TBD (QF1)',
          teamB: 'TBD (QF2)',
          scoreA: 0,
          scoreB: 0,
          status: 'scheduled',
          winner: '',
          turfId,
          date,
          hour: 20,
          nextMatchId: 'M-FIN',
          nextSlot: 'A',
          events: []
        },
        {
          id: 'M-SF2',
          round: 2,
          roundLabel: 'Semifinals',
          matchNo: 6,
          teamA: 'TBD (QF3)',
          teamB: 'TBD (QF4)',
          scoreA: 0,
          scoreB: 0,
          status: 'scheduled',
          winner: '',
          turfId,
          date,
          hour: 21,
          nextMatchId: 'M-FIN',
          nextSlot: 'B',
          events: []
        },
        {
          id: 'M-FIN',
          round: 3,
          roundLabel: 'Championship Final',
          matchNo: 7,
          teamA: 'TBD (SF1)',
          teamB: 'TBD (SF2)',
          scoreA: 0,
          scoreB: 0,
          status: 'scheduled',
          winner: '',
          turfId,
          date,
          hour: 22,
          nextMatchId: null,
          nextSlot: null,
          events: []
        }
      );
    }

    await Tournament.deleteMany({});
    const tournament = await Tournament.create({
      id: `TRN-${Math.floor(1000 + Math.random() * 9000)}`,
      name: name || 'TurfArena Open Cup',
      sport: sport || 'Football',
      format: count,
      turfId,
      date,
      rulebook,
      teams: pool,
      matches
    });

    const state = await getHydratedState();
    res.status(201).json({ tournament: tournament.toObject(), state });
  } catch (err) {
    next(err);
  }
});

router.patch('/matches/:id/score', async (req, res, next) => {
  try {
    const { side, delta } = req.body;
    const tournament = await Tournament.findOne({});
    const match = tournament?.matches.find((m) => m.id === req.params.id);
    if (!match) return res.status(404).json({ error: 'Match not found' });
    if (match.status === 'completed') {
      return res.status(400).json({ error: 'Match already completed' });
    }

    if (match.status === 'scheduled') match.status = 'live';
    if (side === 'A') match.scoreA = Math.max(0, Number(match.scoreA) + Number(delta));
    if (side === 'B') match.scoreB = Math.max(0, Number(match.scoreB) + Number(delta));
    await tournament.save();

    const state = await getHydratedState();
    res.json({ match, state });
  } catch (err) {
    next(err);
  }
});

router.patch('/matches/:id/status', async (req, res, next) => {
  try {
    const { status } = req.body;
    const tournament = await Tournament.findOne({});
    const match = tournament?.matches.find((m) => m.id === req.params.id);
    if (!match) return res.status(404).json({ error: 'Match not found' });

    match.status = status;
    await tournament.save();

    const state = await getHydratedState();
    res.json({ match, state });
  } catch (err) {
    next(err);
  }
});

router.post('/matches/:id/events', async (req, res, next) => {
  try {
    const { minute, team, type, detail } = req.body;
    const tournament = await Tournament.findOne({});
    const match = tournament?.matches.find((m) => m.id === req.params.id);
    if (!match) return res.status(404).json({ error: 'Match not found' });

    if (match.status === 'scheduled') match.status = 'live';
    match.events.push({
      minute: Number(minute) || 1,
      team,
      type,
      detail: detail || 'Match Event'
    });
    const scoreDeltaByEvent = {
      Goal: 1,
      'Penalty Goal': 1,
      '+1 Run': 1,
      '+4 Runs': 4,
      '+6 Runs': 6
    };
    const delta = scoreDeltaByEvent[type] || 0;
    if (delta > 0) {
      if (team === match.teamA) match.scoreA += delta;
      if (team === match.teamB) match.scoreB += delta;
    }
    await tournament.save();

    const state = await getHydratedState();
    res.json({ match, state });
  } catch (err) {
    next(err);
  }
});

router.post('/matches/:id/finalize', async (req, res, next) => {
  try {
    const { tiebreakWinner } = req.body;
    const tournament = await Tournament.findOne({});
    const match = tournament?.matches.find((m) => m.id === req.params.id);
    if (!match) return res.status(404).json({ error: 'Match not found' });

    let winner = tiebreakWinner;
    if (!winner) {
      if (match.scoreA > match.scoreB) winner = match.teamA;
      else if (match.scoreB > match.scoreA) winner = match.teamB;
      else {
        return res.json({ tie: true, match });
      }
    }

    match.status = 'completed';
    match.winner = winner;

    if (match.nextMatchId) {
      const nextMatch = tournament.matches.find((m) => m.id === match.nextMatchId);
      if (nextMatch) {
        if (match.nextSlot === 'A') nextMatch.teamA = winner;
        else nextMatch.teamB = winner;
      }
    }

    await tournament.save();
    const state = await getHydratedState();
    res.json({ tie: false, match, state });
  } catch (err) {
    next(err);
  }
});

module.exports = router;

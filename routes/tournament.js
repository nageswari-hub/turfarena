const express = require('express');
const mongoose = require('mongoose');
const Tournament = require('../models/Tournament');
const { getHydratedState } = require('../utils/seed');

const router = express.Router();

router.post('/generate', async (req, res, next) => {
  try {
    const { name, sport, format, turfId, date, teams, shuffle } = req.body;
    const count = Number(format) === 4 ? 4 : 8;
    const existingTournament = await Tournament.findOne({});
    const existingRegistrations = existingTournament?.registeredTeams || [];
    const blockedTeams = new Set(
      existingRegistrations
        .filter((t) => t.status !== 'approved')
        .map((t) => t.teamName.trim().toLowerCase())
    );

    let pool = (Array.isArray(teams) ? teams : [])
      .map((t) => String(t).trim())
      .filter((t) => t && !blockedTeams.has(t.toLowerCase()))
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
      sport: sport || '7v7 Football',
      format: count,
      turfId,
      date,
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
    if (type === 'Goal' || type === 'Penalty Goal') {
      if (team === match.teamA) match.scoreA += 1;
      if (team === match.teamB) match.scoreB += 1;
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

async function findTournamentByIdOrCode(id) {
  if (mongoose.Types.ObjectId.isValid(id)) {
    const byObjId = await Tournament.findById(id);
    if (byObjId) return byObjId;
  }
  return Tournament.findOne({ id });
}

router.get('/:id/teams', async (req, res, next) => {
  try {
    const tournament = await findTournamentByIdOrCode(req.params.id);
    if (!tournament) return res.status(404).json({ error: 'Tournament not found' });
    res.json({ teams: tournament.registeredTeams || [] });
  } catch (err) {
    next(err);
  }
});

router.post('/:id/teams', async (req, res, next) => {
  try {
    const { teamName, captain, paidEntry } = req.body;
    if (!teamName || !String(teamName).trim() || !captain || !String(captain).trim()) {
      return res.status(400).json({ error: 'teamName and captain are required.' });
    }

    const tournament = await findTournamentByIdOrCode(req.params.id);
    if (!tournament) return res.status(404).json({ error: 'Tournament not found' });

    const normalizedName = String(teamName).trim().toLowerCase();
    const duplicate = (tournament.registeredTeams || []).some(
      (t) => t.teamName.trim().toLowerCase() === normalizedName
    );
    if (duplicate) {
      return res.status(409).json({ error: 'Team is already registered for this tournament.' });
    }

    tournament.registeredTeams.push({
      teamName: String(teamName).trim(),
      captain: String(captain).trim(),
      paidEntry: Boolean(paidEntry),
      status: 'pending'
    });
    await tournament.save();

    const createdTeam = tournament.registeredTeams[tournament.registeredTeams.length - 1];
    const state = await getHydratedState();
    res.status(201).json({ team: createdTeam, state });
  } catch (err) {
    next(err);
  }
});

router.patch('/:id/teams/:teamId', async (req, res, next) => {
  try {
    const { id, teamId } = req.params;
    const { status, paidEntry } = req.body;

    if (!mongoose.Types.ObjectId.isValid(teamId)) {
      return res.status(400).json({ error: 'Invalid team ID.' });
    }

    if (status !== undefined && !['pending', 'approved', 'rejected'].includes(status)) {
      return res.status(400).json({ error: 'Invalid status. Must be pending, approved, or rejected.' });
    }

    const tournament = await findTournamentByIdOrCode(id);
    if (!tournament) return res.status(404).json({ error: 'Tournament not found' });

    const team = tournament.registeredTeams.id(teamId);
    if (!team) return res.status(404).json({ error: 'Registered team not found' });

    const statusUnchanged = status === undefined || team.status === status;
    const paidUnchanged = paidEntry === undefined || team.paidEntry === Boolean(paidEntry);
    if (statusUnchanged && paidUnchanged) {
      return res.status(409).json({ error: `Team is already ${team.status} with no changes.` });
    }

    if (status !== undefined) team.status = status;
    if (paidEntry !== undefined) team.paidEntry = Boolean(paidEntry);

    await tournament.save();
    const state = await getHydratedState();
    res.json({ team, state });
  } catch (err) {
    next(err);
  }
});

module.exports = router;

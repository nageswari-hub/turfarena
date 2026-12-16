const express = require('express');
const Booking = require('../models/Booking');
const mongoose = require('mongoose');
const User = require('../models/User');
const Tournament = require('../models/Tournament');
const { getHydratedState } = require('../utils/seed');

const router = express.Router();

const SPORT_RULEBOOK_PRESETS = {
  football: { halfDuration: 45, maxSquadSize: 11, scoringType: 'goals' },
  'box cricket': { halfDuration: 20, maxSquadSize: 8, scoringType: 'runs' }
};

async function findTournamentByIdOrCode(id) {
  if (mongoose.Types.ObjectId.isValid(id)) {
    const byObjId = await Tournament.findById(id);
    if (byObjId) return byObjId;
  }
  return Tournament.findOne({ id });
}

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
    const existingTournament = await Tournament.findOne({});
    const existingRegistrations = existingTournament?.registeredTeams || [];
    const blockedTeams = new Set(
      existingRegistrations
        .filter((t) => t.status !== 'approved')
        .map((t) => t.teamName.trim().toLowerCase())
    );

    let pool = (Array.isArray(teams) ? teams : [])
      .map((t) => String(t).trim())
      .filter((t) => t && !blockedTeams.has(t.toLowerCase()));

    if (pool.length === 0 && existingRegistrations.length > 0) {
      pool = existingRegistrations
        .filter((t) => t.status === 'approved')
        .sort((a, b) => (a.seedRank ?? Number.MAX_SAFE_INTEGER) - (b.seedRank ?? Number.MAX_SAFE_INTEGER))
        .map((t) => t.teamName);
    } else if (existingRegistrations.length > 0) {
      const seedByName = new Map(
        existingRegistrations
          .filter((t) => t.status === 'approved' && t.seedRank != null)
          .map((t) => [t.teamName.trim().toLowerCase(), t.seedRank])
      );
      pool.sort((a, b) => {
        const sa = seedByName.get(a.toLowerCase()) ?? Number.MAX_SAFE_INTEGER;
        const sb = seedByName.get(b.toLowerCase()) ?? Number.MAX_SAFE_INTEGER;
        return sa - sb;
      });
    }

    pool = pool.slice(0, count);

    const rawPoolCount = pool.length;
    const effectiveCount =
      rawPoolCount <= 4 ? 4 : rawPoolCount <= 8 ? 8 : 16;

    while (pool.length < effectiveCount) {
      pool.push('BYE');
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
          teamB: pool[3],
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
          teamA: pool[1],
          teamB: pool[2],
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
      const qfPairs = [
        [pool[0], pool[7]],
        [pool[3], pool[4]],
        [pool[1], pool[6]],
        [pool[2], pool[5]]
      ];
      for (let i = 0; i < 4; i++) {
        matches.push({
          id: `M-QF${i + 1}`,
          round: 1,
          roundLabel: 'Quarterfinals',
          matchNo: i + 1,
          teamA: qfPairs[i][0],
          teamB: qfPairs[i][1],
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

    const matchById = new Map(matches.map((m) => [m.id, m]));
    for (const m of matches) {
      if (m.round === 1 && (m.teamA === 'BYE' || m.teamB === 'BYE')) {
        const advancing = m.teamA === 'BYE' ? m.teamB : m.teamA;
        if (advancing && advancing !== 'BYE') {
          m.status = 'completed';
          m.winner = advancing;
          if (m.nextMatchId && matchById.has(m.nextMatchId)) {
            const nextMatch = matchById.get(m.nextMatchId);
            if (m.nextSlot === 'A') nextMatch.teamA = advancing;
            if (m.nextSlot === 'B') nextMatch.teamB = advancing;
          }
        }
      }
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

    const numDelta = Number(delta);
    if (!['A', 'B'].includes(side) || !Number.isInteger(numDelta) || numDelta === 0) {
      return res.status(400).json({ error: 'Valid side (A or B) and non-zero integer delta are required.' });
    }

    const previousScore = side === 'A' ? Number(match.scoreA) : Number(match.scoreB);
    const newScore = previousScore + numDelta;
    if (newScore < 0) {
      return res.status(400).json({ error: 'Score cannot be negative.' });
    }

    if (match.status === 'scheduled') match.status = 'live';
    if (side === 'A') match.scoreA = newScore;
    if (side === 'B') match.scoreB = newScore;

    match.scoreHistory = match.scoreHistory || [];
    match.scoreHistory.push({
      side,
      delta: numDelta,
      previousScore,
      newScore,
      actionType: numDelta > 0 ? 'increment' : 'decrement',
      performedBy: req.user?.email || 'admin',
      undone: false,
      timestamp: new Date()
    });
    await tournament.save();

    const state = await getHydratedState();
    res.json({ match, state });
  } catch (err) {
    next(err);
  }
});

router.post('/matches/:id/score/undo', async (req, res, next) => {
  try {
    const tournament = await Tournament.findOne({});
    const match = tournament?.matches.find((m) => m.id === req.params.id);
    if (!match) return res.status(404).json({ error: 'Match not found' });
    if (match.status === 'completed') {
      return res.status(400).json({ error: 'Cannot undo score on a completed match.' });
    }

    const history = match.scoreHistory || [];
    let targetIdx = -1;
    for (let i = history.length - 1; i >= 0; i--) {
      if (!history[i].undone) {
        targetIdx = i;
        break;
      }
    }
    if (targetIdx === -1) {
      return res.status(404).json({ error: 'No eligible score action to undo.' });
    }

    const entry = history[targetIdx];
    if (entry.side === 'A') match.scoreA = Math.max(0, entry.previousScore);
    if (entry.side === 'B') match.scoreB = Math.max(0, entry.previousScore);
    entry.undone = true;

    await tournament.save();
    const state = await getHydratedState();
    res.json({ match, undoneEntry: entry, state });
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
    const { minute, team, type, playerId = '', outgoingPlayerId = '', incomingPlayerId = '', detail } = req.body;
    const tournament = await Tournament.findOne({});
    const match = tournament?.matches.find((m) => m.id === req.params.id);
    if (!match) return res.status(404).json({ error: 'Match not found' });

    if (team !== match.teamA && team !== match.teamB) {
      return res.status(400).json({ error: 'Team does not belong to this match.' });
    }

    const minNum = Number(minute);
    if (!Number.isFinite(minNum) || minNum < 1) {
      return res.status(400).json({ error: 'Valid match minute (>= 1) is required.' });
    }

    if (type === 'substitution' || type === 'Substitution') {
      if (!outgoingPlayerId || !incomingPlayerId || outgoingPlayerId === incomingPlayerId) {
        return res.status(400).json({ error: 'Substitution requires distinct outgoingPlayerId and incomingPlayerId.' });
      }
    }

    const duplicate = (match.events || []).some(
      (ev) =>
        ev.minute === minNum &&
        ev.team === team &&
        ev.type === type &&
        (ev.playerId || '') === String(playerId) &&
        (ev.outgoingPlayerId || '') === String(outgoingPlayerId)
    );
    if (duplicate) {
      return res.status(409).json({ error: 'Duplicate match event.' });
    }

    if (match.status === 'scheduled') match.status = 'live';
    match.events.push({
      minute: minNum,
      team,
      type,
      playerId: String(playerId),
      outgoingPlayerId: String(outgoingPlayerId),
      incomingPlayerId: String(incomingPlayerId),
      createdBy: req.user?.email || 'admin',
      timestamp: new Date(),
      detail: detail || 'Match Event'
    });
    const scoreDeltaByEvent = {
      goal: 1,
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

router.put('/:id/seeds', async (req, res, next) => {
  try {
    const { id } = req.params;
    const { teams } = req.body;

    if (!Array.isArray(teams) || teams.length === 0) {
      return res.status(400).json({ error: 'teams must be a non-empty array.' });
    }

    const tournament = await findTournamentByIdOrCode(id);
    if (!tournament) return res.status(404).json({ error: 'Tournament not found' });

    const seenTeamIds = new Set();
    const seenSeeds = new Set();

    for (const entry of teams) {
      const { teamId, seedRank } = entry || {};
      if (!teamId || !mongoose.Types.ObjectId.isValid(teamId)) {
        return res.status(400).json({ error: `Invalid team ID: ${teamId}` });
      }
      if (!Number.isInteger(seedRank) || seedRank < 1) {
        return res.status(400).json({ error: `Invalid seedRank for team ${teamId}. Must be a positive integer.` });
      }
      if (seenTeamIds.has(String(teamId))) {
        return res.status(400).json({ error: `Duplicate teamId: ${teamId}` });
      }
      if (seenSeeds.has(seedRank)) {
        return res.status(400).json({ error: `Duplicate seedRank: ${seedRank}` });
      }

      const team = tournament.registeredTeams.id(teamId);
      if (!team) {
        return res.status(404).json({ error: `Team ${teamId} does not belong to this tournament.` });
      }
      if (team.status !== 'approved') {
        return res.status(400).json({ error: `Team "${team.teamName}" is ${team.status}. Only approved teams can be seeded.` });
      }

      seenTeamIds.add(String(teamId));
      seenSeeds.add(seedRank);
    }

    const seedMap = new Map(teams.map((e) => [String(e.teamId), e.seedRank]));
    for (const t of tournament.registeredTeams) {
      if (seedMap.has(String(t._id))) {
        t.seedRank = seedMap.get(String(t._id));
      } else if (t.status === 'approved') {
        t.seedRank = null;
      }
    }

    await tournament.save();
    const seededTeams = tournament.registeredTeams
      .filter((t) => t.status === 'approved')
      .sort((a, b) => (a.seedRank ?? Number.MAX_SAFE_INTEGER) - (b.seedRank ?? Number.MAX_SAFE_INTEGER));
    const state = await getHydratedState();
    res.json({ teams: seededTeams, state });
  } catch (err) {
    next(err);
  }
});

router.get('/officials', async (req, res, next) => {
  try {
    const users = await User.find({}, '_id id name email role').lean();
    res.json({
      officials: users.map((u) => ({
        officialId: String(u._id || u.id),
        name: u.name,
        email: u.email,
        role: u.role
      }))
    });
  } catch (err) {
    next(err);
  }
});

router.post('/matches/:id/officials', async (req, res, next) => {
  try {
    const { officialId, role = 'Referee' } = req.body;
    const allowedRoles = ['Referee', 'Assistant Referee', 'Umpire', 'Scorer'];
    if (!officialId || !allowedRoles.includes(role)) {
      return res.status(400).json({ error: 'Valid officialId and role are required.' });
    }

    const tournament = await Tournament.findOne({});
    const match = tournament?.matches.find((m) => m.id === req.params.id);
    if (!match) return res.status(404).json({ error: 'Match not found' });

    let user = null;
    if (mongoose.Types.ObjectId.isValid(officialId)) {
      user = await User.findById(officialId).lean();
    }
    if (!user) {
      user = await User.findOne({ $or: [{ id: officialId }, { email: officialId }] }).lean();
    }
    if (!user) {
      return res.status(404).json({ error: 'Official user not found or ineligible.' });
    }

    const resolvedId = String(user._id || user.id);
    if ((match.officials || []).some((o) => o.officialId === resolvedId)) {
      return res.status(409).json({ error: `${user.name} is already assigned to this match.` });
    }

    const overlapping = (tournament.matches || []).find(
      (m) =>
        m.id !== match.id &&
        m.date === match.date &&
        Number(m.hour) === Number(match.hour) &&
        (m.officials || []).some((o) => o.officialId === resolvedId)
    );
    if (overlapping) {
      return res.status(409).json({
        error: `${user.name} is already assigned to overlapping match ${overlapping.id} at ${overlapping.hour}:00.`
      });
    }

    match.officials.push({
      officialId: resolvedId,
      name: user.name,
      role,
      status: 'assigned'
    });
    await tournament.save();

    const state = await getHydratedState();
    res.status(201).json({ match, state });
  } catch (err) {
    next(err);
  }
});

router.delete('/matches/:id/officials/:officialId', async (req, res, next) => {
  try {
    const tournament = await Tournament.findOne({});
    const match = tournament?.matches.find((m) => m.id === req.params.id);
    if (!match) return res.status(404).json({ error: 'Match not found' });

    const before = (match.officials || []).length;
    match.officials = (match.officials || []).filter((o) => o.officialId !== req.params.officialId);
    if (match.officials.length === before) {
      return res.status(404).json({ error: 'Official assignment not found on this match.' });
    }

    await tournament.save();
    const state = await getHydratedState();
    res.json({ match, state });
  } catch (err) {
    next(err);
  }
});

const VALID_MATCH_TRANSITIONS = {
  scheduled: ['first_half'],
  first_half: ['half_time'],
  half_time: ['second_half'],
  second_half: ['completed'],
  live: ['half_time', 'second_half', 'completed']
};

router.patch('/matches/:id/lifecycle', async (req, res, next) => {
  try {
    const { nextState } = req.body;
    const allowedStates = ['scheduled', 'first_half', 'half_time', 'second_half', 'completed'];
    if (!nextState || !allowedStates.includes(nextState)) {
      return res.status(400).json({ error: 'Invalid nextState.' });
    }

    const tournament = await Tournament.findOne({});
    const match = tournament?.matches.find((m) => m.id === req.params.id);
    if (!match) return res.status(404).json({ error: 'Match not found' });

    if (match.status === nextState) {
      return res.status(409).json({ error: `Match is already in ${nextState} state.` });
    }

    const allowedNext = VALID_MATCH_TRANSITIONS[match.status] || [];
    if (!allowedNext.includes(nextState)) {
      return res.status(400).json({
        error: `Invalid transition from "${match.status}" to "${nextState}".`
      });
    }

    if (nextState === 'first_half' && (!match.teamA || !match.teamB || !match.turfId || !match.date)) {
      return res.status(400).json({ error: 'Cannot kick off match: missing team, turf, or date.' });
    }

    match.stateHistory = match.stateHistory || [];
    match.stateHistory.push({
      from: match.status,
      to: nextState,
      performedBy: req.user?.email || 'admin',
      timestamp: new Date()
    });
    match.status = nextState;

    await tournament.save();
    const state = await getHydratedState();
    res.json({ match, state });
  } catch (err) {
    next(err);
  }
});

function recalculateMatchScoreFromEvents(match) {
  const scoreDeltaByEvent = {
    goal: 1,
    Goal: 1,
    'Penalty Goal': 1,
    '+1 Run': 1,
    '+4 Runs': 4,
    '+6 Runs': 6
  };
  let scoreA = 0;
  let scoreB = 0;
  for (const ev of match.events || []) {
    if (ev.deleted) continue;
    const delta = scoreDeltaByEvent[ev.type] || 0;
    if (delta > 0) {
      if (ev.team === match.teamA) scoreA += delta;
      if (ev.team === match.teamB) scoreB += delta;
    }
  }
  match.scoreA = scoreA;
  match.scoreB = scoreB;
}

router.patch('/matches/:id/events/:eventId', async (req, res, next) => {
  try {
    const { minute, team, type, playerId, outgoingPlayerId, incomingPlayerId, detail, reason } = req.body;
    if (!reason || !String(reason).trim()) {
      return res.status(400).json({ error: 'A correction reason is required.' });
    }

    const tournament = await Tournament.findOne({});
    const match = tournament?.matches.find((m) => m.id === req.params.id);
    if (!match) return res.status(404).json({ error: 'Match not found' });
    if (match.status === 'completed') {
      return res.status(400).json({ error: 'Cannot correct events on a completed match.' });
    }

    const ev = match.events.id(req.params.eventId);
    if (!ev) return res.status(404).json({ error: 'Match event not found.' });
    if (ev.deleted) return res.status(409).json({ error: 'Cannot correct a deleted event.' });

    ev.correctionHistory = ev.correctionHistory || [];
    ev.correctionHistory.push({
      originalEvent: {
        minute: ev.minute,
        team: ev.team,
        type: ev.type,
        playerId: ev.playerId,
        outgoingPlayerId: ev.outgoingPlayerId,
        incomingPlayerId: ev.incomingPlayerId,
        detail: ev.detail
      },
      correctedBy: req.user?.email || 'admin',
      reason: String(reason).trim(),
      timestamp: new Date()
    });

    if (minute !== undefined) ev.minute = Number(minute);
    if (team !== undefined) ev.team = team;
    if (type !== undefined) ev.type = type;
    if (playerId !== undefined) ev.playerId = String(playerId);
    if (outgoingPlayerId !== undefined) ev.outgoingPlayerId = String(outgoingPlayerId);
    if (incomingPlayerId !== undefined) ev.incomingPlayerId = String(incomingPlayerId);
    if (detail !== undefined) ev.detail = String(detail);

    recalculateMatchScoreFromEvents(match);
    await tournament.save();

    const state = await getHydratedState();
    res.json({ match, event: ev, state });
  } catch (err) {
    next(err);
  }
});

router.post('/bulk-slot-requests', async (req, res, next) => {
  try {
    const { turfId, slots, note } = req.body;
    if (!turfId || !Array.isArray(slots) || slots.length === 0) {
      return res.status(400).json({ error: 'turfId and a non-empty slots array are required.' });
    }

    const normalizedSlots = slots.map((s) => ({
      date: String(s.date || '').trim(),
      hour: Number(s.hour)
    }));
    for (const s of normalizedSlots) {
      if (!s.date || !Number.isInteger(s.hour) || s.hour < 0 || s.hour > 23) {
        return res.status(400).json({ error: 'Each slot must have a valid date and hour (0-23).' });
      }
    }

    const tournament = await Tournament.findOne({});
    if (!tournament) return res.status(404).json({ error: 'Tournament not found' });

    const duplicatePending = (tournament.bulkSlotRequests || []).some(
      (r) =>
        r.status === 'pending' &&
        r.turfId === turfId &&
        r.slots.some((rs) => normalizedSlots.some((ns) => ns.date === rs.date && ns.hour === rs.hour))
    );
    if (duplicatePending) {
      return res.status(409).json({ error: 'A pending bulk approval request already exists for one or more of these slots.' });
    }

    for (const s of normalizedSlots) {
      const existingBooking = await Booking.findOne({
        turfId,
        date: s.date,
        hour: s.hour,
        status: { $ne: 'cancelled' }
      });
      if (existingBooking) {
        return res.status(409).json({
          error: `Slot ${s.date} at ${s.hour}:00 conflicts with an existing booking.`
        });
      }
    }

    tournament.bulkSlotRequests.push({
      turfId,
      slots: normalizedSlots,
      status: 'pending',
      requestedBy: req.user?.email || 'admin',
      note: String(note || '')
    });
    await tournament.save();

    const created = tournament.bulkSlotRequests[tournament.bulkSlotRequests.length - 1];
    const state = await getHydratedState();
    res.status(201).json({ request: created, state });
  } catch (err) {
    next(err);
  }
});

async function checkTurfMatchConflict({ turfId, date, startHour, endHour, excludeMatchId }) {
  const start = Number(startHour);
  const end = endHour !== undefined ? Number(endHour) : start + 1;
  if (!turfId || !date || !Number.isFinite(start) || !Number.isFinite(end)) {
    return { error: 'turfId, date, and valid start/end hours are required.' };
  }
  if (start >= end) {
    return { error: 'Start time must be before end time.' };
  }

  const tournament = await Tournament.findOne({});
  const matches = tournament?.matches || [];
  const conflictingMatch = matches.find((m) => {
    if (excludeMatchId && m.id === excludeMatchId) return false;
    if (m.turfId !== turfId || m.date !== date) return false;
    const mStart = Number(m.hour);
    const mEnd = mStart + 1;
    return start < mEnd && end > mStart;
  });

  if (conflictingMatch) {
    return {
      conflict: true,
      type: 'match',
      message: `Conflict with match ${conflictingMatch.id} (${conflictingMatch.teamA} vs ${conflictingMatch.teamB}) at ${conflictingMatch.hour}:00.`,
      conflictingItem: {
        id: conflictingMatch.id,
        teamA: conflictingMatch.teamA,
        teamB: conflictingMatch.teamB,
        date: conflictingMatch.date,
        hour: conflictingMatch.hour
      }
    };
  }

  const bookings = await Booking.find({ turfId, date, status: { $ne: 'cancelled' } });
  const conflictingBooking = bookings.find((b) => {
    const bStart = Number(b.hour);
    const bEnd = bStart + 1;
    return start < bEnd && end > bStart;
  });

  if (conflictingBooking) {
    return {
      conflict: true,
      type: 'booking',
      message: `Conflict with existing turf booking (${conflictingBooking.teamName || 'Booked'}) at ${conflictingBooking.hour}:00.`,
      conflictingItem: {
        id: conflictingBooking.id || conflictingBooking._id,
        teamName: conflictingBooking.teamName,
        date: conflictingBooking.date,
        hour: conflictingBooking.hour
      }
    };
  }

  return { conflict: false };
}

router.post('/matches/check-conflict', async (req, res, next) => {
  try {
    const { turfId, date, hour, endHour, excludeMatchId } = req.body;
    const result = await checkTurfMatchConflict({
      turfId,
      date,
      startHour: hour,
      endHour,
      excludeMatchId
    });
    if (result.error) return res.status(400).json({ error: result.error });
    res.json(result);
  } catch (err) {
    next(err);
  }
});

router.patch('/matches/:id/schedule', async (req, res, next) => {
  try {
    const { turfId, date, hour, endHour } = req.body;
    const tournament = await Tournament.findOne({});
    const match = tournament?.matches.find((m) => m.id === req.params.id);
    if (!match) return res.status(404).json({ error: 'Match not found' });

    const result = await checkTurfMatchConflict({
      turfId: turfId || match.turfId,
      date: date || match.date,
      startHour: hour !== undefined ? hour : match.hour,
      endHour,
      excludeMatchId: match.id
    });

    if (result.error) return res.status(400).json({ error: result.error });
    if (result.conflict) return res.status(409).json(result);

    if (turfId) match.turfId = turfId;
    if (date) match.date = date;
    if (hour !== undefined) match.hour = Number(hour);
    await tournament.save();

    const state = await getHydratedState();
    res.json({ match, state });
  } catch (err) {
    next(err);
  }
});

router.delete('/matches/:id/events/:eventId', async (req, res, next) => {
  try {
    const reason = req.body?.reason || req.query?.reason;
    if (!reason || !String(reason).trim()) {
      return res.status(400).json({ error: 'A deletion reason is required.' });
    }

    const tournament = await Tournament.findOne({});
    const match = tournament?.matches.find((m) => m.id === req.params.id);
    if (!match) return res.status(404).json({ error: 'Match not found' });
    if (match.status === 'completed') {
      return res.status(400).json({ error: 'Cannot delete events on a completed match.' });
    }

    const ev = match.events.id(req.params.eventId);
    if (!ev) return res.status(404).json({ error: 'Match event not found.' });
    if (ev.deleted) return res.status(409).json({ error: 'Event has already been deleted.' });

    ev.deleted = true;
    ev.deletedBy = req.user?.email || 'admin';
    ev.deletedAt = new Date();
    ev.deleteReason = String(reason).trim();

    recalculateMatchScoreFromEvents(match);
    await tournament.save();

    const state = await getHydratedState();
    res.json({ match, state });
  } catch (err) {
    next(err);
  }
});

function computeGroupStandings(tournament) {
  const groups = tournament?.hybridConfig?.groups || [];
  const scoringType = tournament?.rulebook?.scoringType || 'goals';
  const winPts = scoringType === 'runs' ? 2 : 3;
  const groupMatches = (tournament?.matches || []).filter((m) => m.stage === 'group');

  const standings = groups.map((g) => {
    const table = new Map();
    for (const team of g.teams) {
      table.set(team, {
        team,
        played: 0,
        won: 0,
        drawn: 0,
        lost: 0,
        forScore: 0,
        againstScore: 0,
        diff: 0,
        points: 0
      });
    }

    for (const m of groupMatches) {
      if (m.groupName !== g.name || m.status !== 'completed') continue;
      const rowA = table.get(m.teamA);
      const rowB = table.get(m.teamB);
      if (!rowA || !rowB) continue;

      rowA.played += 1;
      rowB.played += 1;
      rowA.forScore += m.scoreA;
      rowA.againstScore += m.scoreB;
      rowB.forScore += m.scoreB;
      rowB.againstScore += m.scoreA;

      if (m.scoreA > m.scoreB) {
        rowA.won += 1;
        rowA.points += winPts;
        rowB.lost += 1;
      } else if (m.scoreB > m.scoreA) {
        rowB.won += 1;
        rowB.points += winPts;
        rowA.lost += 1;
      } else {
        rowA.drawn += 1;
        rowB.drawn += 1;
        rowA.points += 1;
        rowB.points += 1;
      }
    }

    const rows = Array.from(table.values()).map((r) => ({
      ...r,
      diff: r.forScore - r.againstScore
    }));
    rows.sort((a, b) => b.points - a.points || b.diff - a.diff || b.forScore - a.forScore);
    return { groupName: g.name, rows };
  });

  const qualifyPerGroup = tournament?.hybridConfig?.qualifyPerGroup || 2;
  const qualifiedSet = new Set();
  for (const g of standings) {
    for (const row of g.rows.slice(0, qualifyPerGroup)) {
      qualifiedSet.add(row.team);
    }
  }

  return { standings, qualifiedTeams: Array.from(qualifiedSet) };
}

router.post('/generate-groups', async (req, res, next) => {
  try {
    const { name, sport, turfId, date, teams, rulebook: inputRulebook, groupCount = 2, qualifyPerGroup = 2 } = req.body;
    const gCount = Number(groupCount);
    const qPerGroup = Number(qualifyPerGroup);
    if (!Number.isInteger(gCount) || gCount < 2 || gCount > 4) {
      return res.status(400).json({ error: 'groupCount must be an integer between 2 and 4.' });
    }
    if (!Number.isInteger(qPerGroup) || qPerGroup < 1 || qPerGroup > 4) {
      return res.status(400).json({ error: 'qualifyPerGroup must be an integer between 1 and 4.' });
    }

    const { rulebook, error: rulebookError } = resolveRulebook(sport, inputRulebook);
    if (rulebookError) return res.status(400).json({ error: rulebookError });

    const existingTournament = await Tournament.findOne({});
    const existingRegistrations = existingTournament?.registeredTeams || [];
    let pool = [];
    if (existingRegistrations.length > 0) {
      pool = existingRegistrations
        .filter((t) => t.status === 'approved')
        .sort((a, b) => (a.seedRank ?? Number.MAX_SAFE_INTEGER) - (b.seedRank ?? Number.MAX_SAFE_INTEGER))
        .map((t) => t.teamName);
    } else {
      pool = (Array.isArray(teams) ? teams : []).map((t) => String(t).trim()).filter(Boolean);
    }

    if (pool.length < gCount * 2) {
      return res.status(400).json({ error: `Need at least ${gCount * 2} approved teams for ${gCount} groups.` });
    }

    const groupNames = ['Group A', 'Group B', 'Group C', 'Group D'].slice(0, gCount);
    const groups = groupNames.map((gName) => ({ name: gName, teams: [] }));
    pool.forEach((team, idx) => {
      const roundIdx = Math.floor(idx / gCount);
      const pos = roundIdx % 2 === 0 ? idx % gCount : gCount - 1 - (idx % gCount);
      groups[pos].teams.push(team);
    });

    const groupMatches = [];
    let matchNo = 1;
    for (const g of groups) {
      for (let i = 0; i < g.teams.length; i++) {
        for (let j = i + 1; j < g.teams.length; j++) {
          groupMatches.push({
            id: `M-GRP-${matchNo}`,
            round: 0,
            roundLabel: g.name,
            matchNo,
            teamA: g.teams[i],
            teamB: g.teams[j],
            scoreA: 0,
            scoreB: 0,
            status: 'scheduled',
            winner: '',
            turfId,
            date,
            hour: 10 + (matchNo % 12),
            nextMatchId: null,
            nextSlot: null,
            stage: 'group',
            groupName: g.name,
            events: []
          });
          matchNo += 1;
        }
      }
    }

    await Tournament.deleteMany({});
    const tournament = await Tournament.create({
      id: `TRN-${Math.floor(1000 + Math.random() * 9000)}`,
      name: name || 'TurfArena Hybrid Cup',
      sport: sport || 'Football',
      format: 8,
      turfId,
      date,
      rulebook,
      teams: pool,
      registeredTeams: existingRegistrations,
      hybridConfig: {
        enabled: true,
        groupCount: gCount,
        qualifyPerGroup: qPerGroup,
        groups,
        qualifiedTeams: []
      },
      matches: groupMatches
    });

    const state = await getHydratedState();
    res.status(201).json({ tournament: tournament.toObject(), state });
  } catch (err) {
    next(err);
  }
});

router.get('/standings', async (req, res, next) => {
  try {
    const tournament = await Tournament.findOne({});
    if (!tournament) return res.status(404).json({ error: 'Tournament not found' });
    const { standings, qualifiedTeams } = computeGroupStandings(tournament);
    res.json({ standings, qualifiedTeams });
  } catch (err) {
    next(err);
  }
});

router.post('/qualify-knockout', async (req, res, next) => {
  try {
    const tournament = await Tournament.findOne({});
    if (!tournament || !tournament.hybridConfig?.enabled) {
      return res.status(400).json({ error: 'No active group-stage tournament found.' });
    }
    const alreadyHasKnockout = (tournament.matches || []).some((m) => m.stage === 'knockout');
    if (alreadyHasKnockout) {
      return res.status(409).json({ error: 'Knockout stage has already been generated for this tournament.' });
    }

    const { qualifiedTeams } = computeGroupStandings(tournament);
    if (qualifiedTeams.length < 2) {
      return res.status(400).json({ error: 'At least 2 qualified teams are required for knockout.' });
    }

    const bracketSize = qualifiedTeams.length <= 4 ? 4 : qualifiedTeams.length <= 8 ? 8 : 16;
    const pool = [...qualifiedTeams];
    while (pool.length < bracketSize) pool.push('BYE');

    const koMatches = [];
    if (bracketSize === 4) {
      koMatches.push(
        { id: 'M-SF1', round: 1, roundLabel: 'Semifinals', matchNo: 1, teamA: pool[0], teamB: pool[3], scoreA: 0, scoreB: 0, status: 'scheduled', winner: '', turfId: tournament.turfId, date: tournament.date, hour: 18, nextMatchId: 'M-FIN', nextSlot: 'A', stage: 'knockout', events: [] },
        { id: 'M-SF2', round: 1, roundLabel: 'Semifinals', matchNo: 2, teamA: pool[1], teamB: pool[2], scoreA: 0, scoreB: 0, status: 'scheduled', winner: '', turfId: tournament.turfId, date: tournament.date, hour: 19, nextMatchId: 'M-FIN', nextSlot: 'B', stage: 'knockout', events: [] },
        { id: 'M-FIN', round: 2, roundLabel: 'Championship Final', matchNo: 3, teamA: 'TBD (SF1)', teamB: 'TBD (SF2)', scoreA: 0, scoreB: 0, status: 'scheduled', winner: '', turfId: tournament.turfId, date: tournament.date, hour: 21, nextMatchId: null, nextSlot: null, stage: 'knockout', events: [] }
      );
    } else {
      const qfPairs = [[pool[0], pool[7]], [pool[3], pool[4]], [pool[1], pool[6]], [pool[2], pool[5]]];
      for (let i = 0; i < 4; i++) {
        koMatches.push({ id: `M-QF${i + 1}`, round: 1, roundLabel: 'Quarterfinals', matchNo: i + 1, teamA: qfPairs[i][0], teamB: qfPairs[i][1], scoreA: 0, scoreB: 0, status: 'scheduled', winner: '', turfId: tournament.turfId, date: tournament.date, hour: 15 + i, nextMatchId: i < 2 ? 'M-SF1' : 'M-SF2', nextSlot: i % 2 === 0 ? 'A' : 'B', stage: 'knockout', events: [] });
      }
      koMatches.push(
        { id: 'M-SF1', round: 2, roundLabel: 'Semifinals', matchNo: 5, teamA: 'TBD (QF1)', teamB: 'TBD (QF2)', scoreA: 0, scoreB: 0, status: 'scheduled', winner: '', turfId: tournament.turfId, date: tournament.date, hour: 20, nextMatchId: 'M-FIN', nextSlot: 'A', stage: 'knockout', events: [] },
        { id: 'M-SF2', round: 2, roundLabel: 'Semifinals', matchNo: 6, teamA: 'TBD (QF3)', teamB: 'TBD (QF4)', scoreA: 0, scoreB: 0, status: 'scheduled', winner: '', turfId: tournament.turfId, date: tournament.date, hour: 21, nextMatchId: 'M-FIN', nextSlot: 'B', stage: 'knockout', events: [] },
        { id: 'M-FIN', round: 3, roundLabel: 'Championship Final', matchNo: 7, teamA: 'TBD (SF1)', teamB: 'TBD (SF2)', scoreA: 0, scoreB: 0, status: 'scheduled', winner: '', turfId: tournament.turfId, date: tournament.date, hour: 22, nextMatchId: null, nextSlot: null, stage: 'knockout', events: [] }
      );
    }

    const byId = new Map(koMatches.map((m) => [m.id, m]));
    for (const m of koMatches) {
      if (m.round === 1 && (m.teamA === 'BYE' || m.teamB === 'BYE')) {
        const adv = m.teamA === 'BYE' ? m.teamB : m.teamA;
        if (adv && adv !== 'BYE') {
          m.status = 'completed';
          m.winner = adv;
          if (m.nextMatchId && byId.has(m.nextMatchId)) {
            const nxt = byId.get(m.nextMatchId);
            if (m.nextSlot === 'A') nxt.teamA = adv;
            if (m.nextSlot === 'B') nxt.teamB = adv;
          }
        }
      }
    }

    tournament.hybridConfig.qualifiedTeams = qualifiedTeams;
    tournament.matches.push(...koMatches);
    await tournament.save();

    const state = await getHydratedState();
    res.json({ qualifiedTeams, knockoutMatches: koMatches, state });
  } catch (err) {
    next(err);
  }
});

router.post('/matches/:id/tiebreaker', async (req, res, next) => {
  try {
    const { side, outcome, runs = 0, finalize = false } = req.body;
    const tournament = await Tournament.findOne({});
    const match = tournament?.matches.find((m) => m.id === req.params.id);
    if (!match) return res.status(404).json({ error: 'Match not found' });
    if (match.scoreA !== match.scoreB) {
      return res.status(400).json({ error: 'Tie-breaker is only available when regular match scores are tied.' });
    }
    if (match.tieBreaker?.winner) {
      return res.status(409).json({ error: 'Tie-breaker has already been finalized.' });
    }

    const tbType = tournament.rulebook?.scoringType === 'runs' ? 'super_over' : 'penalty_shootout';
    match.tieBreaker = match.tieBreaker || { type: tbType, scoreA: 0, scoreB: 0, wicketsA: 0, wicketsB: 0, suddenDeath: false, winner: '', attempts: [] };
    match.tieBreaker.type = tbType;

    if (!finalize) {
      if (!['A', 'B'].includes(side)) {
        return res.status(400).json({ error: 'Valid side (A or B) is required.' });
      }
      const attemptsForSide = (match.tieBreaker.attempts || []).filter((a) => a.side === side).length;
      const round = attemptsForSide + 1;

      if (tbType === 'penalty_shootout') {
        if (!['scored', 'missed'].includes(outcome)) {
          return res.status(400).json({ error: 'Penalty outcome must be "scored" or "missed".' });
        }
        if (outcome === 'scored') {
          if (side === 'A') match.tieBreaker.scoreA += 1;
          else match.tieBreaker.scoreB += 1;
        }
        if (round > 5 && match.tieBreaker.scoreA === match.tieBreaker.scoreB) {
          match.tieBreaker.suddenDeath = true;
        }
        match.tieBreaker.attempts.push({ round, side, outcome, runs: outcome === 'scored' ? 1 : 0, timestamp: new Date() });
      } else {
        if (!['run', 'wicket'].includes(outcome)) {
          return res.status(400).json({ error: 'Super Over outcome must be "run" or "wicket".' });
        }
        const runVal = outcome === 'run' ? Number(runs) : 0;
        if (outcome === 'run' && (!Number.isInteger(runVal) || runVal < 0 || runVal > 6)) {
          return res.status(400).json({ error: 'Runs must be an integer between 0 and 6.' });
        }
        if (outcome === 'run') {
          if (side === 'A') match.tieBreaker.scoreA += runVal;
          else match.tieBreaker.scoreB += runVal;
        } else {
          if (side === 'A') match.tieBreaker.wicketsA += 1;
          else match.tieBreaker.wicketsB += 1;
        }
        match.tieBreaker.attempts.push({ round, side, outcome, runs: runVal, timestamp: new Date() });
      }
    } else {
      if (match.tieBreaker.scoreA === match.tieBreaker.scoreB) {
        return res.status(400).json({ error: 'Tie-breaker scores are still level; cannot finalize.' });
      }
      const winner = match.tieBreaker.scoreA > match.tieBreaker.scoreB ? match.teamA : match.teamB;
      match.tieBreaker.winner = winner;
      match.winner = winner;
      match.status = 'completed';

      if (match.nextMatchId) {
        const nextMatch = tournament.matches.find((m) => m.id === match.nextMatchId);
        if (nextMatch) {
          if (match.nextSlot === 'A') nextMatch.teamA = winner;
          if (match.nextSlot === 'B') nextMatch.teamB = winner;
        }
      }
    }

    await tournament.save();
    const state = await getHydratedState();
    res.json({ match, tieBreaker: match.tieBreaker, state });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
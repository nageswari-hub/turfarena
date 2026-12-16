// Mounted at /api/m1 alongside the other M1 routers.
const router = require('express').Router();
const { authMiddleware } = require('../../middleware/auth');
const Team = require('../../models/Team');

const normalize = value => String(value || '').trim().toLowerCase();

function bracket(event, owned) {
  const matches = event.matches.filter(m => !m.stage || m.stage === 'knockout');
  const registrations = event.registeredTeams || [];
  const names = new Set();
  for (const team of owned) {
    // F23 uses the team ID for the registration subdocument, even after a rename.
    const registration = registrations.find(r => String(r._id) === String(team._id));
    if (registration) {
      if (registration.status === 'approved') names.add(normalize(registration.teamName));
    } else if (normalize(team.sport) === normalize(event.sport) &&
        !registrations.some(r => normalize(r.teamName) === normalize(team.name))) {
      // Older knockout brackets have team names only.
      names.add(normalize(team.name));
    }
  }

  const rounds = new Map();
  const ownTeams = new Set();
  for (const match of matches) {
    const { id, round, roundLabel, matchNo, teamA, teamB, scoreA, scoreB,
      status, winner, date, hour, nextMatchId, nextSlot } = match;
    const ownA = names.has(normalize(teamA));
    const ownB = names.has(normalize(teamB));
    if (ownA) ownTeams.add(teamA);
    if (ownB) ownTeams.add(teamB);
    if (!rounds.has(round)) rounds.set(round, { round, label: roundLabel, matches: [] });
    rounds.get(round).matches.push({
      id, matchNo, teamA, teamB, scoreA, scoreB, status, winner, date, hour,
      nextMatchId, nextSlot, ownA, ownB
    });
  }
  const ordered = [...rounds.values()].sort((a, b) => a.round - b.round);
  for (const round of ordered) round.matches.sort((a, b) => a.matchNo - b.matchNo);
  return {
    id: event.id, name: event.name, sport: event.sport, date: event.date,
    teams: event.teams || [], ownTeams: [...ownTeams], rounds: ordered
  };
}

router.get('/tournaments/active/bracket', authMiddleware, async (req, res, next) => {
  res.set('Cache-Control', 'private, no-store');
  let Tournament;
  try {
    Tournament = require('../../models/Tournament');
  } catch (err) {
    if (err instanceof SyntaxError || err.code === 'MODULE_NOT_FOUND') {
      return res.status(503).json({ error: 'The tournament bracket service is unavailable.' });
    }
    return next(err);
  }
  try {
    const [events, owned] = await Promise.all([
      Tournament.find({ status: 'active', 'matches.0': { $exists: true } })
        .select('id name sport date teams registeredTeams._id registeredTeams.teamName registeredTeams.status ' +
          'matches.id matches.stage matches.round matches.roundLabel matches.matchNo matches.teamA matches.teamB ' +
          'matches.scoreA matches.scoreB matches.status matches.winner matches.date matches.hour matches.nextMatchId matches.nextSlot')
        .sort({ date: 1, name: 1 }).lean(),
      req.user.role === 'captain'
        ? Team.find({ captainId: req.user._id }).select('name sport').lean() : []
    ]);
    const tournaments = events.map(event => bracket(event, owned)).filter(event => event.rounds.length);
    res.json({ tournaments });
  } catch (err) {
    next(err);
  }
});

module.exports = router;

// Mounted at /api/m1 alongside the other M1 routers.
const router = require('express').Router();
const { authMiddleware } = require('../../middleware/auth');
const Team = require('../../models/Team');
const Turf = require('../../models/Turf');

const normalize = value => String(value || '').trim().toLowerCase();
const VALID_RESULTS = new Set(['WIN', 'DRAW', 'LOSS']);
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const OBJECT_ID_RE = /^[a-f\d]{24}$/i;

const EVENT_STAT_MAP = new Map([
  ['goal', 'goals'],
  ['penalty goal', 'goals'],
  ['yellow card', 'yellowCards'],
  ['red card', 'redCards'],
  ['mvp highlight', 'mvpAwards'],
  ['mvp', 'mvpAwards']
]);

function positiveInteger(value) {
  return typeof value === 'string' && /^[1-9]\d*$/.test(value) && Number.isSafeInteger(Number(value));
}

function loadTournamentModel() {
  try {
    return require('../../models/Tournament');
  } catch (err) {
    if (err instanceof SyntaxError || err.code === 'MODULE_NOT_FOUND') return null;
    throw err;
  }
}

function resolveUserTeamSide(tournament, match, userTeams, userTeamName) {
  const registrations = tournament.registeredTeams || [];

  for (const team of userTeams) {
    const entry = registrations.find(r => String(r._id) === String(team._id));
    if (entry && entry.status !== 'approved') continue;
    if (!entry && (
      normalize(tournament.sport) !== normalize(team.sport) ||
      registrations.some(r => normalize(r.teamName) === normalize(team.name))
    )) continue;

    const candidate = normalize(entry?.teamName || team.name);
    if (candidate && normalize(match.teamA) === candidate) {
      return { side: 'A', myTeam: match.teamA, opponent: match.teamB };
    }
    if (candidate && normalize(match.teamB) === candidate) {
      return { side: 'B', myTeam: match.teamB, opponent: match.teamA };
    }
  }

  const profileTeam = normalize(userTeamName);
  if (profileTeam) {
    if (normalize(match.teamA) === profileTeam) {
      return { side: 'A', myTeam: match.teamA, opponent: match.teamB };
    }
    if (normalize(match.teamB) === profileTeam) {
      return { side: 'B', myTeam: match.teamB, opponent: match.teamA };
    }
  }

  return null;
}

function computeMatchResult(match, side, myTeam, opponent, myScore, opponentScore) {
  const winner = normalize(match.winner || match.tieBreaker?.winner);
  if (winner) {
    if (winner === normalize(myTeam) || winner === normalize(side)) return 'WIN';
    if (winner === normalize(opponent)) return 'LOSS';
  }
  if (myScore > opponentScore) return 'WIN';
  if (myScore < opponentScore) return 'LOSS';
  return 'DRAW';
}

function extractPersonalStatsAndEvents(match, userId, userName, myTeam) {
  const uid = String(userId);
  const uname = normalize(userName);
  const myTeamNorm = normalize(myTeam);
  const personalStats = { goals: 0, yellowCards: 0, redCards: 0, mvpAwards: 0 };
  const events = [];
  let hasMvp = false;

  for (const event of match.events || []) {
    if (event.deleted) continue;
    const rawType = normalize(event.type).replace(/[_-]+/g, ' ');
    const stat = EVENT_STAT_MAP.get(rawType);
    const playerRef = String(event.playerId || '').trim();
    const isCurrentUser =
      (playerRef && OBJECT_ID_RE.test(playerRef) && playerRef === uid) ||
      (playerRef && !OBJECT_ID_RE.test(playerRef) && uname && normalize(playerRef) === uname &&
        (!event.team || !myTeamNorm || normalize(event.team) === myTeamNorm));

    if (stat && isCurrentUser) {
      if (stat === 'mvpAwards') hasMvp = true;
      else personalStats[stat]++;
    }

    events.push({
      minute: event.minute,
      team: event.team || '',
      type: event.type || '',
      detail: event.detail || '',
      playerId: playerRef,
      timestamp: event.timestamp ?? null
    });
  }
  if (hasMvp) personalStats.mvpAwards = 1;

  events.sort((a, b) => (a.minute || 0) - (b.minute || 0));
  return { personalStats, events, appearedInEvents: Object.values(personalStats).some(v => v > 0) };
}

router.get('/matches/history', authMiddleware, async (req, res, next) => {
  res.set('Cache-Control', 'private, no-store');

  const Tournament = loadTournamentModel();
  if (!Tournament) {
    return res.status(503).json({
      error: 'Match history data is unavailable because the Tournament model could not be loaded.'
    });
  }

  const from = typeof req.query.from === 'string' ? req.query.from.trim()
    : typeof req.query.startDate === 'string' ? req.query.startDate.trim() : '';
  const to = typeof req.query.to === 'string' ? req.query.to.trim()
    : typeof req.query.endDate === 'string' ? req.query.endDate.trim() : '';
  const resultFilter = typeof req.query.result === 'string' ? req.query.result.trim().toUpperCase() : 'ALL';
  const search = typeof req.query.search === 'string' ? req.query.search.trim() : '';
  const pageParam = typeof req.query.page === 'string' ? req.query.page.trim() : '1';
  const limitParam = typeof req.query.limit === 'string' ? req.query.limit.trim() : '10';

  if (from && !DATE_RE.test(from)) {
    return res.status(400).json({ error: 'Invalid start date format. Use YYYY-MM-DD.' });
  }
  if (to && !DATE_RE.test(to)) {
    return res.status(400).json({ error: 'Invalid end date format. Use YYYY-MM-DD.' });
  }
  if (from && to && from > to) {
    return res.status(400).json({ error: 'Start date cannot be after end date.' });
  }
  if (resultFilter && resultFilter !== 'ALL' && !VALID_RESULTS.has(resultFilter)) {
    return res.status(400).json({ error: 'Result filter must be ALL, WIN, DRAW, or LOSS.' });
  }
  if (search.length > 100) {
    return res.status(400).json({ error: 'Search query must be at most 100 characters.' });
  }
  if (!positiveInteger(pageParam) || !positiveInteger(limitParam)) {
    return res.status(400).json({ error: 'Page and limit must be positive integers.' });
  }

  const currentPage = Number(pageParam);
  const pageSize = Math.min(Number(limitParam), 50);
  const offset = (currentPage - 1) * pageSize;

  try {
    const user = req.user;
    const userTeams = await Team.find({
      $or: [{ captainId: user._id }, { members: user._id }]
    }).select('_id name sport').lean();

    const teamIds = userTeams.map(t => t._id);
    const teamNames = [...new Set([
      ...userTeams.map(t => t.name).filter(Boolean),
      ...(user.teamName ? [user.teamName] : [])
    ])];

    const uidStr = String(user._id);
    const matchClauses = [
      { 'matches.events.playerId': uidStr },
      ...(user.name ? [{ 'matches.events.playerId': user.name }] : []),
      ...(teamIds.length ? [{ 'registeredTeams._id': { $in: teamIds } }] : []),
      ...(teamNames.length ? [{ 'matches.teamA': { $in: teamNames } }, { 'matches.teamB': { $in: teamNames } }] : [])
    ];

    const tournaments = await Tournament.find({
      'matches.status': 'completed',
      $or: matchClauses
    }).collation({ locale: 'en', strength: 2 }).select(
      'id name sport registeredTeams._id registeredTeams.teamName registeredTeams.status ' +
      'matches.id matches.roundLabel matches.teamA matches.teamB matches.scoreA matches.scoreB ' +
      'matches.status matches.winner matches.tieBreaker.winner matches.turfId matches.date matches.hour ' +
      'matches.events.minute matches.events.team matches.events.type matches.events.detail ' +
      'matches.events.playerId matches.events.timestamp matches.events.deleted'
    ).lean();

    const allCompleted = [];
    for (const tournament of tournaments) {
      for (const match of tournament.matches || []) {
        if (match.status !== 'completed') continue;

        let sideInfo = resolveUserTeamSide(tournament, match, userTeams, user.teamName);
        const eventScan = extractPersonalStatsAndEvents(
          match,
          user._id,
          user.name,
          sideInfo?.myTeam || ''
        );

        if (!sideInfo && eventScan.appearedInEvents) {
          const eventTeam = (match.events || []).find(
            e => !e.deleted && String(e.playerId || '').trim() === uidStr && e.team
          )?.team;
          const isB = eventTeam && normalize(eventTeam) === normalize(match.teamB);
          sideInfo = isB
            ? { side: 'B', myTeam: match.teamB, opponent: match.teamA }
            : { side: 'A', myTeam: match.teamA, opponent: match.teamB };
        }
        if (!sideInfo) continue;

        const scoreA = Number(match.scoreA ?? 0);
        const scoreB = Number(match.scoreB ?? 0);
        const myScore = sideInfo.side === 'A' ? scoreA : scoreB;
        const opponentScore = sideInfo.side === 'A' ? scoreB : scoreA;
        const result = computeMatchResult(
          match,
          sideInfo.side,
          sideInfo.myTeam,
          sideInfo.opponent,
          myScore,
          opponentScore
        );

        allCompleted.push({
          id: match.id,
          tournamentId: tournament.id,
          tournamentName: tournament.name,
          sport: tournament.sport,
          roundLabel: match.roundLabel || '',
          date: match.date || '',
          hour: Number.isInteger(match.hour) ? match.hour : null,
          time: Number.isInteger(match.hour) ? `${String(match.hour).padStart(2, '0')}:00` : '',
          turfId: match.turfId || '',
          teamA: match.teamA,
          teamB: match.teamB,
          myTeam: sideInfo.myTeam,
          opponent: sideInfo.opponent,
          scoreA,
          scoreB,
          myScore,
          opponentScore,
          winner: match.winner || match.tieBreaker?.winner || '',
          result,
          personalStats: eventScan.personalStats,
          events: eventScan.events
        });
      }
    }

    const turfIds = [...new Set(allCompleted.map(m => m.turfId).filter(Boolean))];
    const turfs = turfIds.length ? await Turf.find({ id: { $in: turfIds } }, 'id name -_id').lean() : [];
    const turfNames = new Map(turfs.map(t => [t.id, t.name]));

    const searchLower = search.toLowerCase();
    const filtered = allCompleted
      .map(m => ({ ...m, turfName: turfNames.get(m.turfId) || m.turfId }))
      .filter(m => {
        if (from && m.date < from) return false;
        if (to && m.date > to) return false;
        if (resultFilter !== 'ALL' && m.result !== resultFilter) return false;
        if (searchLower) {
          const haystack = [m.opponent, m.teamA, m.teamB, m.turfName, m.tournamentName]
            .map(v => String(v || '').toLowerCase())
            .join(' ');
          if (!haystack.includes(searchLower)) return false;
        }
        return true;
      })
      .sort((a, b) =>
        b.date.localeCompare(a.date) ||
        (b.hour ?? -1) - (a.hour ?? -1) ||
        String(b.id).localeCompare(String(a.id))
      );

    const totalRecords = filtered.length;
    const totalPages = Math.max(1, Math.ceil(totalRecords / pageSize));
    const matches = filtered.slice(offset, offset + pageSize);

    res.json({
      matches,
      totalRecords,
      totalPages,
      currentPage,
      pageSize
    });
  } catch (err) {
    next(err);
  }
});

module.exports = router;

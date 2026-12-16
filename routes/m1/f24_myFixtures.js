// Mounted at /api/m1 alongside the other M1 routers.
const router = require('express').Router();
const { authMiddleware } = require('../../middleware/auth');
const Team = require('../../models/Team');
const Turf = require('../../models/Turf');

const normalize = name => String(name || '').trim().toLowerCase();

router.get('/fixtures', authMiddleware, async (req, res, next) => {
  res.set('Cache-Control', 'private, no-store');
  const { team } = req.query;
  if (typeof team !== 'string' || !/^[a-f\d]{24}$/i.test(team)) {
    return res.status(400).json({ error: 'Select a valid team ID.' });
  }
  try {
    const selected = await Team.findOne({
      _id: team,
      $or: [{ captainId: req.user._id }, { members: req.user._id }]
    }).select('name sport').lean();
    if (!selected) return res.status(403).json({ error: 'You do not have access to this team.' });

    let Tournament;
    try {
      Tournament = require('../../models/Tournament');
    } catch (err) {
      if (!(err instanceof SyntaxError) && err.code !== 'MODULE_NOT_FOUND') throw err;
      return res.status(503).json({ error: 'The tournament fixture service is unavailable.' });
    }

    const events = await Tournament.find({
      status: 'active',
      'matches.status': { $in: ['scheduled', 'live'] },
      $or: [
        { 'registeredTeams._id': selected._id },
        { 'matches.teamA': selected.name },
        { 'matches.teamB': selected.name }
      ]
    }).collation({ locale: 'en', strength: 2 }).select(
      'id name sport registeredTeams._id registeredTeams.teamName registeredTeams.status ' +
      'matches.id matches.teamA matches.teamB matches.date matches.hour matches.turfId matches.status'
    ).lean();

    const fixtures = [];
    const now = Date.now();
    for (const event of events) {
      // F23 uses the team's ID as the registration ID. Older brackets store names only.
      const registrations = event.registeredTeams || [];
      const entry = registrations.find(r => String(r._id) === String(selected._id));
      if (entry && entry.status !== 'approved') continue;
      if (!entry && (normalize(event.sport) !== normalize(selected.sport) ||
          registrations.some(r => normalize(r.teamName) === normalize(selected.name)))) continue;
      const name = normalize(entry?.teamName || selected.name);
      for (const match of event.matches) {
        if (!['scheduled', 'live'].includes(match.status)) continue;
        const first = normalize(match.teamA) === name;
        if (!first && normalize(match.teamB) !== name) continue;
        if (!Number.isInteger(match.hour) || match.hour < 0 || match.hour > 23) continue;
        const time = String(match.hour).padStart(2, '0') + ':00';
        const kickoff = Date.parse(match.date + 'T' + time + ':00+05:30');
        if (!Number.isFinite(kickoff) || (match.status === 'scheduled' && kickoff < now)) continue;
        fixtures.push({
          tournamentId: event.id, tournamentName: event.name, matchId: match.id,
          opponent: first ? match.teamB : match.teamA, turfId: match.turfId,
          date: match.date, time, status: match.status
        });
      }
    }
    fixtures.sort((a, b) => a.date.localeCompare(b.date) || a.time.localeCompare(b.time));
    const ids = [...new Set(fixtures.map(f => f.turfId))];
    const turfs = ids.length ? await Turf.find({ id: { $in: ids } }, 'id name').lean() : [];
    const names = new Map(turfs.map(t => [t.id, t.name]));
    for (const fixture of fixtures) fixture.pitch = names.get(fixture.turfId) || fixture.turfId;
    res.json({ teamId: selected._id, teamName: selected.name, fixtures });
  } catch (err) {
    next(err);
  }
});

module.exports = router;

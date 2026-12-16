// Mounted at /api/m1 alongside the other M1 routers.
const router = require('express').Router();
const { authMiddleware, requireRole } = require('../../middleware/auth');
const Team = require('../../models/Team');

function tournaments() {
  try {
    return require('../../models/Tournament');
  } catch (err) {
    if (!(err instanceof SyntaxError) && err.code !== 'MODULE_NOT_FOUND') throw err;
    throw Object.assign(new Error('Tournament integration is unavailable.'), { status: 503 });
  }
}

function openEvents() {
  return {
    status: 'active',
    date: { $gte: new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' }) },
    format: { $in: [4, 8, 16] },
    'matches.status': { $nin: ['live', 'completed'] }
  };
}

function available(event) {
  const used = (event.registeredTeams || []).filter(t => t.status !== 'rejected').length;
  return Math.max(0, event.format - used);
}

const normalize = value => String(value || '').trim().toLowerCase();

// The shared state API exposes only one tournament. Return a public-field list
// without disclosing other teams' captain names or payment details.
router.get('/tournaments', authMiddleware, async (req, res, next) => {
  try {
    const Tournament = tournaments();
    const events = await Tournament.find(openEvents())
      .select('id name sport date entryFee format registeredTeams._id registeredTeams.teamName registeredTeams.status')
      .sort({ date: 1, name: 1 }).lean();
    const owned = req.user.role === 'captain'
      ? await Team.find({ captainId: req.user._id }).select('name').lean() : [];
    res.set('Cache-Control', 'private, no-store').json({
      tournaments: events.map(event => ({
        id: event.id, name: event.name, date: event.date, sport: event.sport,
        entryFee: Number.isFinite(event.entryFee) ? event.entryFee : null,
        capacity: event.format, available: available(event),
        registrations: owned.flatMap(team => {
          const entry = event.registeredTeams?.find(t => String(t._id) === String(team._id) ||
            normalize(t.teamName) === normalize(team.name));
          return entry ? [{ teamId: team._id, status: entry.status }] : [];
        })
      }))
    });
  } catch (err) {
    next(err);
  }
});

router.post('/tournaments/:id/register', authMiddleware, requireRole('captain'), async (req, res, next) => {
  const { id } = req.params;
  const { teamId } = req.body || {};
  const objectId = /^[a-f\d]{24}$/i;
  if (!/^[a-z0-9_-]{1,96}$/i.test(id) || typeof teamId !== 'string' || !objectId.test(teamId)) {
    return res.status(400).json({ error: 'Invalid tournament or team ID.' });
  }
  try {
    const team = await Team.findOne({ _id: teamId, captainId: req.user._id }).select('name sport').lean();
    if (!team) return res.status(403).json({ error: 'Select a team you captain.' });
    const Tournament = tournaments();
    const lookup = objectId.test(id) ? { $or: [{ _id: id }, { id }] } : { id };
    const event = await Tournament.findOne(lookup).select('id sport registeredTeams').lean();
    if (!event) return res.status(404).json({ error: 'Tournament not found.' });
    const duplicate = () => res.status(409).json({ error: 'This team is already registered.' });
    if (event.registeredTeams?.some(t => String(t._id) === String(team._id) ||
        normalize(t.teamName) === normalize(team.name))) return duplicate();
    if (normalize(team.sport) !== normalize(event.sport)) {
      return res.status(400).json({ error: 'The team sport must match the tournament.' });
    }

    // Member 3 uses the registration subdocument ID. Reuse the team ID so a
    // rename cannot bypass the duplicate check. Legacy entries also match by name.
    const registration = {
      _id: team._id, teamName: team.name, captain: req.user.name,
      paidEntry: false, status: 'pending'
    };
    const unique = {
      'registeredTeams._id': { $ne: team._id },
      'registeredTeams.teamName': { $ne: team.name }
    };
    const updated = await Tournament.findOneAndUpdate({
      _id: event._id, sport: event.sport, ...openEvents(), ...unique,
      $expr: { $lt: [
        { $size: { $filter: {
          input: { $ifNull: ['$registeredTeams', []] },
          as: 'team', cond: { $ne: ['$$team.status', 'rejected'] }
        } } },
        '$format'
      ] }
    }, {
      $push: { registeredTeams: registration }, $inc: { __v: 1 }
    }, {
      new: true, runValidators: true, collation: { locale: 'en', strength: 2 },
      projection: { format: 1, 'registeredTeams.status': 1 }
    }).lean();
    if (!updated) {
      const repeated = await Tournament.exists({
        _id: event._id, $or: [{ 'registeredTeams._id': team._id }, { 'registeredTeams.teamName': team.name }]
      }).collation({ locale: 'en', strength: 2 });
      if (repeated) return duplicate();
      return res.status(409).json({ error: 'Registration is closed or the tournament is full.' });
    }
    res.status(201).json({
      tournamentId: event.id, teamId: team._id, status: 'pending', available: available(updated)
    });
  } catch (err) {
    if (err.code === 11000) return res.status(409).json({ error: 'This team is already registered.' });
    next(err);
  }
});

module.exports = router;

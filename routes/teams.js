const router = require('express').Router();
const Team = require('../models/Team');
const User = require('../models/User');
const Booking = require('../models/Booking');
const { requireRole } = require('../middleware/auth');

const validId = id => typeof id === 'string' && /^[a-f\d]{24}$/i.test(id);
const roster = { path: 'members', select: 'name playingPosition' };
const fail = (status, message) => { throw Object.assign(new Error(message), { status }); };

function handle(action) {
  return async (req, res, next) => {
    try {
      let team;
      if (req.params.id) {
        if (!validId(req.params.id)) fail(400, 'Invalid team ID.');
        team = await Team.findOne({ _id: req.params.id, captainId: req.user._id }).select('+inviteCode');
        if (!team) fail(404, 'Team not found.');
      }
      await action(req, res, team);
    } catch (err) {
      if (err.name === 'VersionError') return res.status(409).json({ error: 'Team changed. Refresh and try again.' });
      if (err.status) return res.status(err.status).json({ error: err.message });
      next(err);
    }
  };
}

async function playerIds(ids) {
  if (!Array.isArray(ids) || !ids.every(validId)) fail(400, 'Enter valid player IDs.');
  const normalized = ids.map(id => id.toLowerCase());
  if (new Set(normalized).size !== ids.length) fail(409, 'Duplicate squad member.');
  if (ids.length && await User.countDocuments({ _id: { $in: normalized }, role: 'player' }) !== ids.length) {
    fail(400, 'Each member must be a registered player.');
  }
  return normalized;
}

async function save(req, res, team = new Team({ captainId: req.user._id })) {
  const body = req.body || {};
  if (!Object.keys(body).length || Object.keys(body).some(key => !['name', 'sport', 'members'].includes(key))) {
    fail(400, 'Only team name, sport and members can be edited.');
  }
  for (const [field, limit] of [['name', 80], ['sport', 50]]) {
    if (!team.isNew && !(field in body)) continue;
    const value = body[field];
    if (typeof value !== 'string' || !value.trim() || value.trim().length > limit) {
      fail(400, 'Enter a valid team ' + field + ' (up to ' + limit + ' characters).');
    }
    team[field] = value.trim();
  }
  if ('members' in body) team.members = await playerIds(body.members);
  const status = team.isNew ? 201 : 200;
  if (team.isNew) await team.saveWithInvite();
  else await team.save();
  res.status(status).json(await team.populate(roster));
}

router.post('/join', requireRole('player'), handle(async (req, res) => {
  const input = req.body?.inviteCode;
  if (typeof input !== 'string' || !/^[a-z0-9]{6}$/i.test(input.trim())) {
    fail(400, 'Enter a six-character invitation code.');
  }
  const inviteCode = input.trim().toUpperCase();
  const team = await Team.findOneAndUpdate(
    { inviteCode, members: { $ne: req.user._id } },
    { $addToSet: { members: req.user._id }, $inc: { __v: 1 } },
    { new: true }
  ).select('name sport members').populate(roster);
  if (!team) {
    if (await Team.exists({ inviteCode })) fail(409, 'You are already on this team.');
    fail(404, 'Invalid invitation code. Check with your captain.');
  }
  res.json(team);
}));

router.get('/mine', requireRole('player'), handle(async (req, res) => {
  res.json(await Team.find({ members: req.user._id }).select('name sport members').populate(roster));
}));

router.use(requireRole('captain'));
router.get('/', handle(async (req, res) => {
  const teams = await Team.find({ captainId: req.user._id }).select('+inviteCode').sort({ createdAt: 1 });
  const assigned = await Promise.all(teams.map(team => team.inviteCode ? team : team.saveWithInvite()));
  res.set('Cache-Control', 'no-store').json(await Team.populate(assigned.filter(Boolean), roster));
}));
router.get('/:id', handle(async (req, res, team) => {
  const current = team.inviteCode ? team : await team.saveWithInvite();
  if (!current) fail(404, 'Team not found.');
  res.set('Cache-Control', 'no-store').json(await current.populate(roster));
}));
router.post('/', handle(save));
router.put('/:id', handle(save));

router.post('/:id/members', handle(async (req, res, team) => {
  const [id] = await playerIds([req.body?.playerId]);
  if (team.members.some(member => String(member) === id)) fail(409, 'Player already on this team.');
  team.members.push(id);
  await team.save();
  res.json(await team.populate(roster));
}));

router.delete('/:id/members/:playerId', handle(async (req, res, team) => {
  const { playerId } = req.params;
  if (!validId(playerId)) fail(400, 'Invalid player ID.');
  if (!team.members.some(member => String(member) === playerId.toLowerCase())) fail(404, 'Player not on this team.');
  team.members.pull(playerId);
  await team.save();
  res.json(await team.populate(roster));
}));

router.delete('/:id', handle(async (req, res, team) => {
  const active = await Booking.exists({
    status: { $in: ['confirmed', 'split_pending'] },
    $or: [
      { teamId: team._id },
      { teamId: null, teamName: team.name, playerId: req.user._id },
      { teamId: null, teamName: team.name, playerId: null, captainName: req.user.name }
    ]
  });
  if (active) fail(409, 'This team has active bookings and cannot be deleted.');
  // Booking creation increments the version, so a concurrent booking invalidates this check.
  const result = await Team.deleteOne({ _id: team._id, captainId: req.user._id, __v: team.__v });
  if (!result.deletedCount) fail(409, 'Team changed. Refresh and try again.');
  res.sendStatus(204);
}));

module.exports = router;

// Mounted at /api/m1 alongside the other M1 routers.
const router = require('express').Router();
const { authMiddleware, requireRole } = require('../../middleware/auth');
const TeamInvitation = require('../../models/m1/TeamInvitation');
const Team = require('../../models/Team');
const User = require('../../models/User');

const validObjectId = id => typeof id === 'string' && /^[a-f\d]{24}$/i.test(id);

const POPULATE_FIELDS = [
  { path: 'teamId', select: 'name sport captainId' },
  { path: 'senderId', select: 'name role' },
  { path: 'receiverId', select: 'name playingPosition preferredSport role' }
];

function serializeInvitation(doc) {
  const obj = typeof doc.toObject === 'function' ? doc.toObject() : doc;
  return {
    id: String(obj._id),
    teamId: obj.teamId?._id ? String(obj.teamId._id) : String(obj.teamId),
    teamName: obj.teamId?.name || '',
    sport: obj.teamId?.sport || '',
    senderId: obj.senderId?._id ? String(obj.senderId._id) : String(obj.senderId),
    senderName: obj.senderId?.name || '',
    receiverId: obj.receiverId?._id ? String(obj.receiverId._id) : String(obj.receiverId),
    receiverName: obj.receiverId?.name || '',
    receiverPosition: obj.receiverId?.playingPosition || '',
    status: obj.status,
    respondedAt: obj.respondedAt || null,
    createdAt: obj.createdAt
  };
}

router.get('/team-invitations/players', authMiddleware, requireRole('captain'), async (req, res, next) => {
  res.set('Cache-Control', 'private, no-store');
  const search = typeof req.query.search === 'string' ? req.query.search.trim() : '';
  if (search.length > 100 || /[\x00-\x1f]/.test(search)) {
    return res.status(400).json({ error: 'Search query must be valid text up to 100 characters.' });
  }
  try {
    const filter = { role: 'player' };
    if (search) {
      const escaped = search.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      filter.$or = [
        { name: new RegExp(escaped, 'i') },
        { preferredSport: new RegExp(escaped, 'i') },
        { playingPosition: new RegExp(escaped, 'i') }
      ];
    }
    const players = await User.find(filter)
      .select('_id name preferredSport playingPosition')
      .sort({ name: 1 })
      .limit(20)
      .lean();
    res.json({
      players: players.map(p => ({
        id: String(p._id),
        name: p.name,
        preferredSport: p.preferredSport || '',
        playingPosition: p.playingPosition || ''
      }))
    });
  } catch (err) {
    next(err);
  }
});

router.get('/team-invitations', authMiddleware, async (req, res, next) => {
  res.set('Cache-Control', 'private, no-store');
  try {
    const userId = req.user._id;
    const [incomingDocs, outgoingDocs, captainTeams] = await Promise.all([
      TeamInvitation.find({ receiverId: userId })
        .sort({ createdAt: -1 })
        .populate(POPULATE_FIELDS)
        .lean(),
      TeamInvitation.find({ senderId: userId })
        .sort({ createdAt: -1 })
        .populate(POPULATE_FIELDS)
        .lean(),
      req.user.role === 'captain'
        ? Team.find({ captainId: userId }).select('_id name sport members').sort({ createdAt: 1 }).lean()
        : Promise.resolve([])
    ]);

    res.json({
      incoming: incomingDocs.map(serializeInvitation),
      outgoing: outgoingDocs.map(serializeInvitation),
      teams: captainTeams.map(t => ({
        id: String(t._id),
        name: t.name,
        sport: t.sport,
        memberIds: (t.members || []).map(String)
      }))
    });
  } catch (err) {
    next(err);
  }
});

router.post('/team-invitations', authMiddleware, requireRole('captain'), async (req, res, next) => {
  res.set('Cache-Control', 'private, no-store');
  const { teamId } = req.body || {};
  const receiverId = req.body?.receiverId || req.body?.playerId;

  if (!validObjectId(teamId)) {
    return res.status(400).json({ error: 'Select a valid team ID.' });
  }
  if (!validObjectId(receiverId)) {
    return res.status(400).json({ error: 'Select a valid player ID.' });
  }
  if (String(receiverId).toLowerCase() === String(req.user._id).toLowerCase()) {
    return res.status(400).json({ error: 'You cannot invite yourself.' });
  }

  try {
    const [team, receiver] = await Promise.all([
      Team.findById(teamId).select('_id captainId members name sport').lean(),
      User.findById(receiverId).select('_id name role').lean()
    ]);

    if (!team) {
      return res.status(404).json({ error: 'Team not found.' });
    }
    if (String(team.captainId) !== String(req.user._id)) {
      return res.status(403).json({ error: 'Only the team captain can send invitations.' });
    }
    if (!receiver) {
      return res.status(404).json({ error: 'Invited player not found.' });
    }
    if (receiver.role !== 'player') {
      return res.status(400).json({ error: 'Only registered players can be invited to a team.' });
    }
    if ((team.members || []).some(m => String(m) === String(receiver._id))) {
      return res.status(409).json({ error: 'Player is already on this team.' });
    }

    await TeamInvitation.init();
    const created = await TeamInvitation.create({
      teamId: team._id,
      senderId: req.user._id,
      receiverId: receiver._id,
      status: 'PENDING'
    });

    const populated = await TeamInvitation.findById(created._id)
      .populate(POPULATE_FIELDS)
      .lean();

    res.status(201).json({ invitation: serializeInvitation(populated) });
  } catch (err) {
    if (err.code === 11000) {
      return res.status(409).json({ error: 'A pending invitation already exists for this player and team.' });
    }
    next(err);
  }
});

router.patch('/team-invitations/:id/respond', authMiddleware, async (req, res, next) => {
  res.set('Cache-Control', 'private, no-store');
  const { id } = req.params;
  if (!validObjectId(id)) {
    return res.status(400).json({ error: 'Invalid invitation ID.' });
  }

  const rawChoice = String(req.body?.status ?? req.body?.action ?? '').trim().toUpperCase();
  const nextStatus = rawChoice === 'ACCEPT' || rawChoice === 'ACCEPTED' ? 'ACCEPTED'
    : rawChoice === 'DECLINE' || rawChoice === 'DECLINED' ? 'DECLINED'
      : null;

  if (!nextStatus) {
    return res.status(400).json({ error: 'Response must be ACCEPTED or DECLINED.' });
  }

  try {
    const existing = await TeamInvitation.findById(id).lean();
    if (!existing) {
      return res.status(404).json({ error: 'Invitation not found.' });
    }
    if (String(existing.receiverId) !== String(req.user._id)) {
      return res.status(403).json({ error: 'Only the invited player can respond to this invitation.' });
    }
    if (existing.status !== 'PENDING') {
      return res.status(409).json({ error: `Invitation is already ${existing.status}.` });
    }

    let updatedDoc;
    await TeamInvitation.db.transaction(async session => {
      updatedDoc = await TeamInvitation.findOneAndUpdate(
        { _id: id, receiverId: req.user._id, status: 'PENDING' },
        { $set: { status: nextStatus, respondedAt: new Date() } },
        { new: true, session }
      );
      if (!updatedDoc) {
        throw Object.assign(new Error('Invitation is no longer pending.'), { status: 409 });
      }

      if (nextStatus === 'ACCEPTED') {
        if (req.user.role !== 'player') {
          throw Object.assign(new Error('Only registered players can join a team.'), { status: 403 });
        }
        // Mirror routes/teams.js membership update atomically within the same transaction.
        const team = await Team.findOneAndUpdate(
          { _id: updatedDoc.teamId, members: { $ne: req.user._id } },
          { $addToSet: { members: req.user._id }, $inc: { __v: 1 } },
          { new: true, session }
        );
        if (!team) {
          const teamExists = await Team.exists({ _id: updatedDoc.teamId }).session(session);
          if (!teamExists) {
            throw Object.assign(new Error('Team no longer exists.'), { status: 404 });
          }
          throw Object.assign(new Error('You are already on this team.'), { status: 409 });
        }
      }
    });

    const populated = await TeamInvitation.findById(updatedDoc._id)
      .populate(POPULATE_FIELDS)
      .lean();

    res.json({ invitation: serializeInvitation(populated) });
  } catch (err) {
    if (err.status) {
      return res.status(err.status).json({ error: err.message });
    }
    next(err);
  }
});

router.patch('/team-invitations/:id/cancel', authMiddleware, requireRole('captain'), async (req, res, next) => {
  res.set('Cache-Control', 'private, no-store');
  const { id } = req.params;
  if (!validObjectId(id)) {
    return res.status(400).json({ error: 'Invalid invitation ID.' });
  }

  try {
    const existing = await TeamInvitation.findById(id).lean();
    if (!existing) {
      return res.status(404).json({ error: 'Invitation not found.' });
    }
    const ownsTeam = await Team.exists({ _id: existing.teamId, captainId: req.user._id });
    if (String(existing.senderId) !== String(req.user._id) || !ownsTeam) {
      return res.status(403).json({ error: 'Only the sending captain can cancel this invitation.' });
    }
    if (existing.status !== 'PENDING') {
      return res.status(409).json({ error: `Cannot cancel an invitation that is ${existing.status}.` });
    }

    const updated = await TeamInvitation.findOneAndUpdate(
      { _id: id, senderId: req.user._id, status: 'PENDING' },
      { $set: { status: 'CANCELLED', respondedAt: new Date() } },
      { new: true }
    ).populate(POPULATE_FIELDS).lean();

    if (!updated) {
      return res.status(409).json({ error: 'Invitation is no longer pending.' });
    }

    res.json({ invitation: serializeInvitation(updated) });
  } catch (err) {
    next(err);
  }
});

module.exports = router;

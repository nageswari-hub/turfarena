// Mounted at /api/m1 alongside the other M1 routers.
const router = require('express').Router();
const { authMiddleware } = require('../../middleware/auth');
const Booking = require('../../models/Booking');
const Team = require('../../models/Team');
const Turf = require('../../models/Turf');

const VALID_RESPONSES = ['IN', 'MAYBE', 'OUT'];

function todayIST() {
  return new Date(Date.now() + 5.5 * 60 * 60 * 1000).toISOString().slice(0, 10);
}

function readRsvpValue(entry) {
  if (typeof entry === 'string') return VALID_RESPONSES.includes(entry) ? entry : null;
  if (entry && typeof entry.response === 'string') {
    return VALID_RESPONSES.includes(entry.response) ? entry.response : null;
  }
  return null;
}

function computeCounts(rsvps) {
  const counts = { IN: 0, MAYBE: 0, OUT: 0 };
  for (const entry of Object.values(rsvps || {})) {
    const val = readRsvpValue(entry);
    if (val) counts[val]++;
  }
  return counts;
}

function isUserInTeam(team, userId) {
  if (!team) return false;
  const uid = String(userId);
  if (String(team.captainId) === uid) return true;
  return Array.isArray(team.members) && team.members.some(m => String(m) === uid);
}

async function verifyTeamMembership(booking, user, teamCache) {
  const userId = user._id;
  if (booking.playerId && String(booking.playerId) === String(userId)) {
    return true;
  }

  if (booking.teamId) {
    const key = String(booking.teamId);
    const team = teamCache
      ? teamCache.get(key)
      : await Team.findById(booking.teamId).select('captainId members').lean();
    return isUserInTeam(team, userId);
  }

  // Legacy/seeded bookings without teamId: match a Team owned/joined by this user
  const teamQuery = {
    name: booking.teamName,
    ...(booking.playerId ? { captainId: booking.playerId } : {}),
    $or: [{ captainId: userId }, { members: userId }]
  };
  const matchingTeam = await Team.findOne(teamQuery).select('_id').lean();
  if (matchingTeam) return true;

  // Seeded bookings without playerId/teamId for a captain's profile team
  if (
    !booking.playerId &&
    user.role === 'captain' &&
    user.teamName &&
    booking.teamName === user.teamName &&
    booking.captainName === user.name
  ) {
    return true;
  }

  return false;
}

router.post('/bookings/:id/rsvp', authMiddleware, async (req, res, next) => {
  res.set('Cache-Control', 'private, no-store');
  try {
    const bookingId = typeof req.params.id === 'string' ? req.params.id.trim() : '';
    if (!bookingId || bookingId.length > 128) {
      return res.status(400).json({ error: 'Invalid booking ID.' });
    }

    const { response } = req.body || {};
    if (typeof response !== 'string' || !VALID_RESPONSES.includes(response)) {
      return res.status(400).json({ error: 'Response must be IN, MAYBE, or OUT.' });
    }

    const booking = await Booking.collection.findOne(
      { id: bookingId },
      { projection: { id: 1, date: 1, status: 1, teamId: 1, teamName: 1, captainName: 1, playerId: 1, rsvps: 1 } }
    );
    if (!booking) {
      return res.status(404).json({ error: 'Booking not found.' });
    }

    if (!['confirmed', 'split_pending'].includes(booking.status)) {
      return res.status(400).json({ error: 'Cannot RSVP to a cancelled or refunded booking.' });
    }

    if (typeof booking.date === 'string' && booking.date < todayIST()) {
      return res.status(400).json({ error: 'Cannot RSVP to a past booking.' });
    }

    const isMember = await verifyTeamMembership(booking, req.user);
    if (!isMember) {
      return res.status(403).json({ error: 'You are not a member of this booking\'s team.' });
    }

    // Key by userId so each player has at most one RSVP per booking and updates overwrite cleanly.
    // Never touch payment shares (teammates, splitTotalShares, splitPaidShares, amount).
    const uid = String(req.user._id);
    const updated = await Booking.collection.findOneAndUpdate(
      { id: bookingId, status: { $in: ['confirmed', 'split_pending'] } },
      {
        $set: {
          [`rsvps.${uid}`]: {
            userId: uid,
            name: req.user.name || '',
            response,
            updatedAt: new Date()
          }
        }
      },
      { projection: { rsvps: 1, _id: 0 }, returnDocument: 'after', includeResultMetadata: false }
    );

    if (!updated) {
      return res.status(409).json({ error: 'Booking is no longer active for RSVP.' });
    }

    const counts = computeCounts(updated.rsvps);
    res.json({
      bookingId,
      response: readRsvpValue(updated.rsvps?.[uid]) || response,
      counts,
      total: counts.IN + counts.MAYBE + counts.OUT
    });
  } catch (err) {
    next(err);
  }
});

router.get('/bookings/team/upcoming', authMiddleware, async (req, res, next) => {
  res.set('Cache-Control', 'private, no-store');
  try {
    const user = req.user;
    const userId = user._id;
    const uid = String(userId);
    const today = todayIST();

    const userTeams = await Team.find({
      $or: [{ captainId: userId }, { members: userId }]
    }).select('_id name captainId members').lean();

    const teamCache = new Map(userTeams.map(t => [String(t._id), t]));
    const teamIds = userTeams.map(t => t._id);
    const teamNames = [...new Set(userTeams.map(t => t.name).filter(Boolean))];

    const ownershipClauses = [{ playerId: userId }];
    if (teamIds.length) ownershipClauses.push({ teamId: { $in: teamIds } });
    if (teamNames.length) ownershipClauses.push({ teamId: null, teamName: { $in: teamNames } });
    if (user.role === 'captain' && user.teamName) {
      ownershipClauses.push({ teamId: null, playerId: null, teamName: user.teamName, captainName: user.name });
    }

    const candidates = await Booking.collection.find(
      {
        $or: ownershipClauses,
        date: { $gte: today },
        status: { $in: ['confirmed', 'split_pending'] }
      },
      {
        projection: {
          _id: 0,
          id: 1,
          turfId: 1,
          date: 1,
          hour: 1,
          teamName: 1,
          teamId: 1,
          captainName: 1,
          playerId: 1,
          amount: 1,
          isPeak: 1,
          status: 1,
          teammates: 1,
          rsvps: 1
        }
      }
    ).sort({ date: 1, hour: 1 }).toArray();

    const verified = [];
    for (const b of candidates) {
      if (await verifyTeamMembership(b, user, teamCache)) {
        verified.push(b);
      }
    }

    const turfIds = [...new Set(verified.map(b => b.turfId).filter(Boolean))];
    const turfs = turfIds.length ? await Turf.find({ id: { $in: turfIds } }, 'id name -_id').lean() : [];
    const turfNames = new Map(turfs.map(t => [t.id, t.name]));

    const bookings = verified.map(b => {
      const counts = computeCounts(b.rsvps);
      const myRsvp = readRsvpValue(b.rsvps?.[uid]) || readRsvpValue(b.rsvps?.[user.name]) || null;
      return {
        id: b.id,
        turfId: b.turfId,
        turfName: turfNames.get(b.turfId) || b.turfId,
        date: b.date,
        hour: b.hour,
        teamName: b.teamName,
        captainName: b.captainName,
        amount: b.amount,
        isPeak: b.isPeak,
        status: b.status,
        teammates: b.teammates || [],
        rsvpCounts: counts,
        myRsvp
      };
    });

    res.json({ bookings });
  } catch (err) {
    next(err);
  }
});

module.exports = router;

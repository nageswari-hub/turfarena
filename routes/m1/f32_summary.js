// Mounted at /api/m1 alongside the other M1 routers.
const router = require('express').Router();
const { authMiddleware } = require('../../middleware/auth');
const User = require('../../models/User');
const Booking = require('../../models/Booking');
const Team = require('../../models/Team');
const Turf = require('../../models/Turf');
const WalletTransaction = require('../../models/m1/WalletTransaction');

const normalize = value => String(value || '').trim().toLowerCase();

function loadTournamentModel() {
  try {
    return require('../../models/Tournament');
  } catch (err) {
    if (err instanceof SyntaxError || err.code === 'MODULE_NOT_FOUND') return null;
    throw err;
  }
}

function parseSlotTimestamp(date, hour) {
  if (typeof date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return NaN;
  if (!Number.isInteger(hour) || hour < 0 || hour > 23) return NaN;
  return Date.parse(`${date}T${String(hour).padStart(2, '0')}:00:00+05:30`);
}

async function readWalletSummary(userId) {
  const [userDoc, totals] = await Promise.all([
    User.collection.findOne({ _id: userId }, { projection: { walletBalance: 1, _id: 0 } }),
    WalletTransaction.aggregate([
      { $match: { userId } },
      { $group: { _id: '$type', total: { $sum: '$amount' }, count: { $sum: 1 } } }
    ])
  ]);

  let credit = 0;
  let debit = 0;
  let transactionCount = 0;
  for (const row of totals) {
    if (row._id === 'credit') credit = Number(row.total || 0);
    if (row._id === 'debit') debit = Number(row.total || 0);
    transactionCount += Number(row.count || 0);
  }

  const hasStoredBalance = Number.isFinite(userDoc?.walletBalance);
  const balance = hasStoredBalance
    ? Math.round(userDoc.walletBalance * 100) / 100
    : transactionCount > 0
      ? Math.round((credit - debit) * 100) / 100
      : null;

  return {
    balance,
    currency: 'INR',
    available: balance !== null,
    transactionCount
  };
}

async function findNextTournamentMatch(Tournament, teams, now) {
  if (!Tournament || !teams.length) return null;

  const teamIds = teams.map(t => t._id);
  const teamNames = [...new Set(teams.map(t => t.name).filter(Boolean))];
  const events = await Tournament.find({
    status: 'active',
    'matches.status': { $in: ['scheduled', 'live', 'first_half', 'half_time', 'second_half'] },
    $or: [
      { 'registeredTeams._id': { $in: teamIds } },
      ...(teamNames.length ? [{ 'matches.teamA': { $in: teamNames } }, { 'matches.teamB': { $in: teamNames } }] : [])
    ]
  }).collation({ locale: 'en', strength: 2 }).select(
    'id name sport registeredTeams._id registeredTeams.teamName registeredTeams.status ' +
    'matches.id matches.teamA matches.teamB matches.date matches.hour matches.turfId matches.status'
  ).lean();

  let best = null;
  for (const event of events) {
    const registrations = event.registeredTeams || [];
    for (const team of teams) {
      const entry = registrations.find(r => String(r._id) === String(team._id));
      if (entry && entry.status !== 'approved') continue;
      if (!entry && (
        normalize(event.sport) !== normalize(team.sport) ||
        registrations.some(r => normalize(r.teamName) === normalize(team.name))
      )) continue;

      const myTeamName = normalize(entry?.teamName || team.name);
      for (const match of event.matches || []) {
        if (!['scheduled', 'live', 'first_half', 'half_time', 'second_half'].includes(match.status)) continue;
        const isA = normalize(match.teamA) === myTeamName;
        const isB = normalize(match.teamB) === myTeamName;
        if (!isA && !isB) continue;

        const kickoff = parseSlotTimestamp(match.date, match.hour);
        if (!Number.isFinite(kickoff)) continue;
        if (match.status === 'scheduled' && kickoff < now) continue;

        if (!best || kickoff < best.kickoff) {
          best = {
            source: 'tournament',
            kickoff,
            tournamentId: event.id,
            tournamentName: event.name,
            matchId: match.id,
            teamName: entry?.teamName || team.name,
            opponent: isA ? match.teamB : match.teamA,
            turfId: match.turfId,
            date: match.date,
            hour: match.hour,
            time: `${String(match.hour).padStart(2, '0')}:00`,
            status: match.status
          };
        }
      }
    }
  }
  return best;
}

function calculateBookingRemaining(booking) {
  const totalAmount = Number(booking.amount) || 0;
  const paidAmount = (booking.teammates || [])
    .filter(t => t && t.paid === true)
    .reduce((sum, t) => sum + Number(t.amount || 0), 0);
  return Math.max(0, Math.round((totalAmount - paidAmount) * 100) / 100);
}

router.get('/dashboard', authMiddleware, async (req, res, next) => {
  res.set('Cache-Control', 'private, no-store');
  try {
    const user = req.user;
    if (!user?._id) {
      return res.status(401).json({ error: 'Authentication required' });
    }

    const userId = user._id;
    const now = Date.now();
    const todayIST = new Date(now + 5.5 * 60 * 60 * 1000).toISOString().slice(0, 10);
    const Tournament = loadTournamentModel();

    const [wallet, teams] = await Promise.all([
      readWalletSummary(userId),
      Team.find({ $or: [{ captainId: userId }, { members: userId }] })
        .select('_id name sport captainId')
        .lean()
    ]);

    const teamIds = teams.map(t => t._id);
    const bookingOwnerFilter = [
      { playerId: userId },
      ...(teamIds.length ? [{ teamId: { $in: teamIds } }] : [])
    ];

    const [upcomingBookings, splitPendingBookings, nextTournamentMatch] = await Promise.all([
      Booking.find({
        $or: bookingOwnerFilter,
        date: { $gte: todayIST },
        status: { $in: ['confirmed', 'split_pending'] }
      }).select('id turfId date hour teamName captainName status -_id')
        .sort({ date: 1, hour: 1 })
        .lean(),
      Booking.find({
        $or: bookingOwnerFilter,
        status: 'split_pending'
      }).select('id amount teammates -_id').lean(),
      findNextTournamentMatch(Tournament, teams, now)
    ]);

    let nextBookingMatch = null;
    for (const b of upcomingBookings) {
      const kickoff = parseSlotTimestamp(b.date, b.hour);
      if (!Number.isFinite(kickoff) || kickoff + 3600000 <= now) continue;
      nextBookingMatch = {
        source: 'booking',
        kickoff,
        bookingId: b.id,
        teamName: b.teamName,
        captainName: b.captainName,
        turfId: b.turfId,
        date: b.date,
        hour: b.hour,
        time: `${String(b.hour).padStart(2, '0')}:00`,
        status: b.status
      };
      break;
    }

    let nextMatch = null;
    if (nextTournamentMatch && nextBookingMatch) {
      nextMatch = nextTournamentMatch.kickoff <= nextBookingMatch.kickoff
        ? nextTournamentMatch
        : nextBookingMatch;
    } else {
      nextMatch = nextTournamentMatch || nextBookingMatch || null;
    }

    if (nextMatch) {
      const turf = await Turf.findOne({ id: nextMatch.turfId }).select('name -_id').lean();
      nextMatch.turfName = turf?.name || nextMatch.turfId;
      delete nextMatch.kickoff;
    }

    let pendingCount = 0;
    let pendingAmount = 0;
    for (const b of splitPendingBookings) {
      const remaining = calculateBookingRemaining(b);
      if (remaining > 0) {
        pendingCount += 1;
        pendingAmount += remaining;
      }
    }
    pendingAmount = Math.round(pendingAmount * 100) / 100;

    res.json({
      player: {
        name: user.name || '',
        role: user.role || 'player',
        teamName: user.teamName || teams[0]?.name || ''
      },
      wallet,
      nextMatch,
      pendingSplits: {
        count: pendingCount,
        amount: pendingAmount,
        currency: 'INR'
      },
      dependencies: {
        tournamentAvailable: Boolean(Tournament)
      }
    });
  } catch (err) {
    next(err);
  }
});

module.exports = router;

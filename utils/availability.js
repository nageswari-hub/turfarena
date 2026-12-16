const Booking = require('../models/Booking');
const SlotOverride = require('../models/SlotOverride');
const Tournament = require('../models/Tournament');
const validTurfId = id => typeof id === 'string' && /^[a-zA-Z0-9][a-zA-Z0-9_-]{0,63}$/.test(id);
const validDate = date => typeof date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(date) &&
  Number.isFinite(Date.parse(date)) && new Date(date).toISOString().slice(0, 10) === date;

async function blockedHours(turfId, date) {
  const day = { turfId, date };
  const [bookings, overrides, tournaments] = await Promise.all([
    Booking.find({ ...day, status: { $in: ['confirmed', 'split_pending'] } }, 'hour status').lean(),
    SlotOverride.find(day, 'hour status note').lean(),
    Tournament.find({ matches: { $elemMatch: day } },
      'matches.turfId matches.date matches.hour matches.teamA matches.teamB').lean()
  ]);

  // Match the dashboard's precedence: closures override matches and bookings.
  const blocked = new Map();
  for (const booking of bookings) {
    blocked.set(booking.hour, { status: 'Booked', split: booking.status === 'split_pending' });
  }
  for (const { matches } of tournaments) {
    for (const match of matches) {
      if (match.turfId === turfId && match.date === date) {
        blocked.set(match.hour, { status: 'Tournament', match: { teamA: match.teamA, teamB: match.teamB } });
      }
    }
  }
  for (const override of overrides) {
    blocked.set(override.hour, {
      status: 'Maintenance', rain: override.status === 'rain_affected', note: override.note
    });
  }
  return blocked;
}

module.exports = { validTurfId, validDate, blockedHours };

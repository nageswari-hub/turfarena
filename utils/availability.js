const SlotHold = require('../models/SlotHold');
const Booking = require('../models/Booking');
const SlotOverride = require('../models/SlotOverride');
const Tournament = require('../models/Tournament');
const validTurfId = id => typeof id === 'string' && /^[a-zA-Z0-9][a-zA-Z0-9_-]{0,63}$/.test(id);
const validDate = date => typeof date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(date) &&
  Number.isFinite(Date.parse(date)) && new Date(date).toISOString().slice(0, 10) === date;

function selectedSlots(req, res, next) {
  const { slots } = req.body || {};
  const reject = (status, error) => res.status(status).json({ valid: false, error });
  if (!Array.isArray(slots) || !slots.length || slots.length > 4) {
    return reject(400, 'Select 1 to 4 consecutive hours.');
  }
  const { turfId, date } = slots[0] || {};
  if (!validTurfId(turfId) || !validDate(date)) return reject(400, 'Invalid turf or date.');
  if (slots.some(s => s?.turfId !== turfId || s.date !== date ||
      !Number.isInteger(s.hour) || s.hour < 6 || s.hour > 23)) {
    return reject(400, 'Choose hourly slots from 06:00 to midnight on one turf and date.');
  }
  const hours = slots.map(s => s.hour).sort((a, b) => a - b);
  if (new Set(hours).size !== hours.length) return reject(400, 'Duplicate slots are not allowed.');
  if (hours.some((hour, i) => hour !== hours[0] + i)) {
    return reject(400, 'Select consecutive hours without gaps.');
  }
  req.selection = { turfId, date, hours };
  next();
}

async function blockedHours(turfId, date, includeHolds = true) {
  const day = { turfId, date };
  const [bookings, overrides, tournaments, holds] = await Promise.all([
    Booking.find({ ...day, status: { $in: ['confirmed', 'split_pending'] } }, 'hour status').lean(),
    SlotOverride.find(day, 'hour status note').lean(),
    Tournament.find({ matches: { $elemMatch: day } },
      'matches.turfId matches.date matches.hour matches.teamA matches.teamB').lean(),
    includeHolds ? SlotHold.find({ ...day, expiresAt: { $gt: new Date() } }, 'hour expiresAt').lean() : []
  ]);

  // Match the dashboard's precedence: closures override matches and bookings.
  const blocked = new Map();
  for (const hold of holds) {
    blocked.set(hold.hour, { status: 'In Checkout', expiresAt: hold.expiresAt });
  }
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

module.exports = { selectedSlots, validTurfId, validDate, blockedHours };

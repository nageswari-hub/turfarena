const express = require('express');
const { validTurfId, validDate, blockedHours } = require('../utils/availability');
const Turf = require('../models/Turf');
const Booking = require('../models/Booking');
const { quoteSlots } = require('../utils/slotPricing');
const PlatformConfig = require('../models/PlatformConfig');
const { getHydratedState, todayISO } = require('../utils/seed');

const router = express.Router();

function calculateRefund(booking, rules) {
  const slotDateTime = new Date(`${booking.date}T${String(booking.hour).padStart(2, '0')}:00:00`);
  const hoursLeft = (slotDateTime.getTime() - Date.now()) / (1000 * 60 * 60);
  const paidAmount = booking.teammates
    .filter((t) => t.paid)
    .reduce((acc, t) => acc + Number(t.amount), 0);

  if (hoursLeft >= Number(rules.fullRefundHours)) {
    return {
      hoursLeft: Math.max(0, Math.round(hoursLeft)),
      percent: 100,
      refundAmount: paidAmount,
      ruleApplied: `>= ${rules.fullRefundHours}h before kickoff (100% refund)`
    };
  }
  if (hoursLeft >= Number(rules.partialRefundHours)) {
    const pct = Number(rules.partialRefundPercent);
    return {
      hoursLeft: Math.max(0, Math.round(hoursLeft)),
      percent: pct,
      refundAmount: Math.round((paidAmount * pct) / 100),
      ruleApplied: `${rules.partialRefundHours}h–${rules.fullRefundHours}h window (${pct}% refund)`
    };
  }
  return {
    hoursLeft: Math.max(0, Math.round(hoursLeft)),
    percent: 0,
    refundAmount: 0,
    ruleApplied: `< ${rules.partialRefundHours}h cutoff (No refund)`
  };
}

async function validateCart(req, res, next) {
  try {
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
    const turf = await Turf.findOne({ id: turfId, archived: { $ne: true } }).lean();
    if (!turf) return reject(404, 'Venue not found.');
    const [blocked, existing] = await Promise.all([
      blockedHours(turfId, date),
      Booking.find({
        date, status: { $in: ['confirmed', 'split_pending'] },
        // Older bookings only recorded the captain's name.
        $or: [{ playerId: req.user._id }, { playerId: null, captainName: req.user.name }]
      }, 'hour dailyPosition').lean()
    ]);
    for (const hour of hours) {
      if (blocked.has(hour)) return reject(409, hour + ':00 is unavailable (' + blocked.get(hour).status + ').');
      if (existing.some(b => b.hour === hour)) return reject(409, 'You already have a booking at ' + hour + ':00.');
    }
    if (existing.length + hours.length > 4) {
      return reject(409, 'Daily limit is 4 hours. You already have ' + existing.length + ' booked.');
    }
    const positions = [1, 2, 3, 4].filter(n => !existing.some(b => b.dailyPosition === n));
    req.cart = { date, positions, quote: quoteSlots(turf, hours) };
    next();
  } catch (err) {
    next(err);
  }
}

router.post('/validate', validateCart, (req, res) => {
  const { quote } = req.cart;
  res.json({ valid: true, totalPrice: quote.totalPayable, ...quote });
});

router.post('/', validateCart, async (req, res, next) => {
  try {
    const { teamName, paymentMode, splitShares } = req.body;
    const { date, positions, quote } = req.cart;
    const user = req.user;
    const defaultTeam = user.teamName || user.name;
    const groupCode = require('crypto').randomUUID();
    const slots = quote.items;
    const documents = slots.map((slot, idx) => {
      const { totalPayable: price, isPeak: peak } = slot;
      const shares = paymentMode === 'split' ? Math.max(2, Number(splitShares || 4)) : 1;
      const perShare = Math.round(price / shares);
      const cap = user.name;

      const teammates = [];
      for (let i = 0; i < shares; i++) {
        teammates.push({
          name: i === 0 ? `${cap} (C)` : `Teammate #${i + 1}`,
          paid: i === 0,
          amount: i === shares - 1 ? price - perShare * (shares - 1) : perShare
        });
      }

      return {
        playerId: user._id,
        dailyPosition: positions[idx],
        id: `BK-${groupCode}${slots.length > 1 ? `-${idx + 1}` : ''}`,
        turfId: quote.turfId,
        date,
        hour: Number(slot.hour),
        teamName: teamName || defaultTeam,
        captainName: cap,
        amount: price,
        isPeak: peak,
        paymentMode: paymentMode === 'split' ? 'split' : 'full',
        status: paymentMode === 'split' ? 'split_pending' : 'confirmed',
        splitTotalShares: shares,
        splitPaidShares: 1,
        splitLink: paymentMode === 'split' ? `https://turfarena.app/pay/TA-${groupCode}` : '',
        teammates
      };
    });
    const created = await Booking.db.transaction(session => Booking.insertMany(documents, { session }));
    const state = await getHydratedState();
    res.status(201).json({ created, state });
  } catch (err) {
    if (err.code === 11000) return res.status(409).json({ error: 'Booking availability changed. Please refresh your selection.' });
    next(err);
  }
});

router.post('/:id/split-pay', async (req, res, next) => {
  try {
    const booking = await Booking.findOne({ id: req.params.id });
    if (!booking) return res.status(404).json({ error: 'Booking not found' });
    if (booking.status === 'cancelled' || booking.status === 'rain_refunded') {
      return res.status(400).json({ error: 'Booking is closed' });
    }

    let targetIndex = req.body.teammateIndex;
    if (targetIndex === undefined || targetIndex === null) {
      targetIndex = booking.teammates.findIndex((t) => !t.paid);
    }

    if (targetIndex >= 0 && booking.teammates[targetIndex] && !booking.teammates[targetIndex].paid) {
      booking.teammates[targetIndex].paid = true;
      booking.splitPaidShares = booking.teammates.filter((t) => t.paid).length;
      if (booking.splitPaidShares >= booking.splitTotalShares) {
        booking.status = 'confirmed';
      }
      await booking.save();
    }

    const state = await getHydratedState();
    res.json({ booking: booking.toObject(), state });
  } catch (err) {
    next(err);
  }
});

router.post('/:id/cancel', async (req, res, next) => {
  try {
    const booking = await Booking.findOne({ id: req.params.id });
    if (!booking) return res.status(404).json({ error: 'Booking not found' });
    if (booking.status === 'cancelled' || booking.status === 'rain_refunded') {
      return res.status(400).json({ error: 'Booking is already closed' });
    }

    // Only captain can cancel their own booking
    if (booking.captainName !== req.user.name) {
      return res.status(403).json({ error: 'Only the captain can cancel this booking' });
    }

    const config = await PlatformConfig.findOne({ key: 'default' });
    const calc = calculateRefund(booking, config.rules);

    booking.status = 'cancelled';
    booking.refundAmount = calc.refundAmount;
    booking.refundNote = calc.ruleApplied;
    await booking.save();

    if (calc.refundAmount > 0 && booking.captainName === req.user.name) {
      // Note: wallet balance is now stored per-user, not in config
      // This would need a User model update to track wallet
    }

    const state = await getHydratedState();
    res.json({ booking: booking.toObject(), calc, state });
  } catch (err) {
    next(err);
  }
});

module.exports = router;

const crypto = require('crypto');
const express = require('express');
const Turf = require('../models/Turf');
const Booking = require('../models/Booking');
const PlatformConfig = require('../models/PlatformConfig');
const { getHydratedState, todayISO } = require('../utils/seed');

const router = express.Router();

async function generateUniqueSplitToken(maxAttempts = 5) {
  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    const token = crypto.randomBytes(32).toString('hex');
    const existing = await Booking.exists({ splitToken: token });
    if (!existing) return token;
  }
  throw new Error('Failed to generate a unique split payment token');
}

function isPeakHour(turf, hour) {
  return hour >= Number(turf.peakStart) && hour <= Number(turf.peakEnd);
}

function getSlotPrice(turf, hour) {
  return isPeakHour(turf, hour) ? Number(turf.peakRate) : Number(turf.offPeakRate);
}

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

router.post('/', async (req, res, next) => {
  try {
    const { slots, teamName, captainName, paymentMode, splitShares } = req.body;
    if (!Array.isArray(slots) || slots.length === 0) {
      return res.status(400).json({ error: 'At least one slot is required' });
    }

    // Use authenticated user's info
    const user = req.user;
    const defaultTeam = user.teamName || user.name;
    const defaultCaptain = user.name;
    const groupCode = Math.floor(1000 + Math.random() * 9000);
    const created = [];

    for (let idx = 0; idx < slots.length; idx++) {
      const slot = slots[idx];
      const turf = await Turf.findOne({ id: slot.turfId }).lean();
      if (!turf) {
        return res.status(404).json({ error: `Turf ${slot.turfId} not found` });
      }

      const conflict = await Booking.findOne({
        turfId: slot.turfId,
        date: slot.date,
        hour: Number(slot.hour),
        status: { $nin: ['cancelled', 'rain_refunded'] }
      }).lean();
      if (conflict) {
        return res.status(409).json({ error: `Slot ${slot.date} ${slot.hour}:00 is already booked` });
      }

      const price = getSlotPrice(turf, Number(slot.hour));
      const peak = isPeakHour(turf, Number(slot.hour));
      const shares = paymentMode === 'split' ? Math.max(2, Number(splitShares || 4)) : 1;
      const perShare = Math.round(price / shares);
      const cap = captainName || defaultCaptain;

      const teammates = [];
      for (let i = 0; i < shares; i++) {
        teammates.push({
          name: i === 0 ? `${cap} (C)` : `Teammate #${i + 1}`,
          paid: i === 0,
          amount: i === shares - 1 ? price - perShare * (shares - 1) : perShare
        });
      }

      const isSplit = paymentMode === 'split';
      let doc;
      for (let attempt = 0; attempt < 5; attempt++) {
        const splitToken = isSplit ? await generateUniqueSplitToken() : undefined;
        try {
          doc = await Booking.create({
            id: `BK-${groupCode}${slots.length > 1 ? `-${idx + 1}` : ''}`,
            turfId: slot.turfId,
            date: slot.date,
            hour: Number(slot.hour),
            teamName: teamName || defaultTeam,
            captainName: cap,
            amount: price,
            isPeak: peak,
            paymentMode: isSplit ? 'split' : 'full',
            status: isSplit ? 'split_pending' : 'confirmed',
            splitTotalShares: shares,
            splitPaidShares: 1,
            ...(isSplit ? { splitToken } : {}),
            splitLink: isSplit ? `https://turfarena.app/pay/TA-${groupCode}` : '',
            teammates
          });
          break;
        } catch (createErr) {
          const isTokenCollision =
            createErr &&
            createErr.code === 11000 &&
            createErr.keyPattern &&
            createErr.keyPattern.splitToken;
          if (isTokenCollision && attempt < 4) continue;
          throw createErr;
        }
      }
      created.push(doc.toObject());
    }

    const state = await getHydratedState();
    res.status(201).json({ created, state });
  } catch (err) {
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

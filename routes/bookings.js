const express = require('express');
const Turf = require('../models/Turf');
const Booking = require('../models/Booking');
const { quoteSlots } = require('../utils/slotPricing');
const PlatformConfig = require('../models/PlatformConfig');
const { getHydratedState, todayISO } = require('../utils/seed');
const { simulatePayment } = require('../utils/paymentSimulator');

const router = express.Router();

const SPLIT_EXPIRY_MINUTES = Math.max(1, Number(process.env.SPLIT_EXPIRY_MINUTES) || 60);

async function expireOverdueSplitBookings(now = new Date()) {
  const result = await Booking.updateMany(
    {
      paymentMode: 'split',
      status: 'split_pending',
      splitExpiresAt: { $lte: now }
    },
    {
      $set: {
        status: 'cancelled',
        refundNote: 'Split payment expired (auto-released)'
      }
    }
  );
  return result.modifiedCount || 0;
}

router.post('/expire-splits', async (req, res, next) => {
  try {
    const expiredCount = await expireOverdueSplitBookings();
    const state = await getHydratedState();
    res.json({ expiredCount, state });
  } catch (err) {
    next(err);
  }
});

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
    const { slots, teamName, captainName, paymentMode, splitShares, customSplits } = req.body;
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

      const { totalPayable: price, isPeak: peak } = quoteSlots(turf, [Number(slot.hour)]).items[0];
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

      const doc = await Booking.create({
        id: `BK-${groupCode}${slots.length > 1 ? `-${idx + 1}` : ''}`,
        turfId: slot.turfId,
        date: slot.date,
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
      });
      created.push(doc.toObject());
    }

    const state = await getHydratedState();
    res.status(201).json({ created, state });
  } catch (err) {
    next(err);
  }
});

router.patch('/:id/split-allocations', async (req, res, next) => {
  try {
    const booking = await Booking.findOne({ id: req.params.id });
    if (!booking) return res.status(404).json({ error: 'Booking not found' });
    if (booking.paymentMode !== 'split' || booking.status !== 'split_pending') {
      return res.status(400).json({ error: 'Allocations can only be updated for pending split bookings' });
    }
    if (booking.captainName !== req.user.name) {
      return res.status(403).json({ error: 'Only the captain can assign custom split allocations' });
    }

    const check = validateCustomSplits(req.body.customSplits, booking.amount);
    if (check.error) {
      return res.status(400).json({ error: check.error });
    }

    const teammates = check.allocations.map((a, i) => ({
      name: a.name,
      paid: i === 0,
      amount: a.amount
    }));

    const updated = await Booking.findOneAndUpdate(
      { id: booking.id, status: 'split_pending', __v: booking.__v },
      {
        $set: {
          teammates,
          splitTotalShares: teammates.length,
          splitPaidShares: 1
        },
        $inc: { __v: 1 }
      },
      { new: true }
    );
    if (!updated) {
      return res.status(409).json({ error: 'Booking was updated concurrently; please retry' });
    }

    const state = await getHydratedState();
    res.json({ booking: updated.toObject(), state });
  } catch (err) {
    next(err);
  }
});

router.post('/:id/split-pay', async (req, res, next) => {
  try {
    const bookingId = String(req.params.id || '').trim();
    if (!bookingId) {
      return res.status(400).json({ error: 'Booking ID is required' });
    }

    const booking = await Booking.findOne({ id: bookingId });
    if (!booking) return res.status(404).json({ error: 'Booking not found' });
    if (booking.paymentMode !== 'split') {
      return res.status(400).json({ error: 'Booking is not a split-payment booking' });
    }
    if (booking.status === 'cancelled' || booking.status === 'rain_refunded') {
      return res.status(400).json({ error: 'Booking is closed' });
    }

    const totalAmount = Number(booking.amount) || 0;
    const currentPaidAmount = booking.teammates
      .filter((t) => t.paid)
      .reduce((acc, t) => acc + Number(t.amount || 0), 0);
    const remainingAmount = Math.max(0, totalAmount - currentPaidAmount);

    if (remainingAmount <= 0 || booking.status === 'confirmed') {
      return res.status(400).json({ error: 'Booking is already fully paid' });
    }

    const hasCustomAmount = req.body.amount !== undefined && req.body.amount !== null && req.body.amount !== '';
    const coverRemaining = req.body.coverRemaining === true;
    let contribution = 0;
    const updatedTeammates = booking.teammates.map((t) => t.toObject());

    if (coverRemaining) {
      if (booking.captainName !== req.user.name) {
        return res.status(403).json({ error: 'Only the captain can cover the remaining balance' });
      }
      contribution = remainingAmount;
      updatedTeammates.push({
        name: `${booking.captainName} (C - Remaining)`,
        paid: true,
        amount: contribution
      });
    } else if (hasCustomAmount) {
      contribution = Number(req.body.amount);
      if (!Number.isFinite(contribution) || contribution <= 0) {
        return res.status(400).json({ error: 'Contribution amount must be greater than 0' });
      }
      if (contribution > remainingAmount) {
        return res.status(400).json({
          error: `Contribution exceeds remaining balance (${remainingAmount})`
        });
      }
      const nextUnpaidIdx = updatedTeammates.findIndex((t) => !t.paid);
      const contributorName =
        typeof req.body.contributorName === 'string' && req.body.contributorName.trim()
          ? req.body.contributorName.trim()
          : null;
      if (nextUnpaidIdx >= 0) {
        updatedTeammates[nextUnpaidIdx].paid = true;
        updatedTeammates[nextUnpaidIdx].amount = contribution;
        if (contributorName) updatedTeammates[nextUnpaidIdx].name = contributorName;
      } else {
        updatedTeammates.push({
          name: contributorName || `Teammate #${updatedTeammates.length + 1}`,
          paid: true,
          amount: contribution
        });
      }
    } else {
      let targetIndex = req.body.teammateIndex;
      if (targetIndex === undefined || targetIndex === null) {
        targetIndex = updatedTeammates.findIndex((t) => !t.paid);
      }
      if (targetIndex < 0 || !updatedTeammates[targetIndex]) {
        return res.status(400).json({ error: 'No unpaid teammate share found' });
      }
      if (updatedTeammates[targetIndex].paid) {
        return res.status(400).json({ error: 'Selected teammate share is already paid' });
      }
      contribution = Number(updatedTeammates[targetIndex].amount || 0);
      if (contribution <= 0 || contribution > remainingAmount) {
        return res.status(400).json({ error: 'Invalid share amount or exceeds remaining balance' });
      }
      updatedTeammates[targetIndex].paid = true;
    }

    if (
      req.body.transactionRef &&
      Array.isArray(booking.paymentTransactions) &&
      booking.paymentTransactions.some((tx) => tx.transactionRef === String(req.body.transactionRef))
    ) {
      return res.status(409).json({ error: 'Duplicate transaction reference' });
    }

    const simResult = simulatePayment({
      amount: contribution,
      outcome: req.body.simulatedOutcome || 'success'
    });

    const txRecord = {
      transactionRef: simResult.transactionRef,
      status: simResult.status,
      amount: simResult.amount,
      payerName: req.user ? req.user.name : ''
    };

    if (simResult.status !== 'success') {
      const recorded = await Booking.findOneAndUpdate(
        { id: bookingId, status: 'split_pending', __v: booking.__v },
        {
          $push: { paymentTransactions: txRecord },
          $inc: { __v: 1 }
        },
        { new: true }
      );
      if (!recorded) {
        return res.status(409).json({ error: 'Booking was updated concurrently; please retry' });
      }
      return res.status(simResult.status === 'pending' ? 202 : 402).json({
        simulated: true,
        transaction: simResult,
        booking: recorded.toObject()
      });
    }

    const newPaidAmount = currentPaidAmount + contribution;
    const newPaidShares = updatedTeammates.filter((t) => t.paid).length;
    const isFullyPaid = newPaidAmount >= totalAmount;
    const newStatus = isFullyPaid ? 'confirmed' : 'split_pending';

    const updated = await Booking.findOneAndUpdate(
      {
        id: bookingId,
        status: 'split_pending',
        __v: booking.__v
      },
      {
        $set: {
          teammates: updatedTeammates,
          splitPaidShares: newPaidShares,
          status: newStatus
        },
        $push: { paymentTransactions: txRecord },
        $inc: { __v: 1 }
      },
      { new: true }
    );

    if (!updated) {
      return res.status(409).json({ error: 'Booking was updated concurrently; please retry' });
    }

    const state = await getHydratedState();
    res.json({
      booking: updated.toObject(),
      paidAmount: newPaidAmount,
      remainingAmount: Math.max(0, totalAmount - newPaidAmount),
      state
    });
  } catch (err) {
    next(err);
  }
});

router.get('/:id/transactions/:transactionRef', async (req, res, next) => {
  try {
    const booking = await Booking.findOne({ id: req.params.id }).lean();
    if (!booking) return res.status(404).json({ error: 'Booking not found' });

    const tx = Array.isArray(booking.paymentTransactions)
      ? booking.paymentTransactions.find((t) => t.transactionRef === req.params.transactionRef)
      : null;
    if (!tx) return res.status(404).json({ error: 'Transaction not found' });

    res.json({
      bookingId: booking.id,
      bookingStatus: booking.status,
      transaction: tx
    });
  } catch (err) {
    next(err);
  }
});

router.post('/:id/transactions/:transactionRef/retry', async (req, res, next) => {
  try {
    const booking = await Booking.findOne({ id: req.params.id });
    if (!booking) return res.status(404).json({ error: 'Booking not found' });
    if (booking.status === 'cancelled' || booking.status === 'rain_refunded') {
      return res.status(400).json({ error: 'Booking is closed' });
    }
    if (booking.status === 'confirmed') {
      return res.status(400).json({ error: 'Booking is already fully paid' });
    }

    const originalTx = Array.isArray(booking.paymentTransactions)
      ? booking.paymentTransactions.find((t) => t.transactionRef === req.params.transactionRef)
      : null;
    if (!originalTx) return res.status(404).json({ error: 'Transaction not found' });

    if (originalTx.status === 'success') {
      return res.status(400).json({ error: 'Cannot retry a successful transaction' });
    }
    if (originalTx.status === 'pending') {
      return res.status(409).json({
        error: 'Transaction is still pending; check status instead of retrying'
      });
    }

    const totalAmount = Number(booking.amount) || 0;
    const currentPaidAmount = booking.teammates
      .filter((t) => t.paid)
      .reduce((acc, t) => acc + Number(t.amount || 0), 0);
    const remainingAmount = Math.max(0, totalAmount - currentPaidAmount);

    if (remainingAmount <= 0) {
      return res.status(400).json({ error: 'Booking is already fully paid' });
    }
    const retryAmount = Number(originalTx.amount);
    if (!Number.isFinite(retryAmount) || retryAmount <= 0 || retryAmount > remainingAmount) {
      return res.status(400).json({
        error: `Retry amount exceeds remaining balance (${remainingAmount})`
      });
    }

    const simResult = simulatePayment({
      amount: retryAmount,
      outcome: req.body.simulatedOutcome || 'success'
    });

    const retryTxRecord = {
      transactionRef: simResult.transactionRef,
      status: simResult.status,
      amount: simResult.amount,
      payerName: req.user ? req.user.name : originalTx.payerName || ''
    };

    if (simResult.status !== 'success') {
      const recorded = await Booking.findOneAndUpdate(
        { id: booking.id, status: 'split_pending', __v: booking.__v },
        {
          $push: { paymentTransactions: retryTxRecord },
          $inc: { __v: 1 }
        },
        { new: true }
      );
      if (!recorded) {
        return res.status(409).json({ error: 'Booking was updated concurrently; please retry' });
      }
      return res.status(simResult.status === 'pending' ? 202 : 402).json({
        simulated: true,
        transaction: simResult,
        booking: recorded.toObject()
      });
    }

    const updatedTeammates = booking.teammates.map((t) => t.toObject());
    const nextUnpaidIdx = updatedTeammates.findIndex((t) => !t.paid);
    if (nextUnpaidIdx >= 0) {
      updatedTeammates[nextUnpaidIdx].paid = true;
      updatedTeammates[nextUnpaidIdx].amount = retryAmount;
    } else {
      updatedTeammates.push({
        name: (req.user && req.user.name) || `Teammate #${updatedTeammates.length + 1}`,
        paid: true,
        amount: retryAmount
      });
    }

    const newPaidAmount = currentPaidAmount + retryAmount;
    const newPaidShares = updatedTeammates.filter((t) => t.paid).length;
    const newStatus = newPaidAmount >= totalAmount ? 'confirmed' : 'split_pending';

    const updated = await Booking.findOneAndUpdate(
      { id: booking.id, status: 'split_pending', __v: booking.__v },
      {
        $set: {
          teammates: updatedTeammates,
          splitPaidShares: newPaidShares,
          status: newStatus
        },
        $push: { paymentTransactions: retryTxRecord },
        $inc: { __v: 1 }
      },
      { new: true }
    );
    if (!updated) {
      return res.status(409).json({ error: 'Booking was updated concurrently; please retry' });
    }

    const state = await getHydratedState();
    res.json({
      simulated: true,
      transaction: simResult,
      booking: updated.toObject(),
      paidAmount: newPaidAmount,
      remainingAmount: Math.max(0, totalAmount - newPaidAmount),
      state
    });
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

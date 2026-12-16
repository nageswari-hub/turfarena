**Modifications needed** (do not blindly click *Accept Both*):
- **Conflict 1:** Keep **Current** (`const crypto = require('crypto');` — `main` had a stray ```` ```js ```` line at the top).
- **Conflict 2:** **Accept Both** (keeps `generateUniqueSplitToken` + `SPLIT_EXPIRY_MINUTES` / `REMINDER_COOLDOWN_MINUTES`).
- **Conflict 3:** Merge **Incoming** (`main`'s `Booking.db.transaction`, `SlotHold`, `Team`, `verifiedPayment`, and `split-allocations`) with **Current** (`splitToken` + `splitLink: \`/pay/${splitToken}\`` per split booking).

Here is the complete resolved `routes/bookings.js`:

```js
const crypto = require('crypto');
const express = require('express');
const Turf = require('../models/Turf');
const Booking = require('../models/Booking');
const Team = require('../models/Team');
const SlotHold = require('../models/SlotHold');
const { quoteSlots } = require('../utils/slotPricing');
const PlatformConfig = require('../models/PlatformConfig');
const { getHydratedState, todayISO } = require('../utils/seed');
const { validTurfId, validDate, selectedSlots, blockedHours } = require('../utils/availability');

const router = express.Router();

const SPLIT_EXPIRY_MINUTES = Math.max(1, Number(process.env.SPLIT_EXPIRY_MINUTES) || 60);
const REMINDER_COOLDOWN_MINUTES = Math.max(1, Number(process.env.REMINDER_COOLDOWN_MINUTES) || 30);

async function generateUniqueSplitToken(maxAttempts = 5) {
  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    const token = crypto.randomBytes(16).toString('hex');
    const existing = await Booking.exists({ splitToken: token });
    if (!existing) return token;
  }
  throw new Error('Failed to generate a unique split payment token');
}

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

router.post('/', selectedSlots, async (req, res, next) => {
  try {
    const { holdId, teamName, paymentMode = 'full', splitShares = 4 } = req.body;
    const { turfId, date, hours } = req.selection;
    const { teamId } = req.body;
    if (teamId !== undefined && (typeof teamId !== 'string' || !/^[a-f\d]{24}$/i.test(teamId))) {
      return res.status(400).json({ error: 'Invalid team ID.' });
    }
    if (teamId && req.user.role !== 'captain') return res.status(403).json({ error: 'Captain access required.' });
    if (!['full', 'split'].includes(paymentMode)) return res.status(400).json({ error: 'Invalid payment mode.' });
    if (paymentMode === 'split' && (!Number.isInteger(splitShares) || splitShares < 2 || splitShares > 10)) {
      return res.status(400).json({ error: 'Choose 2 to 10 shares.' });
    }
    if (!holdId || typeof holdId !== 'string') return res.status(409).json({ error: 'Open checkout to reserve these slots.' });
    const turf = await Turf.findOne({ id: turfId, archived: { $ne: true } }).lean();
    if (!turf) return res.status(404).json({ error: 'Venue not found.' });
    const blocked = await blockedHours(turfId, date, false);
    if (hours.some(hour => blocked.has(hour))) {
      return res.status(409).json({ error: 'A selected slot is no longer available.' });
    }
    const existing = await Booking.find({
      date, status: { $in: ['confirmed', 'split_pending'] },
      $or: [{ playerId: req.user._id }, { playerId: null, captainName: req.user.name }]
    }, 'hour dailyPosition').lean();
    if (existing.length + hours.length > 4) {
      return res.status(409).json({ error: 'Daily limit is 4 hours. You already have ' + existing.length + ' booked.' });
    }
    const positions = [1, 2, 3, 4].filter(n => !existing.some(b => b.dailyPosition === n));

    const user = req.user;
    const owner = { userId: user._id, holdId };
    const selection = { ...owner, turfId, date, hour: { $in: hours } };
    const held = await SlotHold.find(owner, 'turfId date hour expiresAt').lean();
    if (held.length !== hours.length || held.some(h => h.turfId !== turfId || h.date !== date ||
        !hours.includes(h.hour) || h.expiresAt <= new Date())) {
      return res.status(409).json({ error: 'Hold expired or unavailable. Reopen checkout.' });
    }
    const quote = quoteSlots(turf, hours);
    if (paymentMode === 'full') {
      // Only trusted server middleware may provide a verified receipt. No client fallback.
      const receipt = req.verifiedPayment;
      if (!receipt) {
        return res.status(503).json({ error: 'Full payment verification is unavailable. No booking was created.' });
      }
      if (receipt.status !== 'paid' || receipt.holdId !== holdId ||
          String(receipt.userId) !== String(user._id) || receipt.currency !== quote.currency ||
          receipt.amountPaise !== Math.round(quote.totalPayable * 100) ||
          typeof receipt.transactionRef !== 'string' || !receipt.transactionRef.trim()) {
        return res.status(402).json({ error: 'Full payment could not be verified for this checkout.' });
      }
    }
    const defaultTeam = user.teamName || user.name;
    const groupCode = holdId;
    const bookingRef = 'BK-' + groupCode;
    const isSplit = paymentMode === 'split';
    const splitTokens = isSplit
      ? await Promise.all(quote.items.map(() => generateUniqueSplitToken()))
      : [];

    const documents = quote.items.map((slot, idx) => {
      const { totalPayable: price, isPeak: peak } = slot;
      const shares = isSplit ? splitShares : 1;
      const perShare = Math.round(price / shares);
      const cap = user.name;
      const splitToken = isSplit ? splitTokens[idx] : undefined;

      const teammates = [];
      for (let i = 0; i < shares; i++) {
        teammates.push({
          name: i === 0 ? `${cap} (C)` : `Teammate #${i + 1}`,
          paid: i === 0,
          amount: i === shares - 1 ? price - perShare * (shares - 1) : perShare
        });
      }

      return {
        id: bookingRef + (hours.length > 1 ? '-' + (idx + 1) : ''),
        bookingRef,
        playerId: user._id,
        dailyPosition: positions[idx],
        ...(!isSplit && idx === 0 && { paymentRef: req.verifiedPayment.transactionRef }),
        turfId,
        date,
        hour: Number(slot.hour),
        teamName: teamName || defaultTeam,
        captainName: cap,
        amount: price,
        isPeak: peak,
        paymentMode: isSplit ? 'split' : 'full',
        status: isSplit ? 'split_pending' : 'confirmed',
        splitTotalShares: shares,
        splitPaidShares: 1,
        ...(isSplit ? { splitToken, splitLink: `/pay/${splitToken}` } : { splitLink: '' }),
        teammates
      };
    });

    let created;
    await Booking.init();
    await Booking.db.transaction(async session => {
      if (teamId) {
        // Serialize booking and deletion on the same team document.
        const team = await Team.findOneAndUpdate(
          { _id: teamId, captainId: user._id }, { $inc: { __v: 1 } }, { session, new: true }
        );
        if (!team) throw new Error('TEAM_UNAVAILABLE');
        for (const doc of documents) {
          doc.teamId = team._id;
          doc.teamName = team.name;
        }
      }
      const consumed = await SlotHold.deleteMany({
        ...selection, expiresAt: { $gt: new Date() }
      }, { session });
      if (consumed.deletedCount !== hours.length) {
        throw new Error('HOLD_EXPIRED');
      }
      created = await Booking.insertMany(documents, { session });
    });

    const state = await getHydratedState();
    res.status(201).json({ bookingRef, totalPayable: quote.totalPayable, created, state });
  } catch (err) {
    if (err.message === 'TEAM_UNAVAILABLE') return res.status(404).json({ error: 'Team not found.' });
    if (err.code === 11000) return res.status(409).json({ error: 'Slot or payment already used. Check My Bookings.' });
    if (err.message === 'HOLD_EXPIRED') {
      return res.status(409).json({ error: 'Hold expired or unavailable. Reopen checkout.' });
    }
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
    if (err.code === 11000) return res.status(409).json({ error: 'Booking availability changed. Please refresh your selection.' });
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

    // Keep the optional split simulator isolated from full-payment checkout.
    if (!require('fs').existsSync(require('path').join(__dirname, '../utils/paymentSimulator.js'))) {
      return res.status(503).json({ error: 'Split payment service unavailable.' });
    }
    const { simulatePayment } = require('../utils/paymentSimulator');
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

    if (!require('fs').existsSync(require('path').join(__dirname, '../utils/paymentSimulator.js'))) {
      return res.status(503).json({ error: 'Split payment service unavailable.' });
    }
    const { simulatePayment } = require('../utils/paymentSimulator');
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

router.post('/:id/reminders', async (req, res, next) => {
  try {
    const booking = await Booking.findOne({ id: req.params.id });
    if (!booking) return res.status(404).json({ error: 'Booking not found' });
    if (booking.paymentMode !== 'split' || booking.status !== 'split_pending') {
      return res.status(400).json({ error: 'Reminders are only available for pending split bookings' });
    }
    if (booking.captainName !== req.user.name) {
      return res.status(403).json({ error: 'Only the booking captain can send reminders' });
    }

    const unpaidTeammates = booking.teammates.filter((t) => !t.paid);
    if (unpaidTeammates.length === 0) {
      return res.status(400).json({ error: 'All teammates have already paid' });
    }

    const requestedName =
      typeof req.body.recipientName === 'string' && req.body.recipientName.trim()
        ? req.body.recipientName.trim()
        : null;
    const targets = requestedName
      ? unpaidTeammates.filter((t) => t.name.toLowerCase() === requestedName.toLowerCase())
      : unpaidTeammates;

    if (targets.length === 0) {
      return res.status(400).json({ error: 'No matching unpaid teammate found' });
    }

    const cooldownMs = REMINDER_COOLDOWN_MINUTES * 60 * 1000;
    const now = Date.now();
    const existingReminders = Array.isArray(booking.splitReminders) ? booking.splitReminders : [];

    const newReminders = [];
    const skippedCooldown = [];

    for (const teammate of targets) {
      const recent = existingReminders.some(
        (r) =>
          r.recipientName.toLowerCase() === teammate.name.toLowerCase() &&
          now - new Date(r.createdAt).getTime() < cooldownMs
      );
      if (recent) {
        skippedCooldown.push(teammate.name);
      } else {
        newReminders.push({
          recipientName: teammate.name,
          reminderType: 'in_app',
          sentBy: req.user.name,
          createdAt: new Date(now)
        });
      }
    }

    if (newReminders.length === 0) {
      return res.status(429).json({
        error: `Reminder cooldown active (${REMINDER_COOLDOWN_MINUTES} minutes)`,
        skippedCooldown
      });
    }

    const updated = await Booking.findOneAndUpdate(
      { id: booking.id, status: 'split_pending' },
      { $push: { splitReminders: { $each: newReminders } } },
      { new: true }
    );

    res.json({
      remindersSent: newReminders,
      skippedCooldown,
      splitReminders: updated.splitReminders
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
```
// Express router for the /api/m2 mount (M2-F08: Walk-In / Offline Cash Booking Entry).
const crypto = require('crypto');
const express = require('express');
const Booking = require('../../models/Booking');
const Turf = require('../../models/Turf');
const { authMiddleware, requireRole } = require('../../middleware/auth');
const { validTurfId, validDate, blockedHours } = require('../../utils/availability');
const { getSlotPrice, isPeakHour } = require('../../utils/slotPricing');
const { getHydratedState } = require('../../utils/seed');

const router = express.Router();

router.get('/bookings/walkin', authMiddleware, requireRole('owner'), async (req, res, next) => {
  try {
    const walkins = await Booking.find({
      $or: [{ bookingRef: 'cash_walkin' }, { paymentRef: /^CASH-/ }, { id: /^BK-WI-/ }]
    })
      .sort({ createdAt: -1 })
      .limit(50)
      .lean();
    res.json({ walkins });
  } catch (err) {
    next(err);
  }
});

router.post('/bookings/walkin', authMiddleware, requireRole('owner'), async (req, res, next) => {
  try {
    const { turfId, date, hour, teamName, captainName, amount } = req.body || {};

    if (!validTurfId(turfId)) return res.status(400).json({ error: 'Valid turfId is required.' });
    if (!validDate(date)) return res.status(400).json({ error: 'Valid YYYY-MM-DD date is required.' });
    const h = Number(hour);
    if (!Number.isInteger(h) || h < 0 || h > 23) {
      return res.status(400).json({ error: 'hour must be an integer between 0 and 23.' });
    }
    const cleanTeam = String(teamName || '').trim().slice(0, 80);
    if (!cleanTeam) return res.status(400).json({ error: 'Team or customer name is required.' });
    const cleanCaptain = String(captainName || cleanTeam).trim().slice(0, 80);

    const turf = await Turf.findOne({ id: turfId, archived: { $ne: true } }).lean();
    if (!turf) return res.status(404).json({ error: 'Pitch not found.' });

    const blocked = await blockedHours(turfId, date, false);
    if (blocked.has(h)) {
      const info = blocked.get(h);
      return res.status(409).json({ error: `Slot ${h}:00 is unavailable (${info.status}).` });
    }

    const peak = isPeakHour(turf, h);
    const computedPrice = getSlotPrice(turf, h);
    const cashAmount = amount !== undefined && amount !== '' ? Number(amount) : computedPrice;
    if (!Number.isFinite(cashAmount) || cashAmount < 0) {
      return res.status(400).json({ error: 'Cash amount must be a non-negative number.' });
    }

    const code = crypto.randomBytes(4).toString('hex').toUpperCase();
    const booking = await Booking.create({
      id: `BK-WI-${code}`,
      bookingRef: 'cash_walkin',
      paymentRef: `CASH-${code}`,
      turfId,
      date,
      hour: h,
      teamName: cleanTeam,
      captainName: cleanCaptain,
      amount: cashAmount,
      isPeak: peak,
      paymentMode: 'full',
      status: 'confirmed',
      splitTotalShares: 1,
      splitPaidShares: 1,
      splitLink: '',
      teammates: [{ name: `${cleanCaptain} (Walk-In Cash)`, paid: true, amount: cashAmount }],
      paymentTransactions: [
        {
          transactionRef: `CASH-${code}`,
          status: 'success',
          amount: cashAmount,
          payerName: cleanCaptain
        }
      ]
    });

    const state = await getHydratedState();
    res.status(201).json({
      booking: booking.toObject(),
      channel: 'cash_walkin',
      state
    });
  } catch (err) {
    if (err.code === 11000) {
      return res.status(409).json({ error: 'Slot was just booked concurrently.' });
    }
    next(err);
  }
});

module.exports = router;

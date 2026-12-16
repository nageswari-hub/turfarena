const express = require('express');
const Booking = require('../models/Booking');
const Turf = require('../models/Turf');

const router = express.Router();

const TOKEN_REGEX = /^[a-f0-9]{32}$/i;

router.get('/:token', async (req, res, next) => {
  try {
    const token = String(req.params.token || '').trim();
    if (!TOKEN_REGEX.test(token)) {
      return res.status(400).json({ error: 'Invalid payment token format' });
    }

    const booking = await Booking.findOne({
      splitToken: token,
      paymentMode: 'split'
    }).lean();

    if (!booking) {
      return res.status(404).json({ error: 'Split payment link not found' });
    }

    const turf = await Turf.findOne({ id: booking.turfId }).lean();
    const totalAmount = Number(booking.amount) || 0;
    const paidAmount = Array.isArray(booking.teammates)
      ? booking.teammates
          .filter((t) => t.paid)
          .reduce((acc, t) => acc + Number(t.amount || 0), 0)
      : 0;
    const remainingAmount = Math.max(0, totalAmount - paidAmount);
    const totalShares = Number(booking.splitTotalShares) || 1;
    const paidShares = Number(booking.splitPaidShares) || 0;
    const progressPercent = Math.min(100, Math.round((paidShares / totalShares) * 100));

    return res.json({
      bookingReference: booking.id,
      turfName: turf ? turf.name : booking.turfId,
      date: booking.date,
      hour: booking.hour,
      teamName: booking.teamName,
      status: booking.status,
      totalAmount,
      paidAmount,
      remainingAmount,
      splitProgress: {
        paidShares,
        totalShares,
        progressPercent
      }
    });
  } catch (err) {
    next(err);
  }
});

module.exports = router;

// Express router for the /api/m2 mount (M2-F16: Manual Owner Refund & Goodwill Credit).
const express = require('express');
const mongoose = require('mongoose');
const Booking = require('../../models/Booking');
const { authMiddleware, requireRole } = require('../../middleware/auth');
const { getHydratedState } = require('../../utils/seed');

const router = express.Router();

const goodwillRefundSchema = new mongoose.Schema(
  {
    bookingId: { type: String, required: true, index: true },
    teamName: { type: String, required: true },
    amount: { type: Number, required: true, min: 1 },
    reason: { type: String, required: true, maxlength: 160 },
    refundType: { type: String, enum: ['goodwill_credit', 'manual_refund'], default: 'goodwill_credit' },
    issuedBy: { type: String, default: '' }
  },
  { timestamps: true }
);

const GoodwillRefund = mongoose.models.M2GoodwillRefund || mongoose.model('M2GoodwillRefund', goodwillRefundSchema);

function getBookingPaidTotal(booking) {
  return (booking.teammates || [])
    .filter((t) => t.paid)
    .reduce((sum, t) => sum + Number(t.amount || 0), 0);
}

router.get('/refunds/goodwill', authMiddleware, requireRole('owner'), async (req, res, next) => {
  try {
    const refunds = await GoodwillRefund.find({}).sort({ createdAt: -1 }).limit(50).lean();
    res.json({ refunds });
  } catch (err) {
    next(err);
  }
});

router.post('/bookings/:id/refund', authMiddleware, requireRole('owner'), async (req, res, next) => {
  try {
    const bookingId = String(req.params.id || '').trim();
    const amount = Number(req.body?.amount);
    const reason = String(req.body?.reason || '').trim().slice(0, 160);
    const refundType = req.body?.refundType === 'manual_refund' ? 'manual_refund' : 'goodwill_credit';

    if (!Number.isFinite(amount) || amount <= 0) {
      return res.status(400).json({ error: 'Refund amount must be greater than 0.' });
    }
    if (!reason) {
      return res.status(400).json({ error: 'Refund reason is required.' });
    }

    const booking = await Booking.findOne({ id: bookingId });
    if (!booking) return res.status(404).json({ error: 'Booking not found.' });

    if (String(booking.refundNote || '').startsWith('No-Show')) {
      return res.status(400).json({ error: 'No-Show bookings are excluded from refunds.' });
    }

    const paidAmount = getBookingPaidTotal(booking);
    const alreadyRefunded = Number(booking.refundAmount || 0);
    const maxRefundable = Math.max(0, paidAmount - alreadyRefunded);

    if (maxRefundable <= 0) {
      return res.status(400).json({ error: 'No remaining paid balance available to refund.' });
    }
    if (amount > maxRefundable) {
      return res.status(400).json({
        error: `Refund exceeds paid cap. Max refundable amount is ₹${maxRefundable}.`,
        paidAmount,
        alreadyRefunded,
        maxRefundable
      });
    }

    const record = await GoodwillRefund.create({
      bookingId: booking.id,
      teamName: booking.teamName,
      amount,
      reason,
      refundType,
      issuedBy: req.user.name
    });

    booking.refundAmount = alreadyRefunded + amount;
    booking.refundNote = `Owner ${refundType === 'manual_refund' ? 'Manual Refund' : 'Goodwill Credit'}: ${reason}`;
    await booking.save();

    const state = await getHydratedState();
    res.status(201).json({
      refund: record.toObject(),
      booking: booking.toObject(),
      remainingRefundable: maxRefundable - amount,
      state
    });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
module.exports.GoodwillRefund = GoodwillRefund;

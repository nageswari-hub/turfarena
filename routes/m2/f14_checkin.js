// Express router for the /api/m2 mount (M2-F14: Booking QR Check-In Verification Console).
const express = require('express');
const jwt = require('jsonwebtoken');
const mongoose = require('mongoose');
const Booking = require('../../models/Booking');
const { authMiddleware, requireRole } = require('../../middleware/auth');

const router = express.Router();

const checkInRecordSchema = new mongoose.Schema(
  {
    bookingId: { type: String, required: true, unique: true, index: true },
    turfId: { type: String, required: true },
    date: { type: String, required: true },
    hour: { type: Number, required: true },
    teamName: { type: String, required: true },
    captainName: { type: String, default: '' },
    verifiedVia: { type: String, enum: ['booking_id', 'qr_jwt', 'split_token'], default: 'booking_id' },
    verifiedBy: { type: String, default: '' },
    checkedInAt: { type: Date, default: Date.now }
  },
  { timestamps: true }
);

const CheckInRecord = mongoose.models.M2CheckInRecord || mongoose.model('M2CheckInRecord', checkInRecordSchema);

router.get('/checkins', authMiddleware, requireRole('owner'), async (req, res, next) => {
  try {
    const records = await CheckInRecord.find({}).sort({ checkedInAt: -1 }).limit(100).lean();
    res.json({ checkins: records });
  } catch (err) {
    next(err);
  }
});

router.post('/checkin', authMiddleware, requireRole('owner'), async (req, res, next) => {
  try {
    const rawBookingId = String(req.body?.bookingId || '').trim();
    const rawToken = String(req.body?.token || '').trim();
    const input = rawToken || rawBookingId;

    if (!input) {
      return res.status(400).json({ ok: false, error: 'Booking ID or QR token is required.' });
    }

    let lookupBookingId = rawBookingId;
    let verifiedVia = 'booking_id';

    if (rawToken && rawToken.split('.').length === 3) {
      const secret = process.env.CHECKIN_SECRET;
      if (!secret?.trim()) {
        return res.status(503).json({ ok: false, error: 'QR pass verification secret is not configured.' });
      }
      try {
        const decoded = jwt.verify(rawToken, secret, { algorithms: ['HS256'], audience: 'check-in' });
        lookupBookingId = String(decoded.bookingId || '').trim();
        verifiedVia = 'qr_jwt';
      } catch (jwtErr) {
        return res.status(401).json({ ok: false, error: 'Invalid or expired QR check-in pass.' });
      }
    }

    const query = lookupBookingId
      ? { $or: [{ id: lookupBookingId }, { bookingRef: lookupBookingId }] }
      : { $or: [{ id: input }, { bookingRef: input }, { splitToken: input }] };

    const booking = await Booking.findOne(query).lean();
    if (!booking) {
      return res.status(404).json({ ok: false, error: 'Booking not found.' });
    }
    if (booking.splitToken && booking.splitToken === input) {
      verifiedVia = 'split_token';
    }

    if (booking.status !== 'confirmed') {
      return res.status(409).json({
        ok: false,
        bookingId: booking.id,
        status: booking.status,
        error: `Check-in rejected: booking status is "${booking.status}". Only confirmed bookings can check in.`
      });
    }

    if (String(booking.refundNote || '').startsWith('No-Show')) {
      return res.status(409).json({
        ok: false,
        bookingId: booking.id,
        error: 'Check-in rejected: booking was already flagged as a No-Show.'
      });
    }

    const existing = await CheckInRecord.findOne({ bookingId: booking.id }).lean();
    if (existing) {
      return res.status(409).json({
        ok: false,
        duplicate: true,
        bookingId: booking.id,
        checkedInAt: existing.checkedInAt,
        error: `Already checked in at ${new Date(existing.checkedInAt).toLocaleTimeString()}.`
      });
    }

    const checkedInAt = new Date();
    const record = await CheckInRecord.create({
      bookingId: booking.id,
      turfId: booking.turfId,
      date: booking.date,
      hour: booking.hour,
      teamName: booking.teamName,
      captainName: booking.captainName,
      verifiedVia,
      verifiedBy: req.user.name,
      checkedInAt
    });

    res.json({
      ok: true,
      bookingId: booking.id,
      teamName: booking.teamName,
      turfId: booking.turfId,
      date: booking.date,
      hour: booking.hour,
      verifiedVia,
      checkedInAt,
      record: record.toObject()
    });
  } catch (err) {
    if (err.code === 11000) {
      return res.status(409).json({ ok: false, error: 'Booking is already checked in.' });
    }
    next(err);
  }
});

module.exports = router;
module.exports.CheckInRecord = CheckInRecord;

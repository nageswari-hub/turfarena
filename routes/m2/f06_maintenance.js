// Express router for the /api/m2 mount (M2-F06: Owner Single-Slot Maintenance Block).
const express = require('express');
const SlotOverride = require('../../models/SlotOverride');
const Booking = require('../../models/Booking');
const Turf = require('../../models/Turf');
const { authMiddleware, requireRole } = require('../../middleware/auth');
const { validTurfId, validDate } = require('../../utils/availability');
const { getHydratedState } = require('../../utils/seed');

const router = express.Router();

router.get('/maintenance/slots', authMiddleware, requireRole('owner'), async (req, res, next) => {
  try {
    const filter = { status: 'maintenance' };
    if (req.query.turfId) {
      if (!validTurfId(String(req.query.turfId))) return res.status(400).json({ error: 'Invalid turfId.' });
      filter.turfId = String(req.query.turfId);
    }
    if (req.query.date) {
      if (!validDate(String(req.query.date))) return res.status(400).json({ error: 'Invalid date.' });
      filter.date = String(req.query.date);
    }
    const blocks = await SlotOverride.find(filter).sort({ date: 1, hour: 1 }).lean();
    res.json({ blocks });
  } catch (err) {
    next(err);
  }
});

router.post('/maintenance/slot', authMiddleware, requireRole('owner'), async (req, res, next) => {
  try {
    const { turfId, date, hour, note = '', force = false, mode = 'block' } = req.body || {};

    if (!validTurfId(turfId)) return res.status(400).json({ error: 'Valid turfId is required.' });
    if (!validDate(date)) return res.status(400).json({ error: 'Valid YYYY-MM-DD date is required.' });
    const h = Number(hour);
    if (!Number.isInteger(h) || h < 0 || h > 23) {
      return res.status(400).json({ error: 'hour must be an integer between 0 and 23.' });
    }

    const key = `${turfId}_${date}_${h}`;

    if (mode === 'clear') {
      await SlotOverride.deleteOne({ key, status: 'maintenance' });
      const state = await getHydratedState();
      return res.json({ cleared: true, key, state });
    }

    const reason = String(note || '').trim().slice(0, 140);
    if (!reason) {
      return res.status(400).json({ error: 'Maintenance reason note is required.' });
    }

    const turf = await Turf.findOne({ id: turfId, archived: { $ne: true } }).lean();
    if (!turf) return res.status(404).json({ error: 'Pitch not found.' });

    const activeBooking = await Booking.findOne({
      turfId,
      date,
      hour: h,
      status: { $in: ['confirmed', 'split_pending'] }
    }).lean();

    if (activeBooking && !Boolean(force)) {
      return res.status(409).json({
        error: `Slot is already booked by ${activeBooking.teamName} (${activeBooking.id}). Enable force override to block.`,
        conflictBookingId: activeBooking.id
      });
    }

    const override = await SlotOverride.findOneAndUpdate(
      { key },
      {
        $set: {
          key,
          turfId,
          date,
          hour: h,
          status: 'maintenance',
          note: reason
        }
      },
      { upsert: true, new: true }
    ).lean();

    const state = await getHydratedState();
    res.json({ override, forced: Boolean(activeBooking && force), state });
  } catch (err) {
    next(err);
  }
});

module.exports = router;

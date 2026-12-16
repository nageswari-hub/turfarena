// Express router for the /api/m2 mount (M2-F07: Recurring Maintenance Window Scheduler).
const express = require('express');
const SlotOverride = require('../../models/SlotOverride');
const Booking = require('../../models/Booking');
const Turf = require('../../models/Turf');
const { authMiddleware, requireRole } = require('../../middleware/auth');
const { validTurfId, validDate } = require('../../utils/availability');
const { getHydratedState } = require('../../utils/seed');

const router = express.Router();

function expandDateRange(startDate, endDate, weekdays) {
  const start = new Date(`${startDate}T00:00:00Z`);
  const end = new Date(`${endDate}T00:00:00Z`);
  if (end < start) return { error: 'endDate must be on or after startDate.' };
  const totalDays = Math.round((end - start) / 86400000) + 1;
  if (totalDays > 90) return { error: 'Date range cannot exceed 90 days.' };

  const daySet = Array.isArray(weekdays) && weekdays.length
    ? new Set(weekdays.map(Number).filter((d) => Number.isInteger(d) && d >= 0 && d <= 6))
    : null;

  const dates = [];
  for (let i = 0; i < totalDays; i++) {
    const cur = new Date(start.getTime() + i * 86400000);
    if (!daySet || daySet.has(cur.getUTCDay())) {
      dates.push(cur.toISOString().slice(0, 10));
    }
  }
  return { dates };
}

router.post('/maintenance/bulk', authMiddleware, requireRole('owner'), async (req, res, next) => {
  try {
    const { turfId, startDate, endDate, weekdays, hours, note = 'Recurring maintenance' } = req.body || {};

    if (!validTurfId(turfId)) return res.status(400).json({ error: 'Valid turfId is required.' });
    if (!validDate(startDate) || !validDate(endDate)) {
      return res.status(400).json({ error: 'Valid YYYY-MM-DD startDate and endDate are required.' });
    }
    if (!Array.isArray(hours) || !hours.length) {
      return res.status(400).json({ error: 'At least one hour must be selected.' });
    }

    const cleanHours = [...new Set(hours.map(Number))].filter((h) => Number.isInteger(h) && h >= 0 && h <= 23);
    if (!cleanHours.length) return res.status(400).json({ error: 'Valid hours (0–23) are required.' });

    const { dates, error } = expandDateRange(startDate, endDate, weekdays);
    if (error) return res.status(400).json({ error });
    if (!dates.length) return res.status(400).json({ error: 'No matching dates in selected weekday filter.' });

    const turf = await Turf.findOne({ id: turfId, archived: { $ne: true } }).lean();
    if (!turf) return res.status(404).json({ error: 'Pitch not found.' });

    const reason = String(note || '').trim().slice(0, 140) || 'Recurring maintenance';

    const bookings = await Booking.find(
      {
        turfId,
        date: { $in: dates },
        hour: { $in: cleanHours },
        status: { $in: ['confirmed', 'split_pending'] }
      },
      'id date hour teamName'
    ).lean();

    const conflictMap = new Map(bookings.map((b) => [`${b.date}_${b.hour}`, b]));
    const ops = [];
    const createdKeys = [];
    const skippedSlots = [];

    for (const date of dates) {
      for (const hour of cleanHours) {
        const conflict = conflictMap.get(`${date}_${hour}`);
        if (conflict) {
          skippedSlots.push({ date, hour, bookingId: conflict.id, teamName: conflict.teamName });
          continue;
        }
        const key = `${turfId}_${date}_${hour}`;
        createdKeys.push(key);
        ops.push({
          updateOne: {
            filter: { key },
            update: { $set: { key, turfId, date, hour, status: 'maintenance', note: reason } },
            upsert: true
          }
        });
      }
    }

    if (ops.length) {
      await SlotOverride.bulkWrite(ops);
    }

    const state = await getHydratedState();
    res.json({
      createdCount: ops.length,
      skippedCount: skippedSlots.length,
      skippedSlots,
      createdKeys,
      state
    });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
module.exports.expandDateRange = expandDateRange;

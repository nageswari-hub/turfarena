// Express router for the /api/m2 mount (M2-F19: Hourly & Day-of-Week Occupancy Heatmap).
const express = require('express');
const Booking = require('../../models/Booking');
const Turf = require('../../models/Turf');
const { authMiddleware, requireRole } = require('../../middleware/auth');

const router = express.Router();

const WEEKDAYS = [
  { day: 1, label: 'Mon' },
  { day: 2, label: 'Tue' },
  { day: 3, label: 'Wed' },
  { day: 4, label: 'Thu' },
  { day: 5, label: 'Fri' },
  { day: 6, label: 'Sat' },
  { day: 0, label: 'Sun' }
];

const TIME_BLOCKS = [
  { id: '06-09', label: '06–09h', start: 6, end: 8 },
  { id: '09-12', label: '09–12h', start: 9, end: 11 },
  { id: '12-15', label: '12–15h', start: 12, end: 14 },
  { id: '15-18', label: '15–18h', start: 15, end: 17 },
  { id: '18-21', label: '18–21h', start: 18, end: 20 },
  { id: '21-24', label: '21–24h', start: 21, end: 23 }
];

function blockIndexForHour(hour) {
  return TIME_BLOCKS.findIndex((b) => hour >= b.start && hour <= b.end);
}

router.get('/analytics/heatmap', authMiddleware, requireRole('owner'), async (req, res, next) => {
  try {
    const weeks = Math.max(1, Math.min(12, Number(req.query.weeks || 4)));
    const days = weeks * 7;
    const end = new Date();
    const start = new Date(end.getTime() - (days - 1) * 86400000);
    const startDate = start.toISOString().slice(0, 10);
    const endDate = end.toISOString().slice(0, 10);

    const [turfCount, bookings] = await Promise.all([
      Turf.countDocuments({ archived: { $ne: true } }),
      Booking.find(
        {
          date: { $gte: startDate, $lte: endDate },
          status: { $in: ['confirmed', 'split_pending'] }
        },
        'date hour'
      ).lean()
    ]);

    const totalPerCell = Math.max(1, turfCount) * 3 * weeks;
    const counts = new Map();

    for (const b of bookings) {
      const d = new Date(`${b.date}T00:00:00Z`).getUTCDay();
      const bIdx = blockIndexForHour(Number(b.hour));
      if (!Number.isInteger(d) || bIdx < 0) continue;
      const key = `${d}_${bIdx}`;
      counts.set(key, (counts.get(key) || 0) + 1);
    }

    const matrix = WEEKDAYS.map((w) => ({
      day: w.day,
      label: w.label,
      cells: TIME_BLOCKS.map((blk, bIdx) => {
        const bookedCount = counts.get(`${w.day}_${bIdx}`) || 0;
        const pct = Math.min(100, Math.round((bookedCount / totalPerCell) * 100));
        return {
          blockId: blk.id,
          blockLabel: blk.label,
          bookedCount,
          totalCount: totalPerCell,
          pct
        };
      })
    }));

    res.json({
      weeks,
      startDate,
      endDate,
      blocks: TIME_BLOCKS.map((b) => ({ id: b.id, label: b.label })),
      matrix
    });
  } catch (err) {
    next(err);
  }
});

module.exports = router;

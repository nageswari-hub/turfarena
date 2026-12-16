// Express router for the /api/m2 mount (M2-F18: Pitch-Wise Occupancy KPI & Date Ranges).
const express = require('express');
const Booking = require('../../models/Booking');
const Turf = require('../../models/Turf');
const Venue = require('../../models/Venue');
const { authMiddleware, requireRole } = require('../../middleware/auth');

const router = express.Router();

function dateRangeForDays(days) {
  const end = new Date();
  const start = new Date(end.getTime() - (days - 1) * 86400000);
  return {
    startDate: start.toISOString().slice(0, 10),
    endDate: end.toISOString().slice(0, 10)
  };
}

router.get('/analytics/occupancy', authMiddleware, requireRole('owner'), async (req, res, next) => {
  try {
    const days = Number(req.query.days || 1);
    if (![1, 7, 30].includes(days)) {
      return res.status(400).json({ error: 'days must be 1, 7, or 30.' });
    }

    const { startDate, endDate } = dateRangeForDays(days);
    const [turfs, venue, agg] = await Promise.all([
      Turf.find({ archived: { $ne: true } }).sort({ id: 1 }).lean(),
      Venue.findOne({ key: 'default' }).lean(),
      Booking.aggregate([
        {
          $match: {
            date: { $gte: startDate, $lte: endDate },
            status: { $in: ['confirmed', 'split_pending'] }
          }
        },
        {
          $group: {
            _id: '$turfId',
            bookedSlots: { $sum: 1 },
            revenue: { $sum: '$amount' }
          }
        }
      ])
    ]);

    const openHour = Number(venue?.openHour ?? 6);
    const closeHour = Number(venue?.closeHour ?? 23);
    const hoursPerDay = Math.max(1, closeHour - openHour + 1);
    const capacityPerPitch = days * hoursPerDay;
    const aggMap = new Map(agg.map((row) => [row._id, row]));

    const pitches = turfs.map((t) => {
      const stat = aggMap.get(t.id) || { bookedSlots: 0, revenue: 0 };
      const occupancyPct = capacityPerPitch
        ? Math.min(100, Math.round((stat.bookedSlots / capacityPerPitch) * 100))
        : 0;
      return {
        turfId: t.id,
        name: t.name,
        bookedSlots: stat.bookedSlots,
        totalCapacity: capacityPerPitch,
        occupancyPct,
        revenue: stat.revenue
      };
    });

    const totalBooked = pitches.reduce((s, p) => s + p.bookedSlots, 0);
    const totalCapacity = pitches.reduce((s, p) => s + p.totalCapacity, 0);
    const totalRevenue = pitches.reduce((s, p) => s + p.revenue, 0);
    const overallOccupancyPct = totalCapacity
      ? Math.min(100, Math.round((totalBooked / totalCapacity) * 100))
      : 0;

    res.json({
      days,
      startDate,
      endDate,
      overallOccupancyPct,
      totalBooked,
      totalCapacity,
      totalRevenue,
      pitches
    });
  } catch (err) {
    next(err);
  }
});

module.exports = router;

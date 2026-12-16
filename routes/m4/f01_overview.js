const express = require('express');
const Turf = require('../../models/Turf');
const Booking = require('../../models/Booking');
const Tournament = require('../../models/Tournament');
const User = require('../../models/User');
const { authMiddleware, requireRole } = require('../../middleware/auth');

const router = express.Router();

router.get('/overview', authMiddleware, requireRole('admin'), async (req, res, next) => {
  try {
    const [
      totalTurfs,
      totalUsers,
      totalBookings,
      confirmedBookings,
      splitPendingBookings,
      cancelledBookings,
      totalTournaments
    ] = await Promise.all([
      Turf.countDocuments({}),
      User.countDocuments({}),
      Booking.countDocuments({}),
      Booking.countDocuments({ status: 'confirmed' }),
      Booking.countDocuments({ status: 'split_pending' }),
      Booking.countDocuments({ status: { $in: ['cancelled', 'rain_refunded'] } }),
      Tournament.countDocuments({})
    ]);

    const revenueAgg = await Booking.aggregate([
      { $match: { status: { $in: ['confirmed', 'split_pending'] } } },
      { $group: { _id: null, total: { $sum: '$amount' } } }
    ]);
    const grossBookingVolume = revenueAgg[0]?.total || 0;

    res.json({
      totalTurfs,
      totalUsers,
      totalBookings,
      confirmedBookings,
      splitPendingBookings,
      cancelledBookings,
      totalTournaments,
      grossBookingVolume
    });
  } catch (err) {
    next(err);
  }
});

module.exports = router;

// Express router for the /api/m2 mount (M2-F20: Peak vs Off-Peak vs Walk-In Revenue Split).
const express = require('express');
const Booking = require('../../models/Booking');
const { authMiddleware, requireRole } = require('../../middleware/auth');

const router = express.Router();

function isWalkIn(b) {
  return (
    b.bookingRef === 'cash_walkin' ||
    String(b.id || '').startsWith('BK-WI-') ||
    String(b.paymentRef || '').startsWith('CASH-')
  );
}

function summarizeRevenueSplit(bookings) {
  let peakRevenue = 0;
  let offPeakRevenue = 0;
  let walkInRevenue = 0;
  let peakCount = 0;
  let offPeakCount = 0;
  let walkInCount = 0;

  for (const b of bookings) {
    const amt = Number(b.amount || 0);
    if (isWalkIn(b)) {
      walkInRevenue += amt;
      walkInCount += 1;
    } else if (b.isPeak) {
      peakRevenue += amt;
      peakCount += 1;
    } else {
      offPeakRevenue += amt;
      offPeakCount += 1;
    }
  }

  const totalActiveRevenue = peakRevenue + offPeakRevenue + walkInRevenue;
  const pct = (v) => (totalActiveRevenue > 0 ? Math.round((v / totalActiveRevenue) * 100) : 0);

  return {
    totalActiveRevenue,
    bookingCount: bookings.length,
    categories: [
      { key: 'peak', label: 'Peak Hours (Online)', amount: peakRevenue, count: peakCount, pct: pct(peakRevenue) },
      { key: 'offPeak', label: 'Off-Peak Hours (Online)', amount: offPeakRevenue, count: offPeakCount, pct: pct(offPeakRevenue) },
      { key: 'walkIn', label: 'Walk-In / Cash Counter', amount: walkInRevenue, count: walkInCount, pct: pct(walkInRevenue) }
    ]
  };
}

router.get('/analytics/revenue-split', authMiddleware, requireRole('owner'), async (req, res, next) => {
  try {
    const bookings = await Booking.find(
      { status: { $in: ['confirmed', 'split_pending'] } },
      'id bookingRef paymentRef amount isPeak status'
    ).lean();
    res.json(summarizeRevenueSplit(bookings));
  } catch (err) {
    next(err);
  }
});

module.exports = router;
module.exports.summarizeRevenueSplit = summarizeRevenueSplit;

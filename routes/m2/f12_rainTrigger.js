// Express router for the /api/m2 mount (M2-F12: One-Click Rain Disruption Window Trigger).
const express = require('express');
const RainEvent = require('../../models/m2/RainEvent');
const Booking = require('../../models/Booking');
const SlotOverride = require('../../models/SlotOverride');
const PlatformConfig = require('../../models/PlatformConfig');
const Turf = require('../../models/Turf');
const { authMiddleware, requireRole } = require('../../middleware/auth');
const { validTurfId, validDate } = require('../../utils/availability');
const { getHydratedState } = require('../../utils/seed');

const router = express.Router();

function validateWindow(body) {
  const { turfId, date, startHour, endHour } = body || {};
  if (!validTurfId(turfId)) return { error: 'Valid turfId is required.' };
  if (!validDate(date)) return { error: 'Valid YYYY-MM-DD date is required.' };
  const start = Number(startHour);
  const end = Number(endHour);
  if (!Number.isInteger(start) || !Number.isInteger(end) || start < 0 || end > 23 || start > end) {
    return { error: 'Hours must satisfy 0 <= startHour <= endHour <= 23.' };
  }
  const hours = Array.from({ length: end - start + 1 }, (_, i) => start + i);
  return { turfId, date, start, end, hours };
}

function getPaidAmount(booking) {
  return (booking.teammates || [])
    .filter((t) => t.paid)
    .reduce((sum, t) => sum + Number(t.amount || 0), 0);
}

router.post('/rain-window/preview', authMiddleware, requireRole('owner'), async (req, res, next) => {
  try {
    const check = validateWindow(req.body);
    if (check.error) return res.status(400).json({ error: check.error });

    const { turfId, date, start, end, hours } = check;
    const [bookings, config] = await Promise.all([
      Booking.find({
        turfId,
        date,
        hour: { $in: hours },
        status: { $in: ['confirmed', 'split_pending'] }
      }).lean(),
      PlatformConfig.findOne({ key: 'default' }).lean()
    ]);

    const eligible = bookings.filter((b) => !String(b.refundNote || '').startsWith('No-Show'));
    const impacted = eligible.map((b) => ({
      id: b.id,
      hour: b.hour,
      teamName: b.teamName,
      status: b.status,
      refundAmount: getPaidAmount(b)
    }));

    const totalRefundAmount = impacted.reduce((sum, b) => sum + b.refundAmount, 0);
    res.json({
      turfId,
      date,
      startHour: start,
      endHour: end,
      hoursCount: hours.length,
      policy: config?.rules?.rainPolicy || 'wallet_100',
      impactedCount: impacted.length,
      totalRefundAmount,
      bookings: impacted
    });
  } catch (err) {
    next(err);
  }
});

router.post('/rain-window/trigger', authMiddleware, requireRole('owner'), async (req, res, next) => {
  try {
    const check = validateWindow(req.body);
    if (check.error) return res.status(400).json({ error: check.error });

    const { turfId, date, start, end, hours } = check;
    const turf = await Turf.findOne({ id: turfId, archived: { $ne: true } }).lean();
    if (!turf) return res.status(404).json({ error: 'Pitch not found.' });

    const reason = String(req.body?.reason || 'Heavy rain / waterlogged pitch').trim().slice(0, 140);
    const config = await PlatformConfig.findOne({ key: 'default' }).lean();
    const policy = config?.rules?.rainPolicy || 'wallet_100';
    const autoRefund = config?.rules?.rainAutoRefund !== false;

    const notePrefix =
      policy === 'original_100'
        ? 'Rain Policy: 100% Source Refund'
        : policy === 'reschedule_bonus'
        ? 'Rain Policy: Free Reschedule + 20% Bonus'
        : 'Rain Policy: 100% Instant Wallet Credit';

    const overrideOps = hours.map((h) => ({
      updateOne: {
        filter: { key: `${turfId}_${date}_${h}` },
        update: {
          $set: {
            key: `${turfId}_${date}_${h}`,
            turfId,
            date,
            hour: h,
            status: 'rain_affected',
            note: reason
          }
        },
        upsert: true
      }
    }));
    await SlotOverride.bulkWrite(overrideOps);

    let refundedCount = 0;
    let totalRefunded = 0;

    if (autoRefund) {
      const bookings = await Booking.find({
        turfId,
        date,
        hour: { $in: hours },
        status: { $in: ['confirmed', 'split_pending'] }
      });

      for (const b of bookings) {
        if (String(b.refundNote || '').startsWith('No-Show')) continue;
        const paid = getPaidAmount(b);
        b.status = 'rain_refunded';
        b.refundAmount = paid;
        b.refundNote = notePrefix;
        await b.save();
        refundedCount += 1;
        totalRefunded += paid;
      }
    }

    const rainEvent = await RainEvent.create({
      turfId,
      date,
      startHour: start,
      endHour: end,
      reason,
      policyApplied: policy,
      affectedBookingsCount: refundedCount,
      totalRefunded,
      status: 'active',
      triggeredBy: req.user.name
    });

    const state = await getHydratedState();
    res.status(201).json({
      rainEvent: rainEvent.toObject(),
      refundedCount,
      totalRefunded,
      state
    });
  } catch (err) {
    next(err);
  }
});

module.exports = router;

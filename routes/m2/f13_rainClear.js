// Express router for the /api/m2 mount (M2-F13: Rain Disruption History & Clear Weather).
const express = require('express');
const RainEvent = require('../../models/m2/RainEvent');
const SlotOverride = require('../../models/SlotOverride');
const { authMiddleware, requireRole } = require('../../middleware/auth');
const { validTurfId, validDate } = require('../../utils/availability');
const { getHydratedState } = require('../../utils/seed');

const router = express.Router();

router.get('/rain-events', authMiddleware, requireRole('owner'), async (req, res, next) => {
  try {
    const events = await RainEvent.find({}).sort({ createdAt: -1 }).limit(100).lean();
    res.json({ events });
  } catch (err) {
    next(err);
  }
});

router.post('/rain-window/clear', authMiddleware, requireRole('owner'), async (req, res, next) => {
  try {
    const { eventId, turfId, date, startHour, endHour } = req.body || {};

    let targetTurf = turfId;
    let targetDate = date;
    let start = startHour !== undefined ? Number(startHour) : undefined;
    let end = endHour !== undefined ? Number(endHour) : undefined;
    let eventDoc = null;

    if (eventId) {
      eventDoc = await RainEvent.findById(eventId);
      if (!eventDoc) return res.status(404).json({ error: 'Rain event not found.' });
      targetTurf = eventDoc.turfId;
      targetDate = eventDoc.date;
      start = eventDoc.startHour;
      end = eventDoc.endHour;
    } else {
      if (!validTurfId(targetTurf) || !validDate(targetDate)) {
        return res.status(400).json({ error: 'Valid eventId or (turfId, date, startHour, endHour) is required.' });
      }
      if (!Number.isInteger(start) || !Number.isInteger(end) || start < 0 || end > 23 || start > end) {
        return res.status(400).json({ error: 'Invalid startHour/endHour range.' });
      }
    }

    const keys = [];
    for (let h = start; h <= end; h++) {
      keys.push(`${targetTurf}_${targetDate}_${h}`);
    }

    // Clear rain overrides only; preserve all rain_refunded booking records intact.
    const cleared = await SlotOverride.deleteMany({
      key: { $in: keys },
      status: 'rain_affected'
    });

    if (eventDoc) {
      eventDoc.status = 'cleared';
      eventDoc.clearedBy = req.user.name;
      eventDoc.clearedAt = new Date();
      await eventDoc.save();
    } else {
      await RainEvent.updateMany(
        { turfId: targetTurf, date: targetDate, status: 'active' },
        { $set: { status: 'cleared', clearedBy: req.user.name, clearedAt: new Date() } }
      );
    }

    const state = await getHydratedState();
    res.json({
      clearedSlotsCount: cleared.deletedCount || 0,
      rainEvent: eventDoc ? eventDoc.toObject() : null,
      refundRecordsPreserved: true,
      state
    });
  } catch (err) {
    next(err);
  }
});

module.exports = router;

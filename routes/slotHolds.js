const router = require('express').Router();
const { randomUUID } = require('crypto');
const { authMiddleware } = require('../middleware/auth');
const { selectedSlots, blockedHours } = require('../utils/availability');
const SlotHold = require('../models/SlotHold');
const Booking = require('../models/Booking');
const Turf = require('../models/Turf');

router.post('/hold', authMiddleware, selectedSlots, async (req, res, next) => {
  const { turfId, date, hours } = req.selection;
  const filter = { turfId, date, hour: { $in: hours } };
  try {
    if (!await Turf.exists({ id: turfId, archived: { $ne: true } })) {
      return res.status(404).json({ error: 'Venue not found.' });
    }
    const blocked = await blockedHours(turfId, date);
    const conflict = hours.find(hour => blocked.has(hour));
    if (conflict !== undefined) {
      return res.status(409).json({ error: `${conflict}:00 is unavailable (${blocked.get(conflict).status}).` });
    }
    await SlotHold.init();
    // Reclaim stale keys without waiting for the TTL monitor.
    await SlotHold.deleteMany({ ...filter, expiresAt: { $lte: new Date() } });
    const holdId = randomUUID();
    const expiresAt = new Date(Date.now() + 5 * 60 * 1000);
    await SlotHold.db.transaction(async session => {
      // A checkout may have converted its hold into a booking since the grid read.
      const booked = await Booking.exists({ ...filter, status: { $in: ['confirmed', 'split_pending'] } }).session(session);
      if (booked) throw new Error('SLOT_BOOKED');
      await SlotHold.insertMany(hours.map(hour => ({
        holdId, userId: req.user._id, turfId, date, hour, expiresAt
      })), { session });
    });
    res.status(201).json({ holdId, expiresAt, serverTime: new Date() });
  } catch (err) {
    if (err.code === 11000 || err.message === 'SLOT_BOOKED') {
      return res.status(409).json({ error: 'Another player just claimed a selected slot. Choose another time.' });
    }
    next(err);
  }
});

router.post('/release', authMiddleware, async (req, res, next) => {
  const holdId = req.body?.holdId;
  if (typeof holdId !== 'string' || !holdId) return res.status(400).json({ error: 'Hold ID required.' });
  try {
    const result = await SlotHold.deleteMany({ holdId, userId: req.user._id });
    if (!result.deletedCount) return res.status(404).json({ error: 'Hold not found.' });
    res.sendStatus(204);
  } catch (err) {
    next(err);
  }
});

module.exports = router;

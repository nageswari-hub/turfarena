const express = require('express');
const Tournament = require('../../models/Tournament');
const SlotOverride = require('../../models/SlotOverride');
const Booking = require('../../models/Booking');

const router = express.Router();

router.post('/reschedule-rained', async (req, res, next) => {
  try {
    const tournament = await Tournament.findOne({});
    if (!tournament) return res.status(404).json({ error: 'Tournament not found.' });

    const overrides = await SlotOverride.find({}).lean();
    const rainSet = new Set(
      overrides
        .filter((o) => o.status === 'rain_affected' || o.status === 'closed')
        .map((o) => `${o.turfId}::${o.date}::${o.hour}`)
    );

    const bookings = await Booking.find({ status: { $ne: 'cancelled' } }).lean();
    const occupiedSet = new Set(bookings.map((b) => `${b.turfId}::${b.date}::${b.hour}`));
    for (const m of tournament.matches || []) {
      occupiedSet.add(`${m.turfId}::${m.date}::${m.hour}`);
    }

    const impacted = (tournament.matches || []).filter(
      (m) => m.status !== 'completed' && rainSet.has(`${m.turfId}::${m.date}::${m.hour}`)
    );

    const rescheduled = [];
    const unresolved = [];

    for (const m of impacted) {
      const original = { turfId: m.turfId, date: m.date, hour: m.hour };
      let foundHour = null;

      for (let h = 6; h <= 22; h++) {
        const key = `${m.turfId}::${m.date}::${h}`;
        if (!rainSet.has(key) && !occupiedSet.has(key)) {
          foundHour = h;
          break;
        }
      }

      if (foundHour !== null) {
        occupiedSet.add(`${m.turfId}::${m.date}::${foundHour}`);
        m.hour = foundHour;
        rescheduled.push({
          matchId: m.id,
          teams: `${m.teamA} vs ${m.teamB}`,
          original,
          updated: { turfId: m.turfId, date: m.date, hour: foundHour }
        });
      } else {
        unresolved.push({
          matchId: m.id,
          teams: `${m.teamA} vs ${m.teamB}`,
          original,
          reason: 'No dry available slot found on the same date.'
        });
      }
    }

    if (rescheduled.length > 0) {
      await tournament.save();
    }

    res.json({
      impactedCount: impacted.length,
      rescheduled,
      unresolved
    });
  } catch (err) {
    next(err);
  }
});

module.exports = router;

const express = require('express');
const Turf = require('../models/Turf');
const Booking = require('../models/Booking');
const SlotOverride = require('../models/SlotOverride');
const PlatformConfig = require('../models/PlatformConfig');
const Venue = require('../models/Venue');
const { getHydratedState, todayISO } = require('../utils/seed');

const router = express.Router();

async function applySlotOverride(turfId, date, hour, mode) {
  const key = `${turfId}_${date}_${Number(hour)}`;
  if (mode === 'clear') {
    await SlotOverride.deleteOne({ key });
    return { cleared: true, refundedCount: 0 };
  }

  const note =
    mode === 'rain_affected' ? 'Heavy rain / waterlogged pitch' : 'Owner maintenance block';
  await SlotOverride.findOneAndUpdate(
    { key },
    { key, turfId, date, hour: Number(hour), status: mode, note },
    { upsert: true, new: true }
  );

  let refundedCount = 0;
  const config = await PlatformConfig.findOne({ key: 'default' });

  if (mode === 'rain_affected' && config.rules.rainAutoRefund) {
    const affected = await Booking.find({
      turfId,
      date,
      hour: Number(hour),
      status: { $nin: ['cancelled', 'rain_refunded'] }
    });

    for (const b of affected) {
      const paidAmount = b.teammates
        .filter((t) => t.paid)
        .reduce((acc, t) => acc + Number(t.amount), 0);

      b.status = 'rain_refunded';
      b.refundAmount = paidAmount;
      b.refundNote =
        config.rules.rainPolicy === 'wallet_100'
          ? 'Rain Policy: 100% Instant Wallet Credit'
          : 'Rain Policy: 100% Source Refund';
      await b.save();
      refundedCount += 1;
    }

    if (refundedCount > 0) {
      await config.save();
    }
  }

  return { cleared: false, refundedCount };
}

router.get('/venue', async (req, res, next) => {
  try {
    let venue = await Venue.findOne({ key: 'default' }).lean();
    if (!venue) {
      venue = (await Venue.create({ key: 'default' })).toObject();
    }
    res.json({ venue });
  } catch (err) {
    next(err);
  }
});

router.put('/venue', async (req, res, next) => {
  try {
    const { complexName, ownerName, contactPhone, contactEmail, address, gstin, openHour, closeHour } =
      req.body;
    const open = Number(openHour);
    const close = Number(closeHour);
    if (!complexName || !String(complexName).trim()) {
      return res.status(400).json({ error: 'Complex name is required' });
    }
    if (!Number.isInteger(open) || !Number.isInteger(close) || open < 0 || close > 23 || open >= close) {
      return res.status(400).json({ error: 'Operating hours must satisfy 0 <= openHour < closeHour <= 23' });
    }

    const venue = await Venue.findOneAndUpdate(
      { key: 'default' },
      {
        key: 'default',
        complexName: String(complexName).trim(),
        ownerName: String(ownerName || '').trim(),
        contactPhone: String(contactPhone || '').trim(),
        contactEmail: String(contactEmail || '').trim(),
        address: String(address || '').trim(),
        gstin: String(gstin || '').trim(),
        openHour: open,
        closeHour: close
      },
      { upsert: true, new: true }
    );

    const state = await getHydratedState();
    res.json({ venue: venue.toObject(), state });
  } catch (err) {
    next(err);
  }
});

router.post('/turfs', async (req, res, next) => {
  try {
    const { name, surface, size, offPeakRate, peakRate, peakStart, peakEnd } = req.body;
    if (!name || !String(name).trim()) {
      return res.status(400).json({ error: 'Turf name is required' });
    }
    const id = `turf-${Date.now().toString(36)}`;
    const offPeak = Number(offPeakRate) || 1200;
    const peak = Math.max(offPeak, Number(peakRate) || 1800);
    const turf = await Turf.create({
      id,
      name: String(name).trim(),
      surface: String(surface || 'FIFA Quality Turf').trim(),
      size: String(size || '7v7 Football').trim(),
      offPeakRate: offPeak,
      peakRate: peak,
      peakStart: Number(peakStart ?? 17),
      peakEnd: Number(peakEnd ?? 22),
      archived: false
    });
    const state = await getHydratedState();
    res.status(201).json({ turf: turf.toObject(), state });
  } catch (err) {
    next(err);
  }
});

router.put('/turfs/:id', async (req, res, next) => {
  try {
    const { name, surface, size } = req.body;
    if (!name || !String(name).trim()) {
      return res.status(400).json({ error: 'Turf name is required' });
    }
    const turf = await Turf.findOneAndUpdate(
      { id: req.params.id, archived: { $ne: true } },
      {
        name: String(name).trim(),
        surface: String(surface || '').trim(),
        size: String(size || '').trim()
      },
      { new: true }
    );
    if (!turf) return res.status(404).json({ error: 'Turf not found' });
    const state = await getHydratedState();
    res.json({ turf: turf.toObject(), state });
  } catch (err) {
    next(err);
  }
});

router.delete('/turfs/:id', async (req, res, next) => {
  try {
    const activeCount = await Turf.countDocuments({ archived: { $ne: true } });
    if (activeCount <= 1) {
      return res.status(400).json({ error: 'At least one active pitch must remain' });
    }
    const turf = await Turf.findOneAndUpdate(
      { id: req.params.id },
      { archived: true },
      { new: true }
    );
    if (!turf) return res.status(404).json({ error: 'Turf not found' });
    const state = await getHydratedState();
    res.json({ archivedId: req.params.id, state });
  } catch (err) {
    next(err);
  }
});

router.put('/turfs/:id/pricing', async (req, res, next) => {
  try {
    const offPeak = Number(req.body.offPeakRate);
    const peak = Number(req.body.peakRate);
    const start = Number(req.body.peakStart);
    const end = Number(req.body.peakEnd);
    const { taxPercent } = req.body;
    if (taxPercent != null && (!Number.isFinite(taxPercent) || taxPercent < 0 || taxPercent > 100)) {
      return res.status(400).json({ error: 'Tax must be a percentage from 0 to 100.' });
    }

    if (!Number.isFinite(offPeak) || offPeak <= 0 || !Number.isFinite(peak) || peak <= 0) {
      return res.status(400).json({ error: 'Off-peak and peak rates must be greater than 0' });
    }
    if (peak < offPeak) {
      return res.status(400).json({ error: 'Peak rate must be greater than or equal to off-peak rate' });
    }
    if (!Number.isInteger(start) || !Number.isInteger(end) || start < 0 || end > 23 || start > end) {
      return res.status(400).json({ error: 'Peak hours must be integers in 0–23 with start <= end' });
    }

    const turf = await Turf.findOneAndUpdate(
      { id: req.params.id, archived: { $ne: true } },
      {
        offPeakRate: offPeak,
        peakRate: peak,
        peakStart: start,
        ...(taxPercent !== undefined && { taxPercent }),
        peakEnd: end
      },
      { new: true }
    );
    if (!turf) return res.status(404).json({ error: 'Turf not found' });

    const state = await getHydratedState();
    res.json({ turf: turf.toObject(), state });
  } catch (err) {
    next(err);
  }
});

router.put('/rules', async (req, res, next) => {
  try {
    const { fullRefundHours, partialRefundHours, partialRefundPercent, rainPolicy, rainAutoRefund } =
      req.body;
    const config = await PlatformConfig.findOne({ key: 'default' });
    config.rules = {
      fullRefundHours: Number(fullRefundHours),
      partialRefundHours: Number(partialRefundHours),
      partialRefundPercent: Number(partialRefundPercent),
      rainPolicy,
      rainAutoRefund: Boolean(rainAutoRefund)
    };
    await config.save();

    const state = await getHydratedState();
    res.json({ rules: config.rules, state });
  } catch (err) {
    next(err);
  }
});

router.post('/slots/override', async (req, res, next) => {
  try {
    const { turfId, date, hour, mode } = req.body;
    const result = await applySlotOverride(turfId, date, hour, mode);
    const state = await getHydratedState();
    res.json({ ...result, state });
  } catch (err) {
    next(err);
  }
});

router.post('/rain-window', async (req, res, next) => {
  try {
    const { turfId, date, startHour, endHour } = req.body;
    let totalRefunded = 0;
    const start = Number(startHour);
    const end = Math.max(start, Number(endHour));

    for (let h = start; h <= end; h++) {
      const resSlot = await applySlotOverride(turfId, date, h, 'rain_affected');
      totalRefunded += resSlot.refundedCount;
    }

    const state = await getHydratedState();
    res.json({ refundedCount: totalRefunded, state });
  } catch (err) {
    next(err);
  }
});

const Tournament = require('../models/Tournament');

router.get('/bulk-slot-requests', async (req, res, next) => {
  try {
    const tournament = await Tournament.findOne({});
    res.json({ requests: tournament?.bulkSlotRequests || [] });
  } catch (err) {
    next(err);
  }
});

router.patch('/bulk-slot-requests/:requestId', async (req, res, next) => {
  try {
    const { status } = req.body;
    if (!['approved', 'rejected'].includes(status)) {
      return res.status(400).json({ error: 'status must be "approved" or "rejected".' });
    }

    const tournament = await Tournament.findOne({});
    if (!tournament) return res.status(404).json({ error: 'Tournament not found' });

    const reqDoc = tournament.bulkSlotRequests.id(req.params.requestId);
    if (!reqDoc) return res.status(404).json({ error: 'Bulk slot request not found' });
    if (reqDoc.status !== 'pending') {
      return res.status(409).json({ error: `Request has already been ${reqDoc.status}.` });
    }

    if (status === 'approved') {
      for (const s of reqDoc.slots) {
        const conflict = await Booking.findOne({
          turfId: reqDoc.turfId,
          date: s.date,
          hour: s.hour,
          status: { $ne: 'cancelled' }
        });
        if (conflict) {
          return res.status(409).json({
            error: `Cannot approve: slot ${s.date} at ${s.hour}:00 conflicts with an existing confirmed booking.`
          });
        }
      }

      for (const s of reqDoc.slots) {
        await Booking.create({
          id: `BK-BLK-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
          turfId: reqDoc.turfId,
          date: s.date,
          hour: s.hour,
          teamName: tournament.name || 'Tournament Bulk Slot',
          userEmail: req.user?.email || 'owner@turfarena.local',
          status: 'confirmed',
          paymentMode: 'tournament',
          totalAmount: 0
        });
      }
    }

    reqDoc.status = status;
    reqDoc.decidedBy = req.user?.email || 'owner';
    reqDoc.decidedAt = new Date();
    await tournament.save();

    const state = await getHydratedState();
    res.json({ request: reqDoc, state });
  } catch (err) {
    next(err);
  }
});

module.exports = router;

// Express router for the /api/m2 mount (M2-F04: Weekend & Holiday Surge Pricing).
const express = require('express');
const SurgeRule = require('../../models/m2/SurgeRule');
const Turf = require('../../models/Turf');
const { authMiddleware, requireRole } = require('../../middleware/auth');
const { getSlotPrice, isPeakHour } = require('../../utils/slotPricing');
const { validTurfId, validDate } = require('../../utils/availability');

const router = express.Router();

function resolveSurgeForDate(date, rule) {
  if (!rule || rule.enabled === false || !validDate(date)) {
    return { surgePct: 0, reason: 'none' };
  }
  const holiday = (rule.holidays || []).find((h) => h.date === date);
  if (holiday) {
    return {
      surgePct: Number(rule.holidayPct || 0),
      reason: 'holiday',
      label: holiday.label || 'Public Holiday'
    };
  }
  const day = new Date(`${date}T00:00:00Z`).getUTCDay();
  if (day === 6) {
    return { surgePct: Number(rule.saturdayPct || 0), reason: 'saturday', label: 'Saturday Surge' };
  }
  if (day === 0) {
    return { surgePct: Number(rule.sundayPct || 0), reason: 'sunday', label: 'Sunday Surge' };
  }
  return { surgePct: 0, reason: 'weekday', label: 'Standard Rate' };
}

function computeSurgeQuote(turf, date, hour, rule) {
  const basePrice = getSlotPrice(turf, hour);
  const surge = resolveSurgeForDate(date, rule);
  const surgeAmount = Math.round((basePrice * surge.surgePct) / 100);
  return {
    turfId: turf.id,
    date,
    hour,
    isPeak: isPeakHour(turf, hour),
    basePrice,
    surgePct: surge.surgePct,
    surgeAmount,
    finalPrice: basePrice + surgeAmount,
    surgeReason: surge.reason,
    surgeLabel: surge.label || ''
  };
}

async function getOrCreateRule() {
  let doc = await SurgeRule.findOne({ key: 'default' }).lean();
  if (!doc) {
    doc = (await SurgeRule.create({ key: 'default' })).toObject();
  }
  return doc;
}

router.get('/surge-rules', authMiddleware, requireRole('owner'), async (req, res, next) => {
  try {
    const rule = await getOrCreateRule();
    res.json({ rule });
  } catch (err) {
    next(err);
  }
});

router.put('/surge-rules', authMiddleware, requireRole('owner'), async (req, res, next) => {
  try {
    const { enabled, saturdayPct, sundayPct, holidayPct, holidays } = req.body || {};

    const pctFields = { saturdayPct, sundayPct, holidayPct };
    for (const [field, val] of Object.entries(pctFields)) {
      if (val !== undefined) {
        const num = Number(val);
        if (!Number.isFinite(num) || num < 0 || num > 100) {
          return res.status(400).json({ error: `${field} must be between 0 and 100.` });
        }
      }
    }

    let cleanedHolidays;
    if (holidays !== undefined) {
      if (!Array.isArray(holidays)) {
        return res.status(400).json({ error: 'holidays must be an array.' });
      }
      const seen = new Set();
      cleanedHolidays = [];
      for (const item of holidays) {
        const date = typeof item === 'string' ? item.trim() : String(item?.date || '').trim();
        if (!validDate(date)) {
          return res.status(400).json({ error: `Invalid holiday date: ${date || 'empty'}` });
        }
        if (seen.has(date)) continue;
        seen.add(date);
        const label = typeof item === 'object' && item?.label ? String(item.label).trim().slice(0, 60) : 'Public Holiday';
        cleanedHolidays.push({ date, label: label || 'Public Holiday' });
      }
      cleanedHolidays.sort((a, b) => a.date.localeCompare(b.date));
    }

    const update = { updatedBy: req.user.name };
    if (enabled !== undefined) update.enabled = Boolean(enabled);
    if (saturdayPct !== undefined) update.saturdayPct = Number(saturdayPct);
    if (sundayPct !== undefined) update.sundayPct = Number(sundayPct);
    if (holidayPct !== undefined) update.holidayPct = Number(holidayPct);
    if (cleanedHolidays !== undefined) update.holidays = cleanedHolidays;

    const rule = await SurgeRule.findOneAndUpdate(
      { key: 'default' },
      { $set: update },
      { upsert: true, new: true, runValidators: true }
    ).lean();

    res.json({ rule });
  } catch (err) {
    next(err);
  }
});

router.get('/surge-rules/quote', authMiddleware, async (req, res, next) => {
  try {
    const { turfId = 'turf-a', date, hour = '18' } = req.query;
    if (!validTurfId(turfId)) return res.status(400).json({ error: 'Invalid turfId.' });
    if (!validDate(date)) return res.status(400).json({ error: 'Valid YYYY-MM-DD date is required.' });
    const h = Number(hour);
    if (!Number.isInteger(h) || h < 0 || h > 23) {
      return res.status(400).json({ error: 'hour must be an integer between 0 and 23.' });
    }

    const [turf, rule] = await Promise.all([
      Turf.findOne({ id: turfId, archived: { $ne: true } }).lean(),
      getOrCreateRule()
    ]);
    if (!turf) return res.status(404).json({ error: 'Turf not found.' });

    res.json(computeSurgeQuote(turf, date, h, rule));
  } catch (err) {
    next(err);
  }
});

module.exports = router;
module.exports.resolveSurgeForDate = resolveSurgeForDate;
module.exports.computeSurgeQuote = computeSurgeQuote;

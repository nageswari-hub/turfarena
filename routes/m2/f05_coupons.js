// Express router for the /api/m2 mount (M2-F05: Promo Coupon & Early-Bird Discount Codes).
const express = require('express');
const Coupon = require('../../models/m2/Coupon');
const { authMiddleware, requireRole } = require('../../middleware/auth');
const { validDate } = require('../../utils/availability');

const router = express.Router();

function isExpired(validUntil, refDate = new Date().toISOString().slice(0, 10)) {
  return String(validUntil || '') < refDate;
}

router.get('/coupons', authMiddleware, requireRole('owner'), async (req, res, next) => {
  try {
    const coupons = await Coupon.find({}).sort({ createdAt: -1 }).lean();
    res.json({ coupons });
  } catch (err) {
    next(err);
  }
});

router.post('/coupons', authMiddleware, requireRole('owner'), async (req, res, next) => {
  try {
    const code = String(req.body?.code || '').trim().toUpperCase();
    const discountPct = Number(req.body?.discountPct);
    const validUntil = String(req.body?.validUntil || '').trim();
    const offPeakOnly = Boolean(req.body?.offPeakOnly);

    if (!/^[A-Z0-9_-]{3,24}$/.test(code)) {
      return res.status(400).json({ error: 'Code must be 3–24 alphanumeric/dash/underscore characters.' });
    }
    if (!Number.isFinite(discountPct) || discountPct < 1 || discountPct > 90) {
      return res.status(400).json({ error: 'Discount must be between 1% and 90%.' });
    }
    if (!validDate(validUntil)) {
      return res.status(400).json({ error: 'Valid YYYY-MM-DD expiry date is required.' });
    }

    const coupon = await Coupon.create({
      code,
      discountPct,
      validUntil,
      offPeakOnly,
      active: req.body?.active !== false,
      createdBy: req.user.name
    });

    res.status(201).json({ coupon: coupon.toObject() });
  } catch (err) {
    if (err.code === 11000) {
      return res.status(409).json({ error: 'Coupon code already exists.' });
    }
    next(err);
  }
});

router.patch('/coupons/:id', authMiddleware, requireRole('owner'), async (req, res, next) => {
  try {
    const updates = {};
    if (req.body?.active !== undefined) updates.active = Boolean(req.body.active);
    if (req.body?.offPeakOnly !== undefined) updates.offPeakOnly = Boolean(req.body.offPeakOnly);
    if (req.body?.discountPct !== undefined) {
      const pct = Number(req.body.discountPct);
      if (!Number.isFinite(pct) || pct < 1 || pct > 90) {
        return res.status(400).json({ error: 'Discount must be between 1% and 90%.' });
      }
      updates.discountPct = pct;
    }
    if (req.body?.validUntil !== undefined) {
      const validUntil = String(req.body.validUntil).trim();
      if (!validDate(validUntil)) return res.status(400).json({ error: 'Invalid YYYY-MM-DD date.' });
      updates.validUntil = validUntil;
    }

    const coupon = await Coupon.findByIdAndUpdate(
      req.params.id,
      { $set: updates },
      { new: true, runValidators: true }
    ).lean();
    if (!coupon) return res.status(404).json({ error: 'Coupon not found.' });
    res.json({ coupon });
  } catch (err) {
    next(err);
  }
});

router.delete('/coupons/:id', authMiddleware, requireRole('owner'), async (req, res, next) => {
  try {
    const deleted = await Coupon.findByIdAndDelete(req.params.id).lean();
    if (!deleted) return res.status(404).json({ error: 'Coupon not found.' });
    res.json({ deletedId: req.params.id });
  } catch (err) {
    next(err);
  }
});

router.post('/coupons/validate', authMiddleware, async (req, res, next) => {
  try {
    const code = String(req.body?.code || '').trim().toUpperCase();
    const amount = Number(req.body?.amount || 0);
    const isPeak = Boolean(req.body?.isPeak);
    if (!code) return res.status(400).json({ valid: false, error: 'Coupon code is required.' });

    const coupon = await Coupon.findOne({ code }).lean();
    if (!coupon || !coupon.active) {
      return res.status(404).json({ valid: false, error: 'Coupon is invalid or inactive.' });
    }
    if (isExpired(coupon.validUntil)) {
      return res.status(400).json({ valid: false, error: `Coupon expired on ${coupon.validUntil}.` });
    }
    if (coupon.offPeakOnly && isPeak) {
      return res.status(400).json({ valid: false, error: 'Coupon applies to off-peak slots only.' });
    }

    const discountAmount = Math.round((Math.max(0, amount) * coupon.discountPct) / 100);
    res.json({
      valid: true,
      code: coupon.code,
      discountPct: coupon.discountPct,
      offPeakOnly: coupon.offPeakOnly,
      validUntil: coupon.validUntil,
      discountAmount,
      finalAmount: Math.max(0, amount - discountAmount)
    });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
module.exports.isExpired = isExpired;

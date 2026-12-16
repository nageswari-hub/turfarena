// Express router for the /api/m2 mount (M2-F17: Equipment Add-On Inventory).
const express = require('express');
const Addon = require('../../models/m2/Addon');
const { authMiddleware, requireRole } = require('../../middleware/auth');
const { validTurfId } = require('../../utils/availability');

const router = express.Router();

router.get('/addons', authMiddleware, async (req, res, next) => {
  try {
    const filter = {};
    if (req.query.turfId) {
      filter.$or = [{ turfId: String(req.query.turfId) }, { turfId: 'all' }];
    }
    const addons = await Addon.find(filter).sort({ createdAt: -1 }).lean();
    res.json({ addons });
  } catch (err) {
    next(err);
  }
});

router.post('/addons', authMiddleware, requireRole('owner'), async (req, res, next) => {
  try {
    const name = String(req.body?.name || '').trim().slice(0, 80);
    const pricePerSlot = Number(req.body?.pricePerSlot);
    const stockQty = Number(req.body?.stockQty ?? 0);
    const turfId = String(req.body?.turfId || 'all').trim();

    if (!name) return res.status(400).json({ error: 'Add-on name is required.' });
    if (!Number.isFinite(pricePerSlot) || pricePerSlot < 0) {
      return res.status(400).json({ error: 'pricePerSlot must be 0 or greater.' });
    }
    if (!Number.isInteger(stockQty) || stockQty < 0) {
      return res.status(400).json({ error: 'stockQty must be a non-negative integer.' });
    }
    if (turfId !== 'all' && !validTurfId(turfId)) {
      return res.status(400).json({ error: 'Invalid turfId.' });
    }

    const addon = await Addon.create({
      name,
      pricePerSlot,
      stockQty,
      turfId,
      active: req.body?.active !== false,
      createdBy: req.user.name
    });

    res.status(201).json({ addon: addon.toObject() });
  } catch (err) {
    next(err);
  }
});

router.patch('/addons/:id', authMiddleware, requireRole('owner'), async (req, res, next) => {
  try {
    const updates = {};
    if (req.body?.name !== undefined) {
      const name = String(req.body.name).trim().slice(0, 80);
      if (!name) return res.status(400).json({ error: 'Add-on name cannot be empty.' });
      updates.name = name;
    }
    if (req.body?.pricePerSlot !== undefined) {
      const p = Number(req.body.pricePerSlot);
      if (!Number.isFinite(p) || p < 0) return res.status(400).json({ error: 'Invalid pricePerSlot.' });
      updates.pricePerSlot = p;
    }
    if (req.body?.stockQty !== undefined) {
      const q = Number(req.body.stockQty);
      if (!Number.isInteger(q) || q < 0) return res.status(400).json({ error: 'stockQty must be an integer >= 0.' });
      updates.stockQty = q;
    }
    if (req.body?.active !== undefined) updates.active = Boolean(req.body.active);
    if (req.body?.turfId !== undefined) {
      const t = String(req.body.turfId).trim();
      if (t !== 'all' && !validTurfId(t)) return res.status(400).json({ error: 'Invalid turfId.' });
      updates.turfId = t;
    }

    const addon = await Addon.findByIdAndUpdate(
      req.params.id,
      { $set: updates },
      { new: true, runValidators: true }
    ).lean();
    if (!addon) return res.status(404).json({ error: 'Add-on not found.' });
    res.json({ addon });
  } catch (err) {
    next(err);
  }
});

router.delete('/addons/:id', authMiddleware, requireRole('owner'), async (req, res, next) => {
  try {
    const deleted = await Addon.findByIdAndDelete(req.params.id).lean();
    if (!deleted) return res.status(404).json({ error: 'Add-on not found.' });
    res.json({ deletedId: req.params.id });
  } catch (err) {
    next(err);
  }
});

module.exports = router;

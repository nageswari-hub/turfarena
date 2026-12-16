// Express router for the /api/m2 mount (M2-F11: Rain-Refund Policy Mode Cards).
const express = require('express');
const PlatformConfig = require('../../models/PlatformConfig');
const { authMiddleware, requireRole } = require('../../middleware/auth');
const { getHydratedState } = require('../../utils/seed');

const router = express.Router();

const ALLOWED_MODES = ['wallet_100', 'original_100', 'reschedule_bonus'];

router.get('/rain-policy', authMiddleware, requireRole('owner'), async (req, res, next) => {
  try {
    const config = await PlatformConfig.findOne({ key: 'default' }).lean();
    res.json({
      rainPolicy: config?.rules?.rainPolicy || 'wallet_100',
      rainAutoRefund: config?.rules?.rainAutoRefund !== false,
      rescheduleBonusPct: Number(config?.rules?.rescheduleBonusPct ?? 20)
    });
  } catch (err) {
    next(err);
  }
});

router.put('/rain-policy', authMiddleware, requireRole('owner'), async (req, res, next) => {
  try {
    const rainPolicy = String(req.body?.rainPolicy || '').trim();
    if (!ALLOWED_MODES.includes(rainPolicy)) {
      return res.status(400).json({
        error: `Invalid rainPolicy. Allowed modes: ${ALLOWED_MODES.join(', ')}.`
      });
    }

    const rainAutoRefund = req.body?.rainAutoRefund !== false;
    const bonusPct = req.body?.rescheduleBonusPct !== undefined ? Number(req.body.rescheduleBonusPct) : 20;
    if (!Number.isFinite(bonusPct) || bonusPct < 0 || bonusPct > 50) {
      return res.status(400).json({ error: 'rescheduleBonusPct must be between 0 and 50.' });
    }

    // Use collection update so reschedule_bonus persists in PlatformConfig without modifying shared model files.
    await PlatformConfig.collection.updateOne(
      { key: 'default' },
      {
        $set: {
          'rules.rainPolicy': rainPolicy,
          'rules.rainAutoRefund': rainAutoRefund,
          'rules.rescheduleBonusPct': bonusPct
        }
      },
      { upsert: true }
    );

    const updated = await PlatformConfig.findOne({ key: 'default' }).lean();
    const state = await getHydratedState();
    res.json({
      rainPolicy: updated?.rules?.rainPolicy || rainPolicy,
      rainAutoRefund: updated?.rules?.rainAutoRefund !== false,
      rescheduleBonusPct: Number(updated?.rules?.rescheduleBonusPct ?? bonusPct),
      state
    });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
module.exports.ALLOWED_MODES = ALLOWED_MODES;

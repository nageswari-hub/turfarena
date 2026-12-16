// Express router for the /api/m2 mount (M2-F09: Cancellation Tier Policy Timeline).
const express = require('express');
const PlatformConfig = require('../../models/PlatformConfig');
const { authMiddleware, requireRole } = require('../../middleware/auth');
const { getHydratedState } = require('../../utils/seed');

const router = express.Router();

function validateCancelTiers({ fullRefundHours, partialRefundHours, partialRefundPercent }) {
  const fullH = Number(fullRefundHours);
  const partialH = Number(partialRefundHours);
  const partialPct = Number(partialRefundPercent);

  if (!Number.isFinite(fullH) || fullH < 1 || fullH > 168) {
    return { error: 'fullRefundHours must be between 1 and 168 hours.' };
  }
  if (!Number.isFinite(partialH) || partialH < 0 || partialH > 168) {
    return { error: 'partialRefundHours must be between 0 and 168 hours.' };
  }
  if (fullH <= partialH) {
    return { error: 'fullRefundHours must be strictly greater than partialRefundHours.' };
  }
  if (!Number.isFinite(partialPct) || partialPct < 0 || partialPct > 100) {
    return { error: 'partialRefundPercent must be between 0 and 100.' };
  }
  return { fullH, partialH, partialPct };
}

router.get('/cancel-policy', authMiddleware, requireRole('owner'), async (req, res, next) => {
  try {
    const config = await PlatformConfig.findOne({ key: 'default' }).lean();
    res.json({ rules: config?.rules || { fullRefundHours: 24, partialRefundHours: 6, partialRefundPercent: 50 } });
  } catch (err) {
    next(err);
  }
});

router.put('/cancel-policy', authMiddleware, requireRole('owner'), async (req, res, next) => {
  try {
    const check = validateCancelTiers(req.body || {});
    if (check.error) {
      return res.status(400).json({ error: check.error });
    }

    const config = await PlatformConfig.findOneAndUpdate(
      { key: 'default' },
      {
        $set: {
          'rules.fullRefundHours': check.fullH,
          'rules.partialRefundHours': check.partialH,
          'rules.partialRefundPercent': check.partialPct
        }
      },
      { upsert: true, new: true }
    ).lean();

    const state = await getHydratedState();
    res.json({ rules: config.rules, state });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
module.exports.validateCancelTiers = validateCancelTiers;

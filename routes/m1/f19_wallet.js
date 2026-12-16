// Mounted at /api/m1 alongside the other M1 routers.
const router = require('express').Router();
const { authMiddleware } = require('../../middleware/auth');
const User = require('../../models/User');
const WalletTransaction = require('../../models/m1/WalletTransaction');

router.get('/wallet', authMiddleware, async (req, res, next) => {
  res.set('Cache-Control', 'private, no-store');
  const { type = 'all' } = req.query;
  if (typeof type !== 'string' || !['all', 'credit', 'debit'].includes(type.toLowerCase())) {
    return res.status(400).json({ error: 'Choose All, Credit or Debit.' });
  }
  const userId = req.user._id;
  const filter = { userId };
  if (type.toLowerCase() !== 'all') filter.type = type.toLowerCase();
  try {
    // F18 uses the personal balance on the user document, not PlatformConfig.
    const user = await User.collection.findOne({ _id: userId }, { projection: { walletBalance: 1 } });
    if (!Number.isFinite(user?.walletBalance)) {
      return res.status(503).json({ error: 'Your personal wallet balance is unavailable.' });
    }
    const transactions = await WalletTransaction.find(filter)
      .select('type amount bookingId reason balanceAfter timestamp')
      .sort({ timestamp: -1, _id: -1 }).lean();
    res.json({ walletBalance: user.walletBalance, currency: 'INR', transactions });
  } catch (err) {
    next(err);
  }
});

module.exports = router;

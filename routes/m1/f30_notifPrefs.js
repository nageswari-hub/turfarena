// Mounted at /api/m1 alongside the other M1 routers.
const router = require('express').Router();
const { authMiddleware } = require('../../middleware/auth');
const User = require('../../models/User');
const Notification = require('../../models/m1/Notification');

const categories = ['split_payment', 'rain_refund', 'match_kickoff'];
const projection = { notificationPreferences: 1, _id: 0 };

async function respond(res, userId, user) {
  if (!user) return res.status(404).json({ error: 'User not found.' });
  const preferences = {};
  for (const key of categories) {
    const value = user.notificationPreferences?.[key];
    preferences[key] = typeof value === 'boolean' ? value : true;
  }
  const unreadCount = await Notification.countDocuments({ userId, isRead: false });
  res.set('Cache-Control', 'private, no-store').json({ preferences, unreadCount });
}

router.get('/preferences', authMiddleware, async (req, res, next) => {
  try {
    const userId = req.user._id;
    const user = await User.collection.findOne({ _id: userId }, { projection });
    await respond(res, userId, user);
  } catch (err) {
    next(err);
  }
});

router.put('/preferences', authMiddleware, async (req, res, next) => {
  const entries = Object.entries(req.body || {});
  if (!entries.length || entries.some(([key, value]) =>
    !categories.includes(key) || typeof value !== 'boolean')) {
    return res.status(400).json({ error: 'Provide only supported notification categories with true or false values.' });
  }
  try {
    const userId = req.user._id;
    // The shared User schema does not declare these paths. Restrict native
    // updates to the validated leaves so partial saves preserve other settings.
    const changes = Object.fromEntries(entries.map(([key, value]) =>
      ['notificationPreferences.' + key, value]));
    const user = await User.collection.findOneAndUpdate(
      { _id: userId }, { $set: changes },
      { projection, returnDocument: 'after', includeResultMetadata: false }
    );
    await respond(res, userId, user);
  } catch (err) {
    next(err);
  }
});

router.patch('/notifications/read-all', authMiddleware, async (req, res, next) => {
  try {
    const userId = req.user._id;
    await Notification.updateMany({ userId, isRead: false }, { $set: { isRead: true } });
    const user = await User.collection.findOne({ _id: userId }, { projection });
    await respond(res, userId, user);
  } catch (err) {
    next(err);
  }
});

module.exports = router;

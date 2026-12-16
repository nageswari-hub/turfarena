// Mounted at /api/m1 alongside the other M1 routers.
const router = require('express').Router();
const { authMiddleware } = require('../../middleware/auth');
const Notification = require('../../models/m1/Notification');

router.get('/notifications', authMiddleware, async (req, res, next) => {
  try {
    const notifications = await Notification.find({ userId: req.user._id })
      .select('type title message isRead referenceId createdAt')
      .sort({ createdAt: -1, _id: -1 })
      .lean();
    const unreadCount = notifications.reduce((count, item) => count + (item.isRead ? 0 : 1), 0);
    res.set('Cache-Control', 'private, no-store').json({ notifications, unreadCount });
  } catch (err) {
    next(err);
  }
});

module.exports = router;

const mongoose = require('mongoose');

const notificationSchema = new mongoose.Schema({
  userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  type: {
    type: String,
    enum: ['split_payment', 'rain_refund', 'match_kickoff'],
    required: true
  },
  title: { type: String, required: true, trim: true },
  message: { type: String, required: true, trim: true },
  isRead: { type: Boolean, required: true, default: false },
  referenceId: { type: String, trim: true },
  createdAt: { type: Date, required: true, default: Date.now, immutable: true }
});

notificationSchema.index({ userId: 1, createdAt: -1, _id: -1 });

module.exports = mongoose.model('Notification', notificationSchema);

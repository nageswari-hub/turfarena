const mongoose = require('mongoose');

const rainEventSchema = new mongoose.Schema(
  {
    turfId: { type: String, required: true, index: true },
    date: { type: String, required: true, index: true },
    startHour: { type: Number, required: true, min: 0, max: 23 },
    endHour: { type: Number, required: true, min: 0, max: 23 },
    reason: { type: String, default: 'Heavy rain / waterlogged pitch', maxlength: 140 },
    policyApplied: { type: String, default: 'wallet_100' },
    affectedBookingsCount: { type: Number, default: 0 },
    totalRefunded: { type: Number, default: 0 },
    status: { type: String, enum: ['active', 'cleared'], default: 'active' },
    triggeredBy: { type: String, default: '' },
    clearedBy: { type: String, default: '' },
    clearedAt: { type: Date, default: null }
  },
  { timestamps: true }
);

module.exports = mongoose.models.M2RainEvent || mongoose.model('M2RainEvent', rainEventSchema);

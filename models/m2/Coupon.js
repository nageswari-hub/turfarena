const mongoose = require('mongoose');

const couponSchema = new mongoose.Schema(
  {
    code: {
      type: String,
      required: true,
      unique: true,
      uppercase: true,
      trim: true,
      match: /^[A-Z0-9_-]{3,24}$/
    },
    discountPct: { type: Number, required: true, min: 1, max: 90 },
    validUntil: { type: String, required: true, match: /^\d{4}-\d{2}-\d{2}$/ },
    offPeakOnly: { type: Boolean, default: false },
    active: { type: Boolean, default: true },
    usageCount: { type: Number, default: 0, min: 0 },
    createdBy: { type: String, default: '' }
  },
  { timestamps: true }
);

module.exports = mongoose.models.M2Coupon || mongoose.model('M2Coupon', couponSchema);

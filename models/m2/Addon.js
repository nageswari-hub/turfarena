const mongoose = require('mongoose');

const addonSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 80 },
    pricePerSlot: { type: Number, required: true, min: 0 },
    stockQty: { type: Number, required: true, min: 0, default: 0 },
    turfId: { type: String, default: 'all', trim: true },
    active: { type: Boolean, default: true },
    createdBy: { type: String, default: '' }
  },
  { timestamps: true }
);

addonSchema.index({ turfId: 1, name: 1 });

module.exports = mongoose.models.M2Addon || mongoose.model('M2Addon', addonSchema);

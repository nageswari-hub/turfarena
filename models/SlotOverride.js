const mongoose = require('mongoose');

const slotOverrideSchema = new mongoose.Schema(
  {
    key: { type: String, required: true, unique: true },
    turfId: { type: String, required: true, index: true },
    date: { type: String, required: true, index: true },
    hour: { type: Number, required: true },
    status: { type: String, enum: ['maintenance', 'rain_affected'], required: true },
    note: { type: String, default: '' }
  },
  { timestamps: true }
);

module.exports = mongoose.model('SlotOverride', slotOverrideSchema);

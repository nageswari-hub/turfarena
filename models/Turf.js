const mongoose = require('mongoose');

const turfSchema = new mongoose.Schema(
  {
    id: { type: String, required: true, unique: true },
    name: { type: String, required: true },
    surface: { type: String, required: true },
    size: { type: String, required: true },
    offPeakRate: { type: Number, required: true },
    peakRate: { type: Number, required: true },
    peakStart: { type: Number, required: true },
    peakEnd: { type: Number, required: true },
    archived: { type: Boolean, default: false }
  },
  { timestamps: true }
);

module.exports = mongoose.model('Turf', turfSchema);

const mongoose = require('mongoose');

const turfSchema = new mongoose.Schema(
  {
    id: { type: String, required: true, unique: true },
    name: { type: String, required: true },
    surface: { type: String, required: true },
    size: { type: String, required: true },
    dimensions: { type: String, trim: true, default: '' },
    amenities: [{ type: String, trim: true }],
    parking: { type: Boolean, default: null },
    floodlights: { type: Boolean, default: null },
    offPeakRate: { type: Number, required: true },
    peakRate: { type: Number, required: true },
    taxPercent: { type: Number, min: 0, max: 100 },
    peakStart: { type: Number, required: true },
    peakEnd: { type: Number, required: true },
    archived: { type: Boolean, default: false }
  },
  { timestamps: true }
);

module.exports = mongoose.model('Turf', turfSchema);

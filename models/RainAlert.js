const mongoose = require('mongoose');

const rainAlertSchema = new mongoose.Schema(
  {
    turfId: { type: String, required: true, index: true },
    bookingId: { type: String, required: true, unique: true, index: true },
    measuredRainfallMm: { type: Number, required: true },
    thresholdMm: { type: Number, required: true },
    evaluatedAt: { type: Date, required: true, default: Date.now },
    source: { type: String, required: true, default: 'openweathermap' }
  },
  { timestamps: true }
);

module.exports = mongoose.model('RainAlert', rainAlertSchema);

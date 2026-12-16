const mongoose = require('mongoose');

const reviewSchema = new mongoose.Schema({
  userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  turfId: { type: String, required: true },
  bookingId: { type: String, required: true, unique: true },
  rating: { type: Number, required: true, min: 1, max: 5, validate: Number.isInteger },
  comment: { type: String, trim: true, maxlength: 1000, default: '' },
  createdAt: { type: Date, default: Date.now, immutable: true }
});

reviewSchema.index({ turfId: 1, createdAt: -1, _id: -1 });

module.exports = mongoose.model('Review', reviewSchema);

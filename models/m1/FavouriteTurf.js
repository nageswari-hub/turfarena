const mongoose = require('mongoose');

const favouriteTurfSchema = new mongoose.Schema(
  {
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    turfId: { type: String, required: true, trim: true },
    createdAt: { type: Date, default: Date.now, immutable: true }
  },
  { versionKey: false }
);

favouriteTurfSchema.index({ userId: 1, turfId: 1 }, { unique: true });
favouriteTurfSchema.index({ userId: 1, createdAt: -1 });

module.exports = mongoose.model('FavouriteTurf', favouriteTurfSchema);

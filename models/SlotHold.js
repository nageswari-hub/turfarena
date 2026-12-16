const mongoose = require('mongoose');

const schema = new mongoose.Schema({
  holdId: { type: String, required: true, index: true },
  userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  turfId: { type: String, required: true },
  date: { type: String, required: true },
  hour: { type: Number, required: true, min: 6, max: 23 },
  expiresAt: { type: Date, required: true }
});

schema.index({ turfId: 1, date: 1, hour: 1 }, { unique: true });
schema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

module.exports = mongoose.model('SlotHold', schema);

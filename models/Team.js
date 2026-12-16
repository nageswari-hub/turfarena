const mongoose = require('mongoose');

const teamSchema = new mongoose.Schema({
  name: { type: String, required: true, trim: true, maxlength: 80 },
  captainId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, immutable: true, index: true },
  sport: { type: String, required: true, trim: true, maxlength: 50 },
  members: [{ type: mongoose.Schema.Types.ObjectId, ref: 'User' }]
}, { timestamps: true, optimisticConcurrency: true });

teamSchema.path('members').validate(ids => new Set(ids.map(String)).size === ids.length,
  'A player can only appear once.');

module.exports = mongoose.model('Team', teamSchema);

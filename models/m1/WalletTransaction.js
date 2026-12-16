const mongoose = require('mongoose');

const schema = new mongoose.Schema({
  userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, immutable: true },
  type: { type: String, enum: ['credit', 'debit'], required: true, immutable: true },
  amount: { type: Number, required: true, immutable: true, validate: n => Number.isFinite(n) && n > 0 },
  bookingId: { type: String, trim: true, immutable: true },
  reason: { type: String, required: true, trim: true, immutable: true },
  balanceAfter: { type: Number, required: true, immutable: true, validate: Number.isFinite },
  timestamp: { type: Date, default: Date.now, required: true, immutable: true }
}, { versionKey: false, strict: 'throw' });

schema.index({ userId: 1, timestamp: -1, _id: -1 });
schema.index({ userId: 1, type: 1, timestamp: -1, _id: -1 });

function rejectMutation() {
  throw new Error('Wallet transactions are append-only.');
}

schema.pre('save', function () {
  if (!this.isNew) rejectMutation();
});
schema.pre(['updateOne', 'updateMany', 'replaceOne', 'findOneAndUpdate',
  'findOneAndReplace', 'findOneAndDelete', 'deleteOne', 'deleteMany'], rejectMutation);
schema.pre('deleteOne', { document: true, query: false }, rejectMutation);
schema.pre('bulkWrite', function (next, operations) {
  if (operations.some(operation => !operation.insertOne)) rejectMutation();
  next();
});

module.exports = mongoose.model('WalletTransaction', schema);

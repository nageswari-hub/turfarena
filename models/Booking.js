const mongoose = require('mongoose');

const teammateSchema = new mongoose.Schema(
  {
    name: { type: String, required: true },
    paid: { type: Boolean, default: false },
    amount: { type: Number, required: true }
  },
  { _id: false }
);

const paymentTransactionSchema = new mongoose.Schema(
  {
    transactionRef: { type: String, required: true },
    status: { type: String, enum: ['success', 'failed', 'pending'], required: true },
    amount: { type: Number, required: true },
    payerName: { type: String, default: '' },
    createdAt: { type: Date, default: Date.now }
  },
  { _id: false }
);

const splitReminderSchema = new mongoose.Schema(
  {
    recipientName: { type: String, required: true },
    reminderType: { type: String, default: 'in_app' },
    sentBy: { type: String, default: '' },
    createdAt: { type: Date, default: Date.now }
  },
  { _id: false }
);

const bookingSchema = new mongoose.Schema(
  {
    id: { type: String, required: true, unique: true },
    turfId: { type: String, required: true, index: true },
    date: { type: String, required: true, index: true },
    hour: { type: Number, required: true },
    teamName: { type: String, required: true },
    captainName: { type: String, required: true },
    amount: { type: Number, required: true },
    isPeak: { type: Boolean, default: false },
    paymentMode: { type: String, enum: ['full', 'split'], default: 'full' },
    status: {
      type: String,
      enum: ['confirmed', 'split_pending', 'cancelled', 'rain_refunded'],
      default: 'confirmed'
    },
    splitTotalShares: { type: Number, default: 1 },
    splitPaidShares: { type: Number, default: 1 },
    splitLink: { type: String, default: '' },
    teammates: [teammateSchema],
    pricingBreakdown: {
      baseAmount: { type: Number },
      platformFee: { type: Number, default: 0 },
      gstAmount: { type: Number, default: 0 },
      totalAmount: { type: Number },
      platformFeePercent: { type: Number, default: 0 },
      gstPercent: { type: Number, default: 0 }
    },
    paymentTransactions: [paymentTransactionSchema],
    splitReminders: [splitReminderSchema],
    refundAmount: { type: Number, default: 0 },
    refundNote: { type: String, default: '' }
  },
  { timestamps: true }
);

module.exports = mongoose.model('Booking', bookingSchema);

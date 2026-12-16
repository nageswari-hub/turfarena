const mongoose = require('mongoose');

const teammateSchema = new mongoose.Schema(
  {
    name: { type: String, required: true },
    paid: { type: Boolean, default: false },
    amount: { type: Number, required: true }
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
    splitToken: { type: String, unique: true, sparse: true, index: true },
    splitLink: { type: String, default: '' },
    teammates: [teammateSchema],
    refundAmount: { type: Number, default: 0 },
    refundNote: { type: String, default: '' }
  },
  { timestamps: true }
);

module.exports = mongoose.model('Booking', bookingSchema);

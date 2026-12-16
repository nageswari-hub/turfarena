const mongoose = require('mongoose');

const walletTxnSchema = new mongoose.Schema(
  {
    id: { type: String, required: true },
    date: { type: String, required: true },
    label: { type: String, required: true },
    amount: { type: Number, required: true }
  },
  { _id: false }
);

const platformConfigSchema = new mongoose.Schema(
  {
    key: { type: String, required: true, unique: true, default: 'default' },
    rules: {
      fullRefundHours: { type: Number, default: 24 },
      partialRefundHours: { type: Number, default: 6 },
      partialRefundPercent: { type: Number, default: 50 },
      rainPolicy: { type: String, enum: ['wallet_100', 'original_100'], default: 'wallet_100' },
      rainAutoRefund: { type: Boolean, default: true },
      platformFeePercent: { type: Number, default: 0, min: 0 },
      gstPercent: { type: Number, default: 0, min: 0 }
    },
    playerProfile: {
      name: { type: String, default: 'Arjun Kapoor' },
      team: { type: String, default: 'Striker FC' },
      walletBalance: { type: Number, default: 1400 },
      walletHistory: [walletTxnSchema]
    }
  },
  { timestamps: true }
);

module.exports = mongoose.model('PlatformConfig', platformConfigSchema);

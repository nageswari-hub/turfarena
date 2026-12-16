const mongoose = require('mongoose');

const holidaySchema = new mongoose.Schema(
  {
    date: {
      type: String,
      required: true,
      match: /^\d{4}-\d{2}-\d{2}$/
    },
    label: { type: String, trim: true, maxlength: 60, default: 'Public Holiday' }
  },
  { _id: false }
);

const surgeRuleSchema = new mongoose.Schema(
  {
    key: { type: String, default: 'default', unique: true },
    enabled: { type: Boolean, default: true },
    saturdayPct: { type: Number, default: 15, min: 0, max: 100 },
    sundayPct: { type: Number, default: 20, min: 0, max: 100 },
    holidayPct: { type: Number, default: 25, min: 0, max: 100 },
    holidays: { type: [holidaySchema], default: [] },
    updatedBy: { type: String, default: '' }
  },
  { timestamps: true }
);

module.exports = mongoose.models.M2SurgeRule || mongoose.model('M2SurgeRule', surgeRuleSchema);

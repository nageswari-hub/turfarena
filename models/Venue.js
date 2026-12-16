const mongoose = require('mongoose');

const venueSchema = new mongoose.Schema(
  {
    key: { type: String, required: true, unique: true, default: 'default' },
    complexName: { type: String, required: true, default: 'TurfArena Sports Complex' },
    ownerName: { type: String, default: 'Vikramaditya Rao' },
    contactPhone: { type: String, default: '+91 98765 43210' },
    contactEmail: { type: String, default: 'owner@turfarena.app' },
    address: { type: String, default: 'Plot 14, Sports Hub Road, Madhapur, Hyderabad' },
    gstin: { type: String, default: '36AABCT1234F1Z5' },
    openHour: { type: Number, min: 0, max: 22, default: 6 },
    closeHour: { type: Number, min: 1, max: 23, default: 23 }
  },
  { timestamps: true }
);

module.exports = mongoose.model('Venue', venueSchema);

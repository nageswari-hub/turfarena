const mongoose = require('mongoose');

const userSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true },
    phone: { type: String, trim: true, default: '', match: /^(?:\+?\d{7,15})?$/ },
    preferredSport: { type: String, trim: true, default: '', maxlength: 50 },
    playingPosition: { type: String, trim: true, default: '', maxlength: 50 },
    email: { type: String, required: true, unique: true, lowercase: true, trim: true },
    passwordHash: { type: String, required: true },
    role: { type: String, enum: ['player', 'captain'], required: true },
    teamName: { type: String, default: '', trim: true }
  },
  { timestamps: true }
);

userSchema.set('toJSON', {
  transform: (doc, ret) => {
    delete ret.passwordHash;
    delete ret.__v;
    return ret;
  }
});

module.exports = mongoose.model('User', userSchema);

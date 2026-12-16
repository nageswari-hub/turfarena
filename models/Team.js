const mongoose = require('mongoose');
const { randomInt } = require('crypto');

const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
function generateCode() {
  return Array.from({ length: 6 }, () => alphabet[randomInt(alphabet.length)]).join('');
}

const teamSchema = new mongoose.Schema({
  name: { type: String, required: true, trim: true, maxlength: 80 },
  captainId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, immutable: true, index: true },
  sport: { type: String, required: true, trim: true, maxlength: 50 },
  inviteCode: {
    type: String, select: false, match: /^[A-Z0-9]{6}$/,
    default: function () { return this.isNew ? generateCode() : undefined; }
  },
  members: [{ type: mongoose.Schema.Types.ObjectId, ref: 'User' }]
}, { timestamps: true, optimisticConcurrency: true });

// Existing teams receive a code when their captain first loads the roster.
teamSchema.index({ inviteCode: 1 }, { unique: true, sparse: true });

teamSchema.methods.saveWithInvite = async function () {
  const Team = this.constructor;
  await Team.init();
  for (let attempt = 0; attempt < 5; attempt++) {
    try {
      if (this.isNew) return await this.save();
      const filter = { _id: this._id, captainId: this.captainId };
      const assigned = await Team.findOneAndUpdate(
        { ...filter, inviteCode: { $exists: false } },
        { $set: { inviteCode: generateCode() } },
        { new: true }
      ).select('+inviteCode');
      return assigned || await Team.findOne(filter).select('+inviteCode');
    } catch (err) {
      if (err.code !== 11000 || !err.keyPattern?.inviteCode) throw err;
      if (this.isNew) this.inviteCode = generateCode();
    }
  }
  throw Object.assign(new Error('Could not generate an invite code. Try again.'), { status: 503 });
};

teamSchema.path('members').validate(ids => new Set(ids.map(String)).size === ids.length,
  'A player can only appear once.');

module.exports = mongoose.model('Team', teamSchema);

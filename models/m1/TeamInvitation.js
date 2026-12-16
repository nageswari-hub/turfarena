const mongoose = require('mongoose');

const INVITATION_STATUSES = ['PENDING', 'ACCEPTED', 'DECLINED', 'CANCELLED'];

const teamInvitationSchema = new mongoose.Schema(
  {
    teamId: { type: mongoose.Schema.Types.ObjectId, ref: 'Team', required: true },
    senderId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    receiverId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    status: {
      type: String,
      enum: INVITATION_STATUSES,
      default: 'PENDING',
      required: true
    },
    respondedAt: { type: Date, default: null },
    createdAt: { type: Date, default: Date.now, immutable: true }
  },
  { versionKey: false }
);

// Prevent duplicate pending invitations for the same team and player.
teamInvitationSchema.index(
  { teamId: 1, receiverId: 1 },
  { unique: true, partialFilterExpression: { status: 'PENDING' } }
);
teamInvitationSchema.index({ receiverId: 1, status: 1, createdAt: -1 });
teamInvitationSchema.index({ senderId: 1, status: 1, createdAt: -1 });

module.exports = mongoose.model('TeamInvitation', teamInvitationSchema);

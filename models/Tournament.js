const mongoose = require('mongoose');

const matchEventSchema = new mongoose.Schema(
  {
    minute: { type: Number, required: true },
    team: { type: String, required: true },
    type: { type: String, required: true },
    detail: { type: String, default: '' },
    deleted: { type: Boolean, default: false },
    deletedBy: { type: String, default: null },
    deletedAt: { type: Date, default: null },
    deleteReason: { type: String, default: '' },
    correctionHistory: [
      {
        _id: false,
        originalEvent: { type: mongoose.Schema.Types.Mixed },
        correctedBy: { type: String, required: true },
        reason: { type: String, required: true },
        timestamp: { type: Date, default: Date.now }
      }
    ]
  }
);

const matchSchema = new mongoose.Schema(
  {
    id: { type: String, required: true },
    round: { type: Number, required: true },
    roundLabel: { type: String, required: true },
    matchNo: { type: Number, required: true },
    teamA: { type: String, required: true },
    teamB: { type: String, required: true },
    scoreA: { type: Number, default: 0 },
    scoreB: { type: Number, default: 0 },
    status: { type: String, enum: ['scheduled', 'live', 'completed'], default: 'scheduled' },
    winner: { type: String, default: '' },
    turfId: { type: String, required: true },
    date: { type: String, required: true },
    hour: { type: Number, required: true },
    nextMatchId: { type: String, default: null },
    nextSlot: { type: String, default: null },
    events: [matchEventSchema]
  },
  { _id: false }
);

const rulebookSchema = new mongoose.Schema(
  {
    halfDuration: { type: Number, required: true, min: 1, max: 180 },
    maxSquadSize: { type: Number, required: true, min: 1, max: 30 },
    scoringType: { type: String, enum: ['goals', 'runs'], required: true }
  },
  { _id: false }
);

const registeredTeamSchema = new mongoose.Schema(
  {
    teamName: { type: String, required: true, trim: true },
    captain: { type: String, required: true, trim: true },
    paidEntry: { type: Boolean, default: false },
    status: {
      type: String,
      enum: ['pending', 'approved', 'rejected'],
      default: 'pending'
    },
    seedRank: {
      type: Number,
      min: 1,
      default: null
    }
  },
  { timestamps: true }
);

const tournamentSchema = new mongoose.Schema(
  {
    id: { type: String, required: true, unique: true },
    name: { type: String, required: true },
    sport: { type: String, required: true },
    format: { type: Number, enum: [4, 8, 16], default: 8 },
    turfId: { type: String, required: true },
    date: { type: String, required: true },
    rulebook: {
      type: rulebookSchema,
      default: () => ({
        halfDuration: 45,
        maxSquadSize: 11,
        scoringType: 'goals'
      })
    },
    teams: [{ type: String }],
    registeredTeams: [registeredTeamSchema],
    matches: [matchSchema]
  },
  { timestamps: true }
);

module.exports = mongoose.model('Tournament', tournamentSchema);
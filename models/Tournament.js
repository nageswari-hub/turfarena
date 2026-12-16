Here is the resolved full code for `models/Tournament.js`, keeping both `clock` (`feat/live-match-clock`) and `scoreHistory` (`main`):

```js
const mongoose = require('mongoose');

const matchEventSchema = new mongoose.Schema(
  {
    minute: { type: Number, required: true },
    team: { type: String, required: true },
    type: { type: String, required: true },
    playerId: { type: String, default: '' },
    outgoingPlayerId: { type: String, default: '' },
    incomingPlayerId: { type: String, default: '' },
    createdBy: { type: String, default: 'admin' },
    timestamp: { type: Date, default: Date.now },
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
    status: { type: String, enum: ['scheduled', 'live', 'first_half', 'half_time', 'second_half', 'completed'], default: 'scheduled' },
    winner: { type: String, default: '' },
    turfId: { type: String, required: true },
    date: { type: String, required: true },
    hour: { type: Number, required: true },
    nextMatchId: { type: String, default: null },
    nextSlot: { type: String, default: null },
    officials: [
      {
        _id: false,
        officialId: { type: String, required: true },
        name: { type: String, required: true },
        role: { type: String, enum: ['Referee', 'Assistant Referee', 'Umpire', 'Scorer'], default: 'Referee' },
        status: { type: String, enum: ['assigned', 'confirmed'], default: 'assigned' }
      }
    ],
    stateHistory: [
      {
        _id: false,
        from: { type: String, required: true },
        to: { type: String, required: true },
        performedBy: { type: String, required: true },
        timestamp: { type: Date, default: Date.now }
      }
    ],
    clock: {
      firstHalfStartedAt: { type: Date, default: null },
      halfTimePausedAt: { type: Date, default: null },
      secondHalfStartedAt: { type: Date, default: null },
      completedAt: { type: Date, default: null },
      accumulatedSeconds: { type: Number, default: 0 }
    },
    scoreHistory: [
      {
        side: { type: String, enum: ['A', 'B'], required: true },
        delta: { type: Number, required: true },
        previousScore: { type: Number, required: true },
        newScore: { type: Number, required: true },
        actionType: { type: String, required: true },
        performedBy: { type: String, required: true },
        undone: { type: Boolean, default: false },
        timestamp: { type: Date, default: Date.now }
      }
    ],
    stage: { type: String, enum: ['group', 'knockout'], default: 'knockout' },
    groupName: { type: String, default: null },
    tieBreaker: {
      type: { type: String, enum: ['penalty_shootout', 'super_over', null], default: null },
      scoreA: { type: Number, default: 0 },
      scoreB: { type: Number, default: 0 },
      wicketsA: { type: Number, default: 0 },
      wicketsB: { type: Number, default: 0 },
      suddenDeath: { type: Boolean, default: false },
      winner: { type: String, default: '' },
      attempts: [
        {
          _id: false,
          round: { type: Number, required: true },
          side: { type: String, enum: ['A', 'B'], required: true },
          outcome: { type: String, required: true },
          runs: { type: Number, default: 0 },
          timestamp: { type: Date, default: Date.now }
        }
      ]
    },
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
    status: { type: String, enum: ['active', 'completed'], default: 'active' },
    champion: { type: String, default: '' },
    completedAt: { type: Date, default: null },
    finalMatchId: { type: String, default: null },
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
    bulkSlotRequests: [
      {
        turfId: { type: String, required: true },
        slots: [
          {
            _id: false,
            date: { type: String, required: true },
            hour: { type: Number, required: true, min: 0, max: 23 }
          }
        ],
        status: { type: String, enum: ['pending', 'approved', 'rejected'], default: 'pending' },
        requestedBy: { type: String, default: 'admin' },
        decidedBy: { type: String, default: null },
        decidedAt: { type: Date, default: null },
        note: { type: String, default: '' }
      }
    ],
    hybridConfig: {
      enabled: { type: Boolean, default: false },
      groupCount: { type: Number, min: 2, max: 4, default: 2 },
      qualifyPerGroup: { type: Number, min: 1, max: 4, default: 2 },
      groups: [
        {
          _id: false,
          name: { type: String, required: true },
          teams: [{ type: String }]
        }
      ],
      qualifiedTeams: [{ type: String }]
    },
    matches: [matchSchema]
  },
  { timestamps: true }
);

module.exports = mongoose.model('Tournament', tournamentSchema);
```
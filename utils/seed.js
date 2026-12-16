const Turf = require('../models/Turf');
const Booking = require('../models/Booking');
const SlotOverride = require('../models/SlotOverride');
const Tournament = require('../models/Tournament');
const PlatformConfig = require('../models/PlatformConfig');
const Venue = require('../models/Venue');

function todayISO(offsetDays = 0) {
  const d = new Date();
  d.setDate(d.getDate() + offsetDays);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function buildSeedPayload() {
  const today = todayISO(0);
  const tomorrow = todayISO(1);

  return {
    turfs: [
      {
        id: 'turf-a',
        name: 'Pitch A — 7v7 FIFA Pro',
        surface: 'FIFA Quality Pro Turf',
        size: '7v7 Football',
        dimensions: '60 × 40 m',
        parking: true,
        floodlights: true,
        amenities: ['Changing rooms', 'Drinking water', 'Showers'],
        offPeakRate: 1400,
        peakRate: 2200,
        peakStart: 17,
        peakEnd: 22
      },
      {
        id: 'turf-b',
        name: 'Pitch B — 5v5 Cage Arena',
        surface: 'High-Density Astro',
        size: '5v5 Football',
        dimensions: '40 × 20 m',
        parking: false,
        floodlights: true,
        amenities: ['Lockers', 'Drinking water'],
        offPeakRate: 1000,
        peakRate: 1600,
        peakStart: 17,
        peakEnd: 22
      },
      {
        id: 'turf-c',
        name: 'Pitch C — Box Cricket Turf',
        surface: 'Dual-Tone ShockPad',
        size: '8v8 Box Cricket',
        dimensions: '30 × 18 m',
        parking: true,
        floodlights: true,
        amenities: ['Practice nets', 'Equipment rental'],
        offPeakRate: 1200,
        peakRate: 1900,
        peakStart: 18,
        peakEnd: 22
      }
    ],
    config: {
      key: 'default',
      rules: {
        fullRefundHours: 24,
        partialRefundHours: 6,
        partialRefundPercent: 50,
        rainPolicy: 'wallet_100',
        rainAutoRefund: true
      },
      playerProfile: {
        name: 'Arjun Kapoor',
        team: 'Striker FC',
        walletBalance: 1400,
        walletHistory: [
          { id: 'TXN-101', date: todayISO(-3), label: 'Rain Refund Credit (Pitch A)', amount: 1400 }
        ]
      }
    },
    venue: {
      key: 'default',
      complexName: 'TurfArena Sports Complex',
      ownerName: 'Vikramaditya Rao',
      contactPhone: '+91 98765 43210',
      contactEmail: 'owner@turfarena.app',
      address: 'Plot 14, Sports Hub Road, Madhapur, Hyderabad',
      gstin: '36AABCT1234F1Z5',
      openHour: 6,
      closeHour: 23
    },
    slotOverrides: [
      {
        key: `turf-b_${today}_14`,
        turfId: 'turf-b',
        date: today,
        hour: 14,
        status: 'maintenance',
        note: 'Infill brushing & floodlight check'
      }
    ],
    bookings: [
      {
        id: 'BK-4081',
        turfId: 'turf-a',
        date: today,
        hour: 19,
        teamName: 'Striker FC',
        captainName: 'Arjun Kapoor',
        amount: 2200,
        isPeak: true,
        paymentMode: 'split',
        status: 'split_pending',
        splitTotalShares: 4,
        splitPaidShares: 2,
        splitLink: 'https://turfarena.app/pay/TA-4081',
        teammates: [
          { name: 'Arjun Kapoor (C)', paid: true, amount: 550 },
          { name: 'Rohan Mehta', paid: true, amount: 550 },
          { name: 'Vikram Nair', paid: false, amount: 550 },
          { name: 'Kabir Sen', paid: false, amount: 550 }
        ],
        refundAmount: 0,
        refundNote: ''
      },
      {
        id: 'BK-4082',
        turfId: 'turf-a',
        date: tomorrow,
        hour: 9,
        teamName: 'Striker FC',
        captainName: 'Arjun Kapoor',
        amount: 1400,
        isPeak: false,
        paymentMode: 'full',
        status: 'confirmed',
        splitTotalShares: 1,
        splitPaidShares: 1,
        splitLink: '',
        teammates: [{ name: 'Arjun Kapoor (C)', paid: true, amount: 1400 }],
        refundAmount: 0,
        refundNote: ''
      },
      {
        id: 'BK-4079',
        turfId: 'turf-b',
        date: today,
        hour: 18,
        teamName: 'Metro Wolves',
        captainName: 'Siddharth Rao',
        amount: 1600,
        isPeak: true,
        paymentMode: 'full',
        status: 'confirmed',
        splitTotalShares: 1,
        splitPaidShares: 1,
        splitLink: '',
        teammates: [{ name: 'Siddharth Rao', paid: true, amount: 1600 }],
        refundAmount: 0,
        refundNote: ''
      },
      {
        id: 'BK-4080',
        turfId: 'turf-c',
        date: today,
        hour: 20,
        teamName: 'Royal Strikers',
        captainName: 'Devansh Joshi',
        amount: 1900,
        isPeak: true,
        paymentMode: 'split',
        status: 'confirmed',
        splitTotalShares: 5,
        splitPaidShares: 5,
        splitLink: 'https://turfarena.app/pay/TA-4080',
        teammates: [
          { name: 'Devansh Joshi', paid: true, amount: 380 },
          { name: 'Ayaan Khan', paid: true, amount: 380 },
          { name: 'Neel Verma', paid: true, amount: 380 },
          { name: 'Pranav Gill', paid: true, amount: 380 },
          { name: 'Harsh Patel', paid: true, amount: 380 }
        ],
        refundAmount: 0,
        refundNote: ''
      }
    ],
    tournament: {
      id: 'TRN-2026-CC',
      name: 'TurfArena Champions Cup 2026',
      sport: '7v7 Football',
      format: 8,
      turfId: 'turf-a',
      date: today,
      teams: [
        'Striker FC',
        'Metro Wolves',
        'Apex United',
        'Thunderbolts',
        'Coastal Rovers',
        'Ironclad 7',
        'Phoenix Kickers',
        'Nova Spartans'
      ],
      matches: [
        {
          id: 'M-QF1',
          round: 1,
          roundLabel: 'Quarterfinals',
          matchNo: 1,
          teamA: 'Striker FC',
          teamB: 'Metro Wolves',
          scoreA: 3,
          scoreB: 1,
          status: 'completed',
          winner: 'Striker FC',
          turfId: 'turf-a',
          date: today,
          hour: 16,
          nextMatchId: 'M-SF1',
          nextSlot: 'A',
          events: [
            { minute: 6, team: 'Striker FC', type: 'Goal', detail: 'Arjun Kapoor' },
            { minute: 14, team: 'Metro Wolves', type: 'Goal', detail: 'Siddharth Rao' },
            { minute: 21, team: 'Striker FC', type: 'Goal', detail: 'Rohan Mehta' },
            { minute: 28, team: 'Striker FC', type: 'Goal', detail: 'Vikram Nair' }
          ]
        },
        {
          id: 'M-QF2',
          round: 1,
          roundLabel: 'Quarterfinals',
          matchNo: 2,
          teamA: 'Apex United',
          teamB: 'Thunderbolts',
          scoreA: 2,
          scoreB: 2,
          status: 'live',
          winner: '',
          turfId: 'turf-a',
          date: today,
          hour: 17,
          nextMatchId: 'M-SF1',
          nextSlot: 'B',
          events: [
            { minute: 4, team: 'Apex United', type: 'Goal', detail: 'Karan Shah' },
            { minute: 11, team: 'Thunderbolts', type: 'Goal', detail: 'Zaid Ali' },
            { minute: 17, team: 'Apex United', type: 'Yellow Card', detail: 'Manav R.' },
            { minute: 19, team: 'Apex United', type: 'Goal', detail: 'Karan Shah' },
            { minute: 24, team: 'Thunderbolts', type: 'Goal', detail: 'Yash K.' }
          ]
        },
        {
          id: 'M-QF3',
          round: 1,
          roundLabel: 'Quarterfinals',
          matchNo: 3,
          teamA: 'Coastal Rovers',
          teamB: 'Ironclad 7',
          scoreA: 1,
          scoreB: 0,
          status: 'completed',
          winner: 'Coastal Rovers',
          turfId: 'turf-a',
          date: today,
          hour: 18,
          nextMatchId: 'M-SF2',
          nextSlot: 'A',
          events: [{ minute: 16, team: 'Coastal Rovers', type: 'Goal', detail: 'Nikhil Menon' }]
        },
        {
          id: 'M-QF4',
          round: 1,
          roundLabel: 'Quarterfinals',
          matchNo: 4,
          teamA: 'Phoenix Kickers',
          teamB: 'Nova Spartans',
          scoreA: 0,
          scoreB: 0,
          status: 'scheduled',
          winner: '',
          turfId: 'turf-a',
          date: today,
          hour: 20,
          nextMatchId: 'M-SF2',
          nextSlot: 'B',
          events: []
        },
        {
          id: 'M-SF1',
          round: 2,
          roundLabel: 'Semifinals',
          matchNo: 5,
          teamA: 'Striker FC',
          teamB: 'TBD (QF2)',
          scoreA: 0,
          scoreB: 0,
          status: 'scheduled',
          winner: '',
          turfId: 'turf-a',
          date: today,
          hour: 21,
          nextMatchId: 'M-FIN',
          nextSlot: 'A',
          events: []
        },
        {
          id: 'M-SF2',
          round: 2,
          roundLabel: 'Semifinals',
          matchNo: 6,
          teamA: 'Coastal Rovers',
          teamB: 'TBD (QF4)',
          scoreA: 0,
          scoreB: 0,
          status: 'scheduled',
          winner: '',
          turfId: 'turf-a',
          date: today,
          hour: 22,
          nextMatchId: 'M-FIN',
          nextSlot: 'B',
          events: []
        },
        {
          id: 'M-FIN',
          round: 3,
          roundLabel: 'Championship Final',
          matchNo: 7,
          teamA: 'TBD (SF1)',
          teamB: 'TBD (SF2)',
          scoreA: 0,
          scoreB: 0,
          status: 'scheduled',
          winner: '',
          turfId: 'turf-a',
          date: tomorrow,
          hour: 19,
          nextMatchId: null,
          nextSlot: null,
          events: []
        }
      ]
    }
  };
}

async function ensureSeeded() {
  const turfCount = await Turf.countDocuments();
  if (turfCount > 0) return;
  await resetDemoData();
}

async function resetDemoData() {
  const seed = buildSeedPayload();
  await Promise.all([
    Turf.deleteMany({}),
    Booking.deleteMany({}),
    SlotOverride.deleteMany({}),
    Tournament.deleteMany({}),
    PlatformConfig.deleteMany({}),
    Venue.deleteMany({})
  ]);

  await Turf.insertMany(seed.turfs);
  await Booking.insertMany(seed.bookings);
  await SlotOverride.insertMany(seed.slotOverrides);
  await Tournament.create(seed.tournament);
  await PlatformConfig.create(seed.config);
  await Venue.create(seed.venue);
}

async function getHydratedState() {
  await ensureSeeded();

  const [turfs, bookings, overrides, tournament, config, venue] = await Promise.all([
    Turf.find({ archived: { $ne: true } }).sort({ id: 1 }).lean(),
    Booking.find({}).sort({ createdAt: -1 }).lean(),
    SlotOverride.find({}).lean(),
    Tournament.findOne({}).sort({ updatedAt: -1 }).lean(),
    PlatformConfig.findOne({ key: 'default' }).lean(),
    Venue.findOne({ key: 'default' }).lean()
  ]);

  const slotOverrides = {};
  overrides.forEach((o) => {
    slotOverrides[o.key] = { status: o.status, note: o.note };
  });

  return {
    selectedDate: todayISO(0),
    selectedTurfId: turfs[0] ? turfs[0].id : 'turf-a',
    turfs,
    bookings,
    slotOverrides,
    tournament,
    rules: config.rules,
    playerProfile: config.playerProfile,
    venue: venue || buildSeedPayload().venue
  };
}

module.exports = {
  todayISO,
  ensureSeeded,
  resetDemoData,
  getHydratedState
};

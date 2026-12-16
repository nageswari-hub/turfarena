(function (global) {
  const STORAGE_KEY = 'turfarena_state_v1';
  const CAN_USE_API =
    typeof window !== 'undefined' &&
    (window.location.protocol === 'http:' || window.location.protocol === 'https:');

  let apiConnected = false;

  function todayISO(offsetDays = 0) {
    const d = new Date();
    d.setDate(d.getDate() + offsetDays);
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
  }

  function formatHour(hour) {
    const h = Number(hour);
    const next = h + 1;
    const fmt = (v) => `${String(v).padStart(2, '0')}:00`;
    return `${fmt(h)} - ${fmt(next)}`;
  }

  function formatINR(amount) {
    return `₹${Number(amount || 0).toLocaleString('en-IN')}`;
  }

  function escapeHTML(str) {
    return String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function createInitialState() {
    const today = todayISO(0);
    const tomorrow = todayISO(1);

    return {
      selectedDate: today,
      selectedTurfId: 'turf-a',
      playerProfile: {
        name: 'Arjun Kapoor',
        team: 'Striker FC',
        walletBalance: 1400,
        walletHistory: [
          { id: 'TXN-101', date: todayISO(-3), label: 'Rain Refund Credit (Pitch A)', amount: 1400 }
        ]
      },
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
      rules: {
        fullRefundHours: 24,
        partialRefundHours: 6,
        partialRefundPercent: 50,
        rainPolicy: 'wallet_100',
        rainAutoRefund: true
      },
      venue: {
        complexName: 'TurfArena Sports Complex',
        ownerName: 'Vikramaditya Rao',
        contactPhone: '+91 98765 43210',
        contactEmail: 'owner@turfarena.app',
        address: 'Plot 14, Sports Hub Road, Madhapur, Hyderabad',
        gstin: '36AABCT1234F1Z5',
        openHour: 6,
        closeHour: 23
      },
      slotOverrides: {
        [`turf-b_${today}_14`]: { status: 'maintenance', note: 'Infill brushing & floodlight check' }
      },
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

  function loadLocalState() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return createInitialState();
      return JSON.parse(raw);
    } catch (e) {
      return createInitialState();
    }
  }

  let state = loadLocalState();
  const listeners = new Set();

  function saveState() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch (e) {
      // Ignore storage quota errors
    }
  }

  function notify() {
    saveState();
    listeners.forEach((fn) => fn(state));
  }

  function subscribe(fn) {
    listeners.add(fn);
    return () => listeners.delete(fn);
  }

  function applyRemoteState(remote) {
    if (!remote) return;
    const prevDate = state.selectedDate;
    const prevTurf = state.selectedTurfId;
    state = {
      ...remote,
      selectedDate: prevDate || remote.selectedDate,
      selectedTurfId: prevTurf || remote.selectedTurfId
    };
    notify();
  }

  function syncApi(path, method = 'POST', body = null) {
    if (!apiConnected) return;
    fetch(path, {
      method,
      headers: getAuthHeaders(),
      body: body ? JSON.stringify(body) : undefined
    })
      .then((res) => (res.ok ? res.json() : Promise.reject(new Error(`HTTP ${res.status}`))))
      .then((data) => {
        if (data && data.state) {
          applyRemoteState(data.state);
        }
      })
      .catch(() => {
        // Keep local optimistic state if backend call fails
      });
  }

  async function init() {
    if (!CAN_USE_API) {
      apiConnected = false;
      restoreSession();
      notify();
      return false;
    }

    try {
      const healthRes = await fetch('/api/health');
      if (!healthRes.ok) throw new Error('Health check failed');
      const health = await healthRes.json();
      if (!health.dbConnected) throw new Error('DB disconnected');

      const stateRes = await fetch('/api/state');
      if (!stateRes.ok) throw new Error('State load failed');
      const remoteState = await stateRes.json();
      apiConnected = true;
      state = remoteState;
      restoreSession();
      notify();
      return true;
    } catch (e) {
      apiConnected = false;
      restoreSession();
      notify();
      return false;
    }
  }

  function getTurf(turfId) {
    return state.turfs.find((t) => t.id === turfId) || state.turfs[0];
  }

  function isPeakHour(turf, hour) {
    return hour >= Number(turf.peakStart) && hour <= Number(turf.peakEnd);
  }

  function getSlotPrice(turf, hour) {
    return isPeakHour(turf, hour) ? Number(turf.peakRate) : Number(turf.offPeakRate);
  }

  function getSlotState(turfId, date, hour) {
    const turf = getTurf(turfId);
    const peak = isPeakHour(turf, hour);
    const price = getSlotPrice(turf, hour);
    const override = state.slotOverrides[`${turfId}_${date}_${hour}`];

    if (override) {
      return {
        status: override.status,
        label: override.status === 'rain_affected' ? 'Rain Affected' : 'Maintenance',
        note: override.note || '',
        isPeak: peak,
        price,
        bookable: false
      };
    }

    const tournamentMatch = state.tournament.matches.find(
      (m) => m.turfId === turfId && m.date === date && Number(m.hour) === Number(hour)
    );
    if (tournamentMatch) {
      return {
        status: 'tournament',
        label: tournamentMatch.status === 'live' ? 'LIVE Match' : 'Tournament',
        match: tournamentMatch,
        isPeak: peak,
        price,
        bookable: false
      };
    }

    const booking = state.bookings.find(
      (b) =>
        b.turfId === turfId &&
        b.date === date &&
        Number(b.hour) === Number(hour) &&
        b.status !== 'cancelled' &&
        b.status !== 'rain_refunded'
    );
    if (booking) {
      return {
        status: booking.status === 'split_pending' ? 'split_pending' : 'booked',
        label: booking.status === 'split_pending' ? 'Split Pending' : 'Booked',
        booking,
        isPeak: peak,
        price,
        bookable: false
      };
    }

    return {
      status: 'available',
      label: peak ? 'Peak Open' : 'Off-Peak',
      isPeak: peak,
      price,
      bookable: true
    };
  }

  function createBookings(slots, { teamName, captainName, paymentMode, splitShares }) {
    const created = [];
    const groupCode = Math.floor(1000 + Math.random() * 9000);

    slots.forEach((slot, idx) => {
      const turf = getTurf(slot.turfId);
      const price = getSlotPrice(turf, slot.hour);
      const peak = isPeakHour(turf, slot.hour);
      const id = `BK-${groupCode}${slots.length > 1 ? `-${idx + 1}` : ''}`;
      const shares = paymentMode === 'split' ? Math.max(2, Number(splitShares || 4)) : 1;
      const perShare = Math.round(price / shares);

      const teammates = [];
      for (let i = 0; i < shares; i++) {
        teammates.push({
          name: i === 0 ? `${captainName} (C)` : `Teammate #${i + 1}`,
          paid: i === 0,
          amount: i === shares - 1 ? price - perShare * (shares - 1) : perShare
        });
      }

      const booking = {
        id,
        turfId: slot.turfId,
        date: slot.date,
        hour: Number(slot.hour),
        teamName: teamName || state.playerProfile.team,
        captainName: captainName || state.playerProfile.name,
        amount: price,
        isPeak: peak,
        paymentMode,
        status: paymentMode === 'split' ? 'split_pending' : 'confirmed',
        splitTotalShares: shares,
        splitPaidShares: 1,
        splitLink: paymentMode === 'split' ? `https://turfarena.app/pay/TA-${groupCode}` : '',
        teammates,
        refundAmount: 0,
        refundNote: ''
      };

      state.bookings.unshift(booking);
      created.push(booking);
    });

    notify();
    syncApi('/api/bookings', 'POST', { slots, teamName, captainName, paymentMode, splitShares });
    return created;
  }

  function paySplitShare(bookingId, teammateIndex) {
    const b = state.bookings.find((item) => item.id === bookingId);
    if (!b || b.status === 'cancelled' || b.status === 'rain_refunded') return null;

    let targetIndex = teammateIndex;
    if (targetIndex === undefined || targetIndex === null) {
      targetIndex = b.teammates.findIndex((t) => !t.paid);
    }
    if (targetIndex < 0 || !b.teammates[targetIndex] || b.teammates[targetIndex].paid) return b;

    b.teammates[targetIndex].paid = true;
    b.splitPaidShares = b.teammates.filter((t) => t.paid).length;
    if (b.splitPaidShares >= b.splitTotalShares) {
      b.status = 'confirmed';
    }
    notify();
    syncApi(`/api/bookings/${encodeURIComponent(bookingId)}/split-pay`, 'POST', { teammateIndex });
    return b;
  }

  function calculateCancellationRefund(booking) {
    const slotDateTime = new Date(`${booking.date}T${String(booking.hour).padStart(2, '0')}:00:00`);
    const hoursLeft = (slotDateTime.getTime() - Date.now()) / (1000 * 60 * 60);
    const paidAmount = booking.teammates
      .filter((t) => t.paid)
      .reduce((acc, t) => acc + Number(t.amount), 0);

    if (hoursLeft >= Number(state.rules.fullRefundHours)) {
      return {
        hoursLeft: Math.max(0, Math.round(hoursLeft)),
        percent: 100,
        refundAmount: paidAmount,
        ruleApplied: `>= ${state.rules.fullRefundHours}h before kickoff (100% refund)`
      };
    }
    if (hoursLeft >= Number(state.rules.partialRefundHours)) {
      const pct = Number(state.rules.partialRefundPercent);
      return {
        hoursLeft: Math.max(0, Math.round(hoursLeft)),
        percent: pct,
        refundAmount: Math.round((paidAmount * pct) / 100),
        ruleApplied: `${state.rules.partialRefundHours}h–${state.rules.fullRefundHours}h window (${pct}% refund)`
      };
    }
    return {
      hoursLeft: Math.max(0, Math.round(hoursLeft)),
      percent: 0,
      refundAmount: 0,
      ruleApplied: `< ${state.rules.partialRefundHours}h cutoff (No refund)`
    };
  }

  function cancelBooking(bookingId) {
    const b = state.bookings.find((item) => item.id === bookingId);
    if (!b || b.status === 'cancelled' || b.status === 'rain_refunded') return null;

    const calc = calculateCancellationRefund(b);
    b.status = 'cancelled';
    b.refundAmount = calc.refundAmount;
    b.refundNote = calc.ruleApplied;

    if (calc.refundAmount > 0 && b.captainName === state.playerProfile.name) {
      state.playerProfile.walletBalance += calc.refundAmount;
      state.playerProfile.walletHistory.unshift({
        id: `TXN-${Math.floor(100 + Math.random() * 900)}`,
        date: todayISO(0),
        label: `Cancellation Refund (${b.id})`,
        amount: calc.refundAmount
      });
    }

    notify();
    syncApi(`/api/bookings/${encodeURIComponent(bookingId)}/cancel`, 'POST', {});
    return { booking: b, calc };
  }

  function applyLocalSlotOverride(turfId, date, hour, mode) {
    const key = `${turfId}_${date}_${hour}`;
    if (mode === 'clear') {
      delete state.slotOverrides[key];
      return { cleared: true, refundedCount: 0 };
    }

    state.slotOverrides[key] = {
      status: mode,
      note: mode === 'rain_affected' ? 'Heavy rain / waterlogged pitch' : 'Owner maintenance block'
    };

    let refundedCount = 0;
    if (mode === 'rain_affected' && state.rules.rainAutoRefund) {
      state.bookings.forEach((b) => {
        if (
          b.turfId === turfId &&
          b.date === date &&
          Number(b.hour) === Number(hour) &&
          b.status !== 'cancelled' &&
          b.status !== 'rain_refunded'
        ) {
          const paidAmount = b.teammates
            .filter((t) => t.paid)
            .reduce((acc, t) => acc + Number(t.amount), 0);
          b.status = 'rain_refunded';
          b.refundAmount = paidAmount;
          b.refundNote =
            state.rules.rainPolicy === 'wallet_100'
              ? 'Rain Policy: 100% Instant Wallet Credit'
              : 'Rain Policy: 100% Source Refund';
          refundedCount += 1;

          if (paidAmount > 0 && b.captainName === state.playerProfile.name) {
            state.playerProfile.walletBalance += paidAmount;
            state.playerProfile.walletHistory.unshift({
              id: `TXN-${Math.floor(100 + Math.random() * 900)}`,
              date: todayISO(0),
              label: `Rain Auto-Refund (${b.id})`,
              amount: paidAmount
            });
          }
        }
      });
    }
    return { cleared: false, refundedCount };
  }

  function toggleSlotOverride(turfId, date, hour, mode) {
    const res = applyLocalSlotOverride(turfId, date, hour, mode);
    notify();
    syncApi('/api/owner/slots/override', 'POST', { turfId, date, hour, mode });
    return res;
  }

  function declareRainWindow(turfId, date, startHour, endHour) {
    let totalRefunded = 0;
    for (let h = Number(startHour); h <= Number(endHour); h++) {
      const res = applyLocalSlotOverride(turfId, date, h, 'rain_affected');
      totalRefunded += res.refundedCount;
    }
    notify();
    syncApi('/api/owner/rain-window', 'POST', { turfId, date, startHour, endHour });
    return totalRefunded;
  }

  function updateVenueProfile(updates) {
    const open = Number(updates.openHour);
    const close = Number(updates.closeHour);
    if (!Number.isInteger(open) || !Number.isInteger(close) || open < 0 || close > 23 || open >= close) {
      throw new Error('Operating hours must satisfy 0 <= openHour < closeHour <= 23');
    }
    state.venue = {
      ...(state.venue || {}),
      complexName: String(updates.complexName || '').trim(),
      ownerName: String(updates.ownerName || '').trim(),
      contactPhone: String(updates.contactPhone || '').trim(),
      contactEmail: String(updates.contactEmail || '').trim(),
      address: String(updates.address || '').trim(),
      gstin: String(updates.gstin || '').trim(),
      openHour: open,
      closeHour: close
    };
    notify();
    syncApi('/api/owner/venue', 'PUT', state.venue);
  }

  function getOperatingHours() {
    const open = Math.max(0, Math.min(22, Number(state.venue?.openHour ?? 6)));
    const close = Math.max(open + 1, Math.min(23, Number(state.venue?.closeHour ?? 23)));
    return Array.from({ length: close - open + 1 }, (_, i) => i + open);
  }

  function createTurf({ name, surface, size, offPeakRate, peakRate, peakStart, peakEnd }) {
    const trimmed = String(name || '').trim();
    if (!trimmed) throw new Error('Pitch name is required');
    const offPeak = Number(offPeakRate) || 1200;
    const peak = Math.max(offPeak, Number(peakRate) || 1800);
    const turf = {
      id: `turf-${Date.now().toString(36)}`,
      name: trimmed,
      surface: String(surface || 'FIFA Quality Turf').trim(),
      size: String(size || '7v7 Football').trim(),
      offPeakRate: offPeak,
      peakRate: peak,
      peakStart: Number(peakStart ?? 17),
      peakEnd: Number(peakEnd ?? 22)
    };
    state.turfs.push(turf);
    state.selectedTurfId = turf.id;
    notify();
    syncApi('/api/owner/turfs', 'POST', turf);
    return turf;
  }

  function updateTurf(turfId, { name, surface, size }) {
    const trimmed = String(name || '').trim();
    if (!trimmed) throw new Error('Pitch name is required');
    const turf = getTurf(turfId);
    Object.assign(turf, {
      name: trimmed,
      surface: String(surface || turf.surface).trim(),
      size: String(size || turf.size).trim()
    });
    notify();
    syncApi(`/api/owner/turfs/${encodeURIComponent(turfId)}`, 'PUT', {
      name: turf.name,
      surface: turf.surface,
      size: turf.size
    });
    return turf;
  }

  function archiveTurf(turfId) {
    if (state.turfs.length <= 1) {
      throw new Error('At least one active pitch must remain');
    }
    state.turfs = state.turfs.filter((t) => t.id !== turfId);
    if (state.selectedTurfId === turfId) {
      state.selectedTurfId = state.turfs[0].id;
    }
    notify();
    syncApi(`/api/owner/turfs/${encodeURIComponent(turfId)}`, 'DELETE');
  }

  function updateTurfPricing(turfId, updates) {
    const offPeak = Number(updates.offPeakRate);
    const peak = Number(updates.peakRate);
    const start = Number(updates.peakStart);
    const end = Number(updates.peakEnd);

    if (!Number.isFinite(offPeak) || offPeak <= 0 || !Number.isFinite(peak) || peak <= 0) {
      throw new Error('Off-peak and peak rates must be greater than 0');
    }
    if (peak < offPeak) {
      throw new Error('Peak rate must be >= off-peak rate');
    }
    if (!Number.isInteger(start) || !Number.isInteger(end) || start < 0 || end > 23 || start > end) {
      throw new Error('Peak hours must be integers in 0–23 with start <= end');
    }

    const turf = getTurf(turfId);
    Object.assign(turf, {
      offPeakRate: offPeak,
      peakRate: peak,
      peakStart: start,
      peakEnd: end
    });
    notify();
    syncApi(`/api/owner/turfs/${encodeURIComponent(turfId)}/pricing`, 'PUT', {
      offPeakRate: offPeak,
      peakRate: peak,
      peakStart: start,
      peakEnd: end
    });
  }

  function updateRules(newRules) {
    Object.assign(state.rules, {
      fullRefundHours: Number(newRules.fullRefundHours),
      partialRefundHours: Number(newRules.partialRefundHours),
      partialRefundPercent: Number(newRules.partialRefundPercent),
      rainPolicy: newRules.rainPolicy,
      rainAutoRefund: Boolean(newRules.rainAutoRefund)
    });
    notify();
    syncApi('/api/owner/rules', 'PUT', newRules);
  }

  function generateBracket({ name, sport, format, turfId, date, teams, shuffle, rulebook }) {
    const count = Number(format) === 16 ? 16 : Number(format) === 4 ? 4 : 8;
    let pool = teams
      .map((t) => t.trim())
      .filter(Boolean)
      .slice(0, count);

    while (pool.length < count) {
      pool.push(`Wildcard FC ${pool.length + 1}`);
    }

    if (shuffle) {
      pool = [...pool].sort(() => Math.random() - 0.5);
    }

    const matches = [];
    if (count === 4) {
      matches.push(
        {
          id: 'M-SF1',
          round: 1,
          roundLabel: 'Semifinals',
          matchNo: 1,
          teamA: pool[0],
          teamB: pool[1],
          scoreA: 0,
          scoreB: 0,
          status: 'scheduled',
          winner: '',
          turfId,
          date,
          hour: 18,
          nextMatchId: 'M-FIN',
          nextSlot: 'A',
          events: []
        },
        {
          id: 'M-SF2',
          round: 1,
          roundLabel: 'Semifinals',
          matchNo: 2,
          teamA: pool[2],
          teamB: pool[3],
          scoreA: 0,
          scoreB: 0,
          status: 'scheduled',
          winner: '',
          turfId,
          date,
          hour: 19,
          nextMatchId: 'M-FIN',
          nextSlot: 'B',
          events: []
        },
        {
          id: 'M-FIN',
          round: 2,
          roundLabel: 'Championship Final',
          matchNo: 3,
          teamA: 'TBD (SF1)',
          teamB: 'TBD (SF2)',
          scoreA: 0,
          scoreB: 0,
          status: 'scheduled',
          winner: '',
          turfId,
          date,
          hour: 21,
          nextMatchId: null,
          nextSlot: null,
          events: []
        }
      );
    } else if (count === 16) {
      const r16Pairs = [
        [pool[0], pool[15]],
        [pool[7], pool[8]],
        [pool[3], pool[12]],
        [pool[4], pool[11]],
        [pool[1], pool[14]],
        [pool[6], pool[9]],
        [pool[2], pool[13]],
        [pool[5], pool[10]]
      ];
      for (let i = 0; i < 8; i++) {
        matches.push({
          id: `M-R16-${i + 1}`,
          round: 1,
          roundLabel: 'Round of 16',
          matchNo: i + 1,
          teamA: r16Pairs[i][0],
          teamB: r16Pairs[i][1],
          scoreA: 0,
          scoreB: 0,
          status: 'scheduled',
          winner: '',
          turfId,
          date,
          hour: 10 + i,
          nextMatchId: `M-QF${Math.floor(i / 2) + 1}`,
          nextSlot: i % 2 === 0 ? 'A' : 'B',
          events: []
        });
      }
      for (let i = 0; i < 4; i++) {
        matches.push({
          id: `M-QF${i + 1}`,
          round: 2,
          roundLabel: 'Quarterfinals',
          matchNo: 9 + i,
          teamA: `TBD (R16-${i * 2 + 1})`,
          teamB: `TBD (R16-${i * 2 + 2})`,
          scoreA: 0,
          scoreB: 0,
          status: 'scheduled',
          winner: '',
          turfId,
          date,
          hour: 18 + i,
          nextMatchId: i < 2 ? 'M-SF1' : 'M-SF2',
          nextSlot: i % 2 === 0 ? 'A' : 'B',
          events: []
        });
      }
      matches.push(
        { id: 'M-SF1', round: 3, roundLabel: 'Semifinals', matchNo: 13, teamA: 'TBD (QF1)', teamB: 'TBD (QF2)', scoreA: 0, scoreB: 0, status: 'scheduled', winner: '', turfId, date, hour: 22, nextMatchId: 'M-FIN', nextSlot: 'A', events: [] },
        { id: 'M-SF2', round: 3, roundLabel: 'Semifinals', matchNo: 14, teamA: 'TBD (QF3)', teamB: 'TBD (QF4)', scoreA: 0, scoreB: 0, status: 'scheduled', winner: '', turfId, date, hour: 22, nextMatchId: 'M-FIN', nextSlot: 'B', events: [] },
        { id: 'M-FIN', round: 4, roundLabel: 'Championship Final', matchNo: 15, teamA: 'TBD (SF1)', teamB: 'TBD (SF2)', scoreA: 0, scoreB: 0, status: 'scheduled', winner: '', turfId, date, hour: 23, nextMatchId: null, nextSlot: null, events: [] }
      );
    } else {
      const qfHours = [15, 16, 17, 18];
      for (let i = 0; i < 4; i++) {
        matches.push({
          id: `M-QF${i + 1}`,
          round: 1,
          roundLabel: 'Quarterfinals',
          matchNo: i + 1,
          teamA: pool[i * 2],
          teamB: pool[i * 2 + 1],
          scoreA: 0,
          scoreB: 0,
          status: 'scheduled',
          winner: '',
          turfId,
          date,
          hour: qfHours[i],
          nextMatchId: i < 2 ? 'M-SF1' : 'M-SF2',
          nextSlot: i % 2 === 0 ? 'A' : 'B',
          events: []
        });
      }
      matches.push(
        {
          id: 'M-SF1',
          round: 2,
          roundLabel: 'Semifinals',
          matchNo: 5,
          teamA: 'TBD (QF1)',
          teamB: 'TBD (QF2)',
          scoreA: 0,
          scoreB: 0,
          status: 'scheduled',
          winner: '',
          turfId,
          date,
          hour: 20,
          nextMatchId: 'M-FIN',
          nextSlot: 'A',
          events: []
        },
        {
          id: 'M-SF2',
          round: 2,
          roundLabel: 'Semifinals',
          matchNo: 6,
          teamA: 'TBD (QF3)',
          teamB: 'TBD (QF4)',
          scoreA: 0,
          scoreB: 0,
          status: 'scheduled',
          winner: '',
          turfId,
          date,
          hour: 21,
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
          turfId,
          date,
          hour: 22,
          nextMatchId: null,
          nextSlot: null,
          events: []
        }
      );
    }

    const defaultRulebook = String(sport || '').toLowerCase().includes('cricket')
      ? { halfDuration: 20, maxSquadSize: 8, scoringType: 'runs' }
      : { halfDuration: 45, maxSquadSize: 11, scoringType: 'goals' };
    const resolvedRulebook = rulebook || defaultRulebook;

    state.tournament = {
      id: `TRN-${Math.floor(1000 + Math.random() * 9000)}`,
      name: name || 'TurfArena Open Cup',
      sport: sport || 'Football',
      format: count,
      turfId,
      date,
      rulebook: resolvedRulebook,
      teams: pool,
      matches
    };

    notify();
    syncApi('/api/tournament/generate', 'POST', {
      name,
      sport,
      format: count,
      turfId,
      date,
      rulebook: resolvedRulebook,
      teams: pool,
      shuffle: false
    });
    return state.tournament;
  }

  function updateTeamSeeds(tournamentId, orderedTeams) {
    const list = state.tournament.registeredTeams || [];
    const seedMap = new Map(orderedTeams.map((e) => [String(e.teamId), e.seedRank]));
    list.forEach((t) => {
      const id = String(t._id || t.id);
      if (seedMap.has(id)) t.seedRank = seedMap.get(id);
    });
    notify();
    return syncApi(
      `/api/tournaments/${encodeURIComponent(tournamentId)}/seeds`,
      'PUT',
      { teams: orderedTeams }
    );
  }

  function transitionMatchLifecycle(matchId, nextState) {
    return syncApi(
      `/api/tournament/matches/${encodeURIComponent(matchId)}/lifecycle`,
      'PATCH',
      { nextState }
    );
  }

  function updateMatchScore(matchId, side, delta) {
    const m = state.tournament.matches.find((item) => item.id === matchId);
    if (!m || m.status === 'completed') return null;

    if (m.status === 'scheduled') m.status = 'live';
    if (side === 'A') m.scoreA = Math.max(0, Number(m.scoreA) + delta);
    if (side === 'B') m.scoreB = Math.max(0, Number(m.scoreB) + delta);
    notify();
    syncApi(`/api/tournament/matches/${encodeURIComponent(matchId)}/score`, 'PATCH', { side, delta });
    return m;
  }

  function setMatchStatus(matchId, status) {
    const m = state.tournament.matches.find((item) => item.id === matchId);
    if (!m) return null;
    m.status = status;
    notify();
    syncApi(`/api/tournament/matches/${encodeURIComponent(matchId)}/status`, 'PATCH', { status });
    return m;
  }

  function addMatchEvent(matchId, { minute, team, type, detail }) {
    const m = state.tournament.matches.find((item) => item.id === matchId);
    if (!m) return null;
    if (m.status === 'scheduled') m.status = 'live';
    m.events.push({
      minute: Number(minute) || 1,
      team,
      type,
      detail: detail || 'Match Event'
    });
    const scoreDeltaByEvent = {
      Goal: 1,
      'Penalty Goal': 1,
      '+1 Run': 1,
      '+4 Runs': 4,
      '+6 Runs': 6
    };
    const delta = scoreDeltaByEvent[type] || 0;
    if (delta > 0) {
      if (team === m.teamA) m.scoreA += delta;
      if (team === m.teamB) m.scoreB += delta;
    }
    notify();
    syncApi(`/api/tournament/matches/${encodeURIComponent(matchId)}/events`, 'POST', {
      minute,
      team,
      type,
      detail
    });
    return m;
  }

  function finalizeMatch(matchId, tiebreakWinner) {
    const m = state.tournament.matches.find((item) => item.id === matchId);
    if (!m) return null;

    let winner = tiebreakWinner;
    if (!winner) {
      if (m.scoreA > m.scoreB) winner = m.teamA;
      else if (m.scoreB > m.scoreA) winner = m.teamB;
      else return { tie: true, match: m };
    }

    m.status = 'completed';
    m.winner = winner;

    if (m.nextMatchId) {
      const next = state.tournament.matches.find((item) => item.id === m.nextMatchId);
      if (next) {
        if (m.nextSlot === 'A') next.teamA = winner;
        else next.teamB = winner;
      }
    }

    notify();
    syncApi(`/api/tournament/matches/${encodeURIComponent(matchId)}/finalize`, 'POST', {
      tiebreakWinner
    });
    return { tie: false, match: m };
  }

  function computeAnalytics() {
    const totalHoursPerDay = 18;
    const activeBookings = state.bookings.filter(
      (b) => b.status !== 'cancelled' && b.status !== 'rain_refunded'
    );
    const totalRevenue = activeBookings.reduce((sum, b) => sum + Number(b.amount), 0);
    const peakRevenue = activeBookings
      .filter((b) => b.isPeak)
      .reduce((sum, b) => sum + Number(b.amount), 0);
    const offPeakRevenue = totalRevenue - peakRevenue;

    const refundsIssued = state.bookings
      .filter((b) => b.status === 'cancelled' || b.status === 'rain_refunded')
      .reduce((sum, b) => sum + Number(b.refundAmount || 0), 0);

    const rainRefundCount = state.bookings.filter((b) => b.status === 'rain_refunded').length;
    const splitBookingsCount = activeBookings.filter((b) => b.paymentMode === 'split').length;

    const tournamentSlotsToday = state.tournament.matches.filter(
      (m) => m.date === state.selectedDate
    ).length;

    const totalSlotCapacityToday = state.turfs.length * totalHoursPerDay;
    const bookedTodayCount =
      activeBookings.filter((b) => b.date === state.selectedDate).length + tournamentSlotsToday;
    const occupancyPct = Math.min(
      100,
      Math.round((bookedTodayCount / totalSlotCapacityToday) * 100)
    );

    const byTurf = state.turfs.map((turf) => {
      const turfBookings = activeBookings.filter((b) => b.turfId === turf.id);
      const revenue = turfBookings.reduce((s, b) => s + Number(b.amount), 0);
      const todayBooked =
        turfBookings.filter((b) => b.date === state.selectedDate).length +
        state.tournament.matches.filter(
          (m) => m.turfId === turf.id && m.date === state.selectedDate
        ).length;
      const pct = Math.min(100, Math.round((todayBooked / totalHoursPerDay) * 100));
      return {
        id: turf.id,
        name: turf.name,
        revenue,
        todayBooked,
        occupancyPct: pct
      };
    });

    return {
      totalRevenue,
      peakRevenue,
      offPeakRevenue,
      refundsIssued,
      rainRefundCount,
      splitBookingsCount,
      activeCount: activeBookings.length,
      occupancyPct,
      bookedTodayCount,
      totalSlotCapacityToday,
      byTurf
    };
  }

  function resetDemo() {
    state = createInitialState();
    notify();
    syncApi('/api/reset', 'POST', {});
  }

  const AUTH_STORAGE_KEY = 'turfarena_auth_v1';

  function loadAuth() {
    try {
      const raw = localStorage.getItem(AUTH_STORAGE_KEY);
      if (!raw) return null;
      const data = JSON.parse(raw);
      if (data.token && data.user) return data;
      return null;
    } catch (e) {
      return null;
    }
  }

  function saveAuth(auth) {
    try {
      if (auth) {
        localStorage.setItem(AUTH_STORAGE_KEY, JSON.stringify(auth));
      } else if (count === 16) {
      const r16Pairs = [
        [pool[0], pool[15]],
        [pool[7], pool[8]],
        [pool[3], pool[12]],
        [pool[4], pool[11]],
        [pool[1], pool[14]],
        [pool[6], pool[9]],
        [pool[2], pool[13]],
        [pool[5], pool[10]]
      ];
      for (let i = 0; i < 8; i++) {
        matches.push({
          id: `M-R16-${i + 1}`,
          round: 1,
          roundLabel: 'Round of 16',
          matchNo: i + 1,
          teamA: r16Pairs[i][0],
          teamB: r16Pairs[i][1],
          scoreA: 0,
          scoreB: 0,
          status: 'scheduled',
          winner: '',
          turfId,
          date,
          hour: 10 + i,
          nextMatchId: `M-QF${Math.floor(i / 2) + 1}`,
          nextSlot: i % 2 === 0 ? 'A' : 'B',
          events: []
        });
      }
      for (let i = 0; i < 4; i++) {
        matches.push({
          id: `M-QF${i + 1}`,
          round: 2,
          roundLabel: 'Quarterfinals',
          matchNo: 9 + i,
          teamA: `TBD (R16-${i * 2 + 1})`,
          teamB: `TBD (R16-${i * 2 + 2})`,
          scoreA: 0,
          scoreB: 0,
          status: 'scheduled',
          winner: '',
          turfId,
          date,
          hour: 18 + i,
          nextMatchId: i < 2 ? 'M-SF1' : 'M-SF2',
          nextSlot: i % 2 === 0 ? 'A' : 'B',
          events: []
        });
      }
      matches.push(
        { id: 'M-SF1', round: 3, roundLabel: 'Semifinals', matchNo: 13, teamA: 'TBD (QF1)', teamB: 'TBD (QF2)', scoreA: 0, scoreB: 0, status: 'scheduled', winner: '', turfId, date, hour: 22, nextMatchId: 'M-FIN', nextSlot: 'A', events: [] },
        { id: 'M-SF2', round: 3, roundLabel: 'Semifinals', matchNo: 14, teamA: 'TBD (QF3)', teamB: 'TBD (QF4)', scoreA: 0, scoreB: 0, status: 'scheduled', winner: '', turfId, date, hour: 22, nextMatchId: 'M-FIN', nextSlot: 'B', events: [] },
        { id: 'M-FIN', round: 4, roundLabel: 'Championship Final', matchNo: 15, teamA: 'TBD (SF1)', teamB: 'TBD (SF2)', scoreA: 0, scoreB: 0, status: 'scheduled', winner: '', turfId, date, hour: 23, nextMatchId: null, nextSlot: null, events: [] }
      );
    } else {
        localStorage.removeItem(AUTH_STORAGE_KEY);
      }
    } catch (e) {
      // Ignore storage quota errors
    }
  }

  function applyAuth(auth) {
    if (auth && auth.token && auth.user) {
      state.auth = auth;
      state.playerProfile = {
        name: auth.user.name,
        team: auth.user.teamName || 'Striker FC',
        walletBalance: 0,
        walletHistory: []
      };
    } else if (count === 16) {
      const r16Pairs = [
        [pool[0], pool[15]],
        [pool[7], pool[8]],
        [pool[3], pool[12]],
        [pool[4], pool[11]],
        [pool[1], pool[14]],
        [pool[6], pool[9]],
        [pool[2], pool[13]],
        [pool[5], pool[10]]
      ];
      for (let i = 0; i < 8; i++) {
        matches.push({
          id: `M-R16-${i + 1}`,
          round: 1,
          roundLabel: 'Round of 16',
          matchNo: i + 1,
          teamA: r16Pairs[i][0],
          teamB: r16Pairs[i][1],
          scoreA: 0,
          scoreB: 0,
          status: 'scheduled',
          winner: '',
          turfId,
          date,
          hour: 10 + i,
          nextMatchId: `M-QF${Math.floor(i / 2) + 1}`,
          nextSlot: i % 2 === 0 ? 'A' : 'B',
          events: []
        });
      }
      for (let i = 0; i < 4; i++) {
        matches.push({
          id: `M-QF${i + 1}`,
          round: 2,
          roundLabel: 'Quarterfinals',
          matchNo: 9 + i,
          teamA: `TBD (R16-${i * 2 + 1})`,
          teamB: `TBD (R16-${i * 2 + 2})`,
          scoreA: 0,
          scoreB: 0,
          status: 'scheduled',
          winner: '',
          turfId,
          date,
          hour: 18 + i,
          nextMatchId: i < 2 ? 'M-SF1' : 'M-SF2',
          nextSlot: i % 2 === 0 ? 'A' : 'B',
          events: []
        });
      }
      matches.push(
        { id: 'M-SF1', round: 3, roundLabel: 'Semifinals', matchNo: 13, teamA: 'TBD (QF1)', teamB: 'TBD (QF2)', scoreA: 0, scoreB: 0, status: 'scheduled', winner: '', turfId, date, hour: 22, nextMatchId: 'M-FIN', nextSlot: 'A', events: [] },
        { id: 'M-SF2', round: 3, roundLabel: 'Semifinals', matchNo: 14, teamA: 'TBD (QF3)', teamB: 'TBD (QF4)', scoreA: 0, scoreB: 0, status: 'scheduled', winner: '', turfId, date, hour: 22, nextMatchId: 'M-FIN', nextSlot: 'B', events: [] },
        { id: 'M-FIN', round: 4, roundLabel: 'Championship Final', matchNo: 15, teamA: 'TBD (SF1)', teamB: 'TBD (SF2)', scoreA: 0, scoreB: 0, status: 'scheduled', winner: '', turfId, date, hour: 23, nextMatchId: null, nextSlot: null, events: [] }
      );
    } else {
      delete state.auth;
      state.playerProfile = createInitialState().playerProfile;
    }
    notify();
  }

  async function loginUser({ email, password }) {
    const res = await fetch('/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password })
    });
    const data = await res.json();
    if (!res.ok) {
      const error = new Error(data.error || data.errors?.[0] || 'Login failed');
      error.status = res.status;
      error.details = data.errors || data;
      throw error;
    }
    const auth = { token: data.token, user: data.user };
    saveAuth(auth);
    applyAuth(auth);
    return data;
  }

  function logoutUser() {
    saveAuth(null);
    applyAuth(null);
  }

  function restoreSession() {
    const auth = loadAuth();
    if (auth) {
      applyAuth(auth);
    }
    return !!auth;
  }

  async function requestProfile(changes) {
    const token = state.auth?.token;
    if (!token) throw new Error('Sign in to edit your profile.');
    const res = await fetch('/api/players/me', {
      method: changes ? 'PUT' : 'GET',
      headers: getAuthHeaders(),
      body: JSON.stringify(changes)
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Profile request failed.');
    if (token !== state.auth?.token) throw new Error('Session changed. Reopen your profile.');
    if (changes) {
      state.auth.user.name = data.name;
      state.playerProfile.name = data.name;
      saveAuth(state.auth);
      notify();
    }
    return data;
  }

  function getAuthHeaders() {
    if (state.auth?.token) {
      return { 'Authorization': `Bearer ${state.auth.token}`, 'Content-Type': 'application/json' };
    }
    return { 'Content-Type': 'application/json' };
  }

  async function registerUser({ name, email, password, role, teamName }) {
    const res = await fetch('/api/auth/register', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name, email, password, role, teamName })
    });
    const data = await res.json();
    if (!res.ok) {
      const error = new Error(data.error || data.errors?.[0] || 'Registration failed');
      error.status = res.status;
      error.details = data.errors || data;
      throw error;
    }
    return data;
  }

  global.TurfStore = {
    init,
    isApiConnected: () => apiConnected,
    getState: () => state,
    subscribe,
    todayISO,
    formatHour,
    formatINR,
    escapeHTML,
    getTurf,
    isPeakHour,
    getSlotPrice,
    getSlotState,
    setSelectedDate: (date) => {
      state.selectedDate = date;
      notify();
    },
    setSelectedTurf: (turfId) => {
      state.selectedTurfId = turfId;
      notify();
    },
    createBookings,
    paySplitShare,
    calculateCancellationRefund,
    cancelBooking,
    toggleSlotOverride,
    declareRainWindow,
    updateTurfPricing,
    createTurf,
    updateTurf,
    archiveTurf,
    updateVenueProfile,
    getOperatingHours,
    updateRules,
    generateBracket,
    updateTeamSeeds,
    updateMatchScore,
    transitionMatchLifecycle,
    setMatchStatus,
    addMatchEvent,
    finalizeMatch,
    computeAnalytics,
    resetDemo,
    registerUser,
    loginUser,
    requestProfile,
    logoutUser,
    restoreSession,
    getAuthHeaders
  };
})(window);

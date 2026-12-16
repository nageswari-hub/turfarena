(function (global) {
  const S = global.TurfStore;
  const selectedHours = new Set();

  function getTabs(state) {
    const myPending = state.bookings.filter(
      (b) => b.captainName === state.playerProfile.name && b.status === 'split_pending'
    ).length;
    const liveCount = state.tournament.matches.filter((m) => m.status === 'live').length;
    return [
      { id: 'slots', label: 'Hourly Turf Slot Grid', badge: '' },
      { id: 'bookings', label: 'My Bookings & Split-Pay', badge: myPending ? `${myPending} split` : '' },
      { id: 'tournaments', label: 'Brackets & Live Scores', badge: liveCount ? 'LIVE' : '', badgeType: liveCount ? 'live' : '' }
    ];
  }

  function render(tab, container, helpers) {
    if (tab === 'bookings') {
      renderBookings(container, helpers);
    } else if (tab === 'tournaments') {
      renderTournaments(container, helpers);
    } else {
      renderSlotGrid(container, helpers);
    }
  }

  function renderSlotGrid(container, helpers) {
    const state = S.getState();
    const turf = S.getTurf(state.selectedTurfId);
    const hours = Array.from({ length: 18 }, (_, i) => i + 6);

    const kpis = `
      <div class="kpi-grid">
        <div class="kpi-card">
          <div class="kpi-label">Selected Turf</div>
          <div class="kpi-value" style="font-size:18px;">${S.escapeHTML(turf.name)}</div>
          <div class="kpi-meta">${S.escapeHTML(turf.surface)} • ${S.escapeHTML(turf.size)}</div>
        </div>
        <div class="kpi-card">
          <div class="kpi-label">Off-Peak Rate</div>
          <div class="kpi-value" style="color:var(--emerald);">${S.formatINR(turf.offPeakRate)}<span class="text-sm muted">/hr</span></div>
          <div class="kpi-meta">06:00–${String(turf.peakStart).padStart(2, '0')}:00 &amp; late night</div>
        </div>
        <div class="kpi-card">
          <div class="kpi-label">Peak Window (${String(turf.peakStart).padStart(2, '0')}:00–${String(turf.peakEnd + 1).padStart(2, '0')}:00)</div>
          <div class="kpi-value" style="color:var(--amber);">${S.formatINR(turf.peakRate)}<span class="text-sm muted">/hr</span></div>
          <div class="kpi-meta">High-demand floodlit hours</div>
        </div>
        <div class="kpi-card">
          <div class="kpi-label">Rain-Refund Protection</div>
          <div class="kpi-value" style="font-size:19px; color:var(--sky);">${state.rules.rainPolicy === 'wallet_100' ? '100% Wallet Credit' : '100% Source Refund'}</div>
          <div class="kpi-meta">Auto-triggered on rain disruption</div>
        </div>
      </div>
    `;

    const slotCards = hours
      .map((hour) => {
        const info = S.getSlotState(turf.id, state.selectedDate, hour);
        const isSelected = selectedHours.has(hour) && info.bookable;
        const classes = ['slot-tile'];
        if (info.isPeak) classes.push('peak');
        if (!info.bookable) classes.push('disabled');
        if (info.status === 'rain_affected') classes.push('rain');
        if (info.status === 'tournament') classes.push('tournament');
        if (isSelected) classes.push('selected');

        let badgeClass = 'badge-offpeak';
        if (info.status === 'available' && info.isPeak) badgeClass = 'badge-peak';
        else if (info.status === 'booked') badgeClass = 'badge-booked';
        else if (info.status === 'split_pending') badgeClass = 'badge-split';
        else if (info.status === 'tournament') badgeClass = 'badge-tournament';
        else if (info.status === 'rain_affected' || info.status === 'maintenance') badgeClass = 'badge-rain';

        const subText = info.match
          ? `${info.match.teamA} vs ${info.match.teamB}`
          : info.booking
          ? `${info.booking.teamName}`
          : info.note || (info.isPeak ? 'Peak floodlights' : 'Standard turf');

        return `
          <button class="${classes.join(' ')}" data-hour="${hour}" ${info.bookable ? '' : 'disabled'}>
            <div style="display:flex; justify-content:space-between; align-items:center; gap:6px;">
              <span class="slot-time">${S.formatHour(hour)}</span>
              <span class="badge ${badgeClass}">${S.escapeHTML(info.label)}</span>
            </div>
            <div class="slot-price">${S.formatINR(info.price)}</div>
            <div class="slot-meta">${S.escapeHTML(subText)}</div>
          </button>
        `;
      })
      .join('');

    const selectedArray = Array.from(selectedHours).sort((a, b) => a - b);
    const totalSelectedAmount = selectedArray.reduce((sum, h) => sum + S.getSlotPrice(turf, h), 0);

    const dock = selectedArray.length
      ? `
        <div class="booking-dock">
          <div>
            <strong>${selectedArray.length} slot${selectedArray.length > 1 ? 's' : ''} selected</strong>
            <div class="text-sm muted">
              ${selectedArray.map((h) => S.formatHour(h)).join(', ')} • Total: <strong style="color:var(--emerald);">${S.formatINR(totalSelectedAmount)}</strong>
            </div>
          </div>
          <div style="display:flex; gap:8px; flex-wrap:wrap;">
            <button class="btn btn-ghost btn-sm" id="clearSlotsBtn">Clear</button>
            <button class="btn btn-primary" id="openBookModalBtn">Book / Create Split Link</button>
          </div>
        </div>
      `
      : '';

    container.innerHTML = `
      ${kpis}
      <div class="card">
        <div class="card-header">
          <div>
            <h2 class="card-title">Hourly Turf Slot Grid</h2>
            <p class="card-sub">Select one or more open slots to book instantly or generate a team split-payment link.</p>
          </div>
          <div class="field-row">
            <div class="field">
              <label for="playerDateInput">Booking Date</label>
              <input class="input" type="date" id="playerDateInput" value="${S.escapeHTML(state.selectedDate)}" />
            </div>
            <div class="field">
              <label for="playerTurfSelect">Venue / Pitch</label>
              <select class="select" id="playerTurfSelect">
                ${state.turfs
                  .map(
                    (t) =>
                      `<option value="${t.id}" ${t.id === turf.id ? 'selected' : ''}>${S.escapeHTML(t.name)}</option>`
                  )
                  .join('')}
              </select>
            </div>
          </div>
        </div>

        <div class="legend" style="margin-bottom:14px;">
          <span class="badge badge-offpeak">Off-Peak Open</span>
          <span class="badge badge-peak">Peak Pricing</span>
          <span class="badge badge-split">Split Pending</span>
          <span class="badge badge-booked">Booked</span>
          <span class="badge badge-tournament">Tournament Reserved</span>
          <span class="badge badge-rain">Rain / Maintenance</span>
        </div>

        <div class="slot-grid">${slotCards}</div>
      </div>
      ${dock}
    `;

    container.querySelector('#playerDateInput').addEventListener('change', (e) => {
      selectedHours.clear();
      S.setSelectedDate(e.target.value);
    });

    container.querySelector('#playerTurfSelect').addEventListener('change', (e) => {
      selectedHours.clear();
      S.setSelectedTurf(e.target.value);
    });

    container.querySelectorAll('.slot-tile[data-hour]:not(:disabled)').forEach((btn) => {
      btn.addEventListener('click', () => {
        const hour = Number(btn.dataset.hour);
        if (selectedHours.has(hour)) selectedHours.delete(hour);
        else selectedHours.add(hour);
        helpers.rerender();
      });
    });

    const clearBtn = container.querySelector('#clearSlotsBtn');
    if (clearBtn) {
      clearBtn.addEventListener('click', () => {
        selectedHours.clear();
        helpers.rerender();
      });
    }

    const bookBtn = container.querySelector('#openBookModalBtn');
    if (bookBtn) {
      bookBtn.addEventListener('click', () => openBookingModal(turf, selectedArray, totalSelectedAmount, helpers));
    }
  }

  function openBookingModal(turf, hours, totalAmount, helpers) {
    const state = S.getState();
    helpers.openModal(`
      <div class="modal-header">
        <div>
          <h3 style="margin:0;">Confirm Turf Booking</h3>
          <div class="text-sm muted">${S.escapeHTML(turf.name)} • ${S.escapeHTML(state.selectedDate)}</div>
        </div>
        <button class="btn btn-ghost btn-sm" id="closeModalBtn">Close</button>
      </div>
      <div style="display:flex; flex-direction:column; gap:12px;">
        <div class="field">
          <label>Team Name</label>
          <input class="input" id="bkTeamName" value="${S.escapeHTML(state.playerProfile.team)}" />
        </div>
        <div class="field">
          <label>Payment Option</label>
          <select class="select" id="bkPaymentMode">
            <option value="split">Split-Payment Link for Team</option>
            <option value="full">Pay Full Amount (${S.formatINR(totalAmount)})</option>
          </select>
        </div>
        <div class="field" id="bkSharesWrap">
          <label>Split Across Teammates (including Captain)</label>
          <select class="select" id="bkShares">
            ${[2, 4, 5, 6, 7, 8, 10]
              .map(
                (n) =>
                  `<option value="${n}" ${n === 4 ? 'selected' : ''}>${n} players (${S.formatINR(Math.round(totalAmount / n))} each)</option>`
              )
              .join('')}
          </select>
        </div>
        <div class="card" style="background:var(--bg-elevated); padding:12px;">
          <div class="text-sm muted">Cancellation &amp; Rain Policy</div>
          <div class="text-sm" style="margin-top:4px;">
            100% refund &ge; ${state.rules.fullRefundHours}h before kickoff • ${state.rules.partialRefundPercent}% refund ${state.rules.partialRefundHours}h–${state.rules.fullRefundHours}h before • Auto 100% credit on rain disruption.
          </div>
        </div>
        <button class="btn btn-primary btn-full" id="confirmBookingSubmit">Confirm Booking (${S.formatINR(totalAmount)})</button>
      </div>
    `);

    const modeSelect = document.getElementById('bkPaymentMode');
    const sharesWrap = document.getElementById('bkSharesWrap');
    modeSelect.addEventListener('change', () => {
      sharesWrap.style.display = modeSelect.value === 'split' ? 'flex' : 'none';
    });

    document.getElementById('confirmBookingSubmit').addEventListener('click', () => {
      const teamName = document.getElementById('bkTeamName').value.trim() || state.playerProfile.team;
      const paymentMode = modeSelect.value;
      const splitShares = Number(document.getElementById('bkShares').value);
      const slots = hours.map((h) => ({ turfId: turf.id, date: state.selectedDate, hour: h }));
      const created = S.createBookings(slots, {
        teamName,
        captainName: state.playerProfile.name,
        paymentMode,
        splitShares
      });
      selectedHours.clear();
      helpers.closeModal();
      helpers.toast(
        paymentMode === 'split'
          ? `Split-payment link created for ${created.length} slot(s)!`
          : `Confirmed ${created.length} booking(s) for ${teamName}!`
      );
      if (paymentMode === 'split' && created[0]) {
        openSplitPayModal(created[0].id, helpers);
      }
    });
  }

  function renderBookings(container, helpers) {
    const state = S.getState();
    const myBookings = state.bookings.filter((b) => b.captainName === state.playerProfile.name);

    const rows = myBookings
      .map((b) => {
        const turf = S.getTurf(b.turfId);
        let statusBadge = '<span class="badge badge-offpeak">Confirmed</span>';
        if (b.status === 'split_pending') {
          statusBadge = `<span class="badge badge-split">Split ${b.splitPaidShares}/${b.splitTotalShares} Paid</span>`;
        } else if (b.status === 'cancelled') {
          statusBadge = `<span class="badge badge-booked">Cancelled (${S.formatINR(b.refundAmount)} refunded)</span>`;
        } else if (b.status === 'rain_refunded') {
          statusBadge = `<span class="badge badge-rain">Rain Refunded (${S.formatINR(b.refundAmount)})</span>`;
        }

        const pct = Math.round((b.splitPaidShares / b.splitTotalShares) * 100);
        const canAct = b.status === 'confirmed' || b.status === 'split_pending';

        return `
          <tr>
            <td>
              <strong>${S.escapeHTML(b.id)}</strong>
              <div class="text-sm muted">${S.escapeHTML(b.teamName)}</div>
            </td>
            <td>
              <div>${S.escapeHTML(turf.name)}</div>
              <div class="text-sm muted">${S.escapeHTML(b.date)} • ${S.formatHour(b.hour)}</div>
            </td>
            <td>
              <strong>${S.formatINR(b.amount)}</strong>
              <div><span class="badge ${b.isPeak ? 'badge-peak' : 'badge-offpeak'}">${b.isPeak ? 'Peak' : 'Off-Peak'}</span></div>
            </td>
            <td style="min-width:170px;">
              ${statusBadge}
              ${
                b.paymentMode === 'split' && canAct
                  ? `<div class="progress-track" style="margin-top:6px;"><div class="progress-fill" style="width:${pct}%"></div></div>`
                  : ''
              }
              ${b.refundNote ? `<div class="text-sm muted" style="margin-top:4px;">${S.escapeHTML(b.refundNote)}</div>` : ''}
            </td>
            <td>
              <div style="display:flex; gap:6px; flex-wrap:wrap;">
                ${
                  b.paymentMode === 'split' && canAct
                    ? `<button class="btn btn-ghost btn-sm" data-split-id="${b.id}">Split Link</button>`
                    : ''
                }
                ${
                  canAct
                    ? `<button class="btn btn-danger btn-sm" data-cancel-id="${b.id}">Cancel</button>`
                    : '<span class="text-sm muted">Closed</span>'
                }
              </div>
            </td>
          </tr>
        `;
      })
      .join('');

    const walletTxns = state.playerProfile.walletHistory
      .slice(0, 5)
      .map(
        (tx) => `
        <div class="event-item">
          <div>
            <strong>${S.escapeHTML(tx.label)}</strong>
            <div class="text-sm muted">${S.escapeHTML(tx.date)} • ${S.escapeHTML(tx.id)}</div>
          </div>
          <strong style="color:var(--emerald);">+${S.formatINR(tx.amount)}</strong>
        </div>
      `
      )
      .join('');

    container.innerHTML = `
      <div class="grid-2">
        <div class="card">
          <div class="card-header">
            <div>
              <h2 class="card-title">TurfArena Wallet &amp; Rain Credits</h2>
              <p class="card-sub">Instant refunds from rain disruptions and early cancellations land here.</p>
            </div>
            <div style="font-size:26px; font-weight:800; color:var(--emerald);">${S.formatINR(state.playerProfile.walletBalance)}</div>
          </div>
          <div class="event-feed">${walletTxns || '<div class="muted text-sm">No refund transactions yet.</div>'}</div>
        </div>
        <div class="card">
          <div class="card-header">
            <div>
              <h2 class="card-title">Active Cancellation &amp; Rain Rules</h2>
              <p class="card-sub">Configured live by Turf Owner</p>
            </div>
          </div>
          <div style="display:flex; flex-direction:column; gap:10px; font-size:13px;">
            <div class="event-item"><span>&ge; ${state.rules.fullRefundHours} hours before slot</span><strong style="color:var(--emerald);">100% Refund</strong></div>
            <div class="event-item"><span>${state.rules.partialRefundHours}–${state.rules.fullRefundHours} hours before slot</span><strong style="color:var(--amber);">${state.rules.partialRefundPercent}% Refund</strong></div>
            <div class="event-item"><span>&lt; ${state.rules.partialRefundHours} hours before slot</span><strong style="color:var(--rose);">0% Refund</strong></div>
            <div class="event-item"><span>Rain-Affected Slot</span><strong style="color:var(--sky);">${state.rules.rainPolicy === 'wallet_100' ? '100% Wallet Credit' : '100% Source Refund'}</strong></div>
          </div>
        </div>
      </div>

      <div class="card">
        <div class="card-header">
          <div>
            <h2 class="card-title">My Bookings &amp; Team Split-Payment Links</h2>
            <p class="card-sub">Share split links with teammates or simulate teammate payments in real time.</p>
          </div>
        </div>
        <div class="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Booking</th>
                <th>Turf &amp; Slot</th>
                <th>Amount</th>
                <th>Status</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>${rows || '<tr><td colspan="5" class="muted">No bookings found.</td></tr>'}</tbody>
          </table>
        </div>
      </div>
    `;

    container.querySelectorAll('[data-split-id]').forEach((btn) => {
      btn.addEventListener('click', () => openSplitPayModal(btn.dataset.splitId, helpers));
    });

    container.querySelectorAll('[data-cancel-id]').forEach((btn) => {
      btn.addEventListener('click', () => openCancelModal(btn.dataset.cancelId, helpers));
    });
  }

  function openSplitPayModal(bookingId, helpers) {
    const state = S.getState();
    const b = state.bookings.find((item) => item.id === bookingId);
    if (!b) return;
    const turf = S.getTurf(b.turfId);

    const teammateRows = b.teammates
      .map(
        (tm, idx) => `
        <div class="event-item">
          <div>
            <strong>${S.escapeHTML(tm.name)}</strong>
            <div class="text-sm muted">${S.formatINR(tm.amount)} share</div>
          </div>
          ${
            tm.paid
              ? '<span class="badge badge-offpeak">Paid</span>'
              : `<button class="btn btn-primary btn-sm" data-pay-share="${idx}">Simulate Pay</button>`
          }
        </div>
      `
      )
      .join('');

    const rawLink = b.splitToken ? `/pay/${b.splitToken}` : b.splitLink || '';
    const publicUrl = rawLink
      ? rawLink.startsWith('http')
        ? rawLink
        : `${window.location.origin}${rawLink.startsWith('/') ? '' : '/'}${rawLink}`
      : '';
    const shareMessage = publicUrl
      ? `Hey team! Please pay your share for our TurfArena booking (${b.id}) at ${turf.name} on ${b.date} at ${S.formatHour(b.hour)}.\nPay here: ${publicUrl}`
      : '';

    helpers.openModal(`
      <div class="modal-header">
        <div>
          <h3 style="margin:0;">Team Split-Payment Link</h3>
          <div class="text-sm muted">${S.escapeHTML(b.id)} • ${S.escapeHTML(turf.name)} (${S.formatHour(b.hour)})</div>
        </div>
        <button class="btn btn-ghost btn-sm" id="closeModalBtn">Close</button>
      </div>
      <div style="display:flex; flex-direction:column; gap:12px;">
        <div style="display:flex; gap:8px; flex-wrap:wrap;">
          <input class="input" style="flex:1; min-width:200px;" readonly value="${S.escapeHTML(publicUrl)}" id="splitUrlInput" aria-label="Public split-payment URL" />
          <button class="btn btn-ghost" id="copySplitLinkBtn" ${publicUrl ? '' : 'disabled'}>Copy Link</button>
          <button class="btn btn-primary" id="shareWhatsAppBtn" ${publicUrl ? '' : 'disabled'}>Share on WhatsApp</button>
        </div>
        <div id="splitLinkFeedback" class="text-sm" style="display:none;"></div>
        <div style="background:rgba(255,255,255,0.03); border:1px solid var(--border); border-radius:8px; padding:10px;">
          <div class="text-sm muted" style="margin-bottom:4px;">WhatsApp Share Message Preview</div>
          <div id="shareMessagePreview" class="text-sm" style="white-space:pre-wrap; word-break:break-word;">${S.escapeHTML(shareMessage || 'Payment link unavailable for this booking.')}</div>
        </div>
        <div>
          <div style="display:flex; justify-content:space-between; font-size:12.5px; margin-bottom:6px;">
            <span>Progress: <strong>${b.splitPaidShares}/${b.splitTotalShares}</strong> shares paid</span>
            <strong>${S.formatINR(b.amount)} total</strong>
          </div>
          <div class="progress-track">
            <div class="progress-fill" style="width:${Math.round((b.splitPaidShares / b.splitTotalShares) * 100)}%"></div>
          </div>
        </div>
        <div class="event-feed">${teammateRows}</div>
      </div>
    `);

    const feedbackEl = document.getElementById('splitLinkFeedback');
    function showSplitFeedback(msg, isError = false) {
      if (feedbackEl) {
        feedbackEl.textContent = msg;
        feedbackEl.style.display = 'block';
        feedbackEl.style.color = isError ? 'var(--danger, #f87171)' : 'var(--primary, #10b981)';
      }
      helpers.toast(msg);
    }

    document.getElementById('copySplitLinkBtn').addEventListener('click', async () => {
      if (!publicUrl) {
        showSplitFeedback('No payment link available to copy.', true);
        return;
      }
      try {
        if (navigator.clipboard && navigator.clipboard.writeText) {
          await navigator.clipboard.writeText(publicUrl);
        } else {
          const input = document.getElementById('splitUrlInput');
          input.select();
          document.execCommand('copy');
        }
        showSplitFeedback('Split-payment link copied to clipboard!');
      } catch (_err) {
        showSplitFeedback('Could not copy link. Please copy it manually.', true);
      }
    });

    document.getElementById('shareWhatsAppBtn').addEventListener('click', () => {
      if (!publicUrl) {
        showSplitFeedback('No payment link available to share.', true);
        return;
      }
      const waUrl = `https://wa.me/?text=${encodeURIComponent(shareMessage)}`;
      window.open(waUrl, '_blank', 'noopener,noreferrer');
      showSplitFeedback('Opening WhatsApp share...');
    });

    document.querySelectorAll('[data-pay-share]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const idx = Number(btn.dataset.payShare);
        const updated = S.paySplitShare(b.id, idx);
        helpers.toast(
          updated.status === 'confirmed'
            ? `All shares paid! Booking ${b.id} is now Confirmed.`
            : `Teammate payment received (${updated.splitPaidShares}/${updated.splitTotalShares}).`
        );
        openSplitPayModal(b.id, helpers);
      });
    });
  }

  function openCancelModal(bookingId, helpers) {
    const state = S.getState();
    const b = state.bookings.find((item) => item.id === bookingId);
    if (!b) return;
    const calc = S.calculateCancellationRefund(b);

    helpers.openModal(`
      <div class="modal-header">
        <div>
          <h3 style="margin:0;">Cancel Booking ${S.escapeHTML(b.id)}</h3>
          <div class="text-sm muted">${S.escapeHTML(b.date)} • ${S.formatHour(b.hour)}</div>
        </div>
        <button class="btn btn-ghost btn-sm" id="closeModalBtn">Close</button>
      </div>
      <div style="display:flex; flex-direction:column; gap:12px;">
        <div class="card" style="background:var(--bg-elevated); padding:14px;">
          <div class="text-sm muted">Calculated Refund Breakdown</div>
          <div style="font-size:24px; font-weight:800; color:var(--emerald); margin:6px 0;">${S.formatINR(calc.refundAmount)}</div>
          <div class="text-sm">${S.escapeHTML(calc.ruleApplied)} (~${calc.hoursLeft}h remaining)</div>
        </div>
        <div style="display:flex; gap:10px; justify-content:flex-end;">
          <button class="btn btn-ghost" id="keepBookingBtn">Keep Slot</button>
          <button class="btn btn-danger" id="confirmCancelBtn">Confirm Cancellation</button>
        </div>
      </div>
    `);

    document.getElementById('keepBookingBtn').addEventListener('click', helpers.closeModal);
    document.getElementById('confirmCancelBtn').addEventListener('click', () => {
      const res = S.cancelBooking(b.id);
      helpers.closeModal();
      helpers.toast(`Booking cancelled. ${S.formatINR(res.calc.refundAmount)} credited.`, 'warn');
    });
  }

  function renderTournaments(container) {
    const state = S.getState();
    const trn = state.tournament;
    const liveMatch =
      trn.matches.find((m) => m.status === 'live') ||
      trn.matches.find((m) => m.status === 'completed') ||
      trn.matches[0];

    const roundsMap = new Map();
    trn.matches.forEach((m) => {
      if (!roundsMap.has(m.round)) roundsMap.set(m.round, { label: m.roundLabel, matches: [] });
      roundsMap.get(m.round).matches.push(m);
    });

    const bracketHtml = Array.from(roundsMap.values())
      .map(
        (round) => `
        <div class="bracket-round">
          <div class="bracket-round-title">${S.escapeHTML(round.label)}</div>
          <div class="bracket-matches">
            ${round.matches
              .map(
                (m) => `
              <div class="match-box ${m.status === 'live' ? 'live' : ''}">
                <div class="match-head">
                  <span>Match #${m.matchNo} • ${S.formatHour(m.hour)}</span>
                  ${
                    m.status === 'live'
                      ? '<span class="badge badge-live">LIVE</span>'
                      : m.status === 'completed'
                      ? '<span class="badge badge-offpeak">FT</span>'
                      : '<span class="badge badge-booked">Upcoming</span>'
                  }
                </div>
                <div class="team-line ${m.winner === m.teamA ? 'winner' : ''}">
                  <span>${S.escapeHTML(m.teamA)}</span>
                  <span class="team-score">${m.scoreA}</span>
                </div>
                <div class="team-line ${m.winner === m.teamB ? 'winner' : ''}">
                  <span>${S.escapeHTML(m.teamB)}</span>
                  <span class="team-score">${m.scoreB}</span>
                </div>
              </div>
            `
              )
              .join('')}
          </div>
        </div>
      `
      )
      .join('');

    const scorecardHtml = liveMatch
      ? `
        <div class="card">
          <div class="card-header">
            <div>
              <h2 class="card-title">Live Match Scorecard — ${S.escapeHTML(liveMatch.roundLabel)}</h2>
              <p class="card-sub">${S.escapeHTML(trn.name)} • ${S.escapeHTML(S.getTurf(liveMatch.turfId).name)} (${S.formatHour(liveMatch.hour)})</p>
            </div>
            <span class="badge ${liveMatch.status === 'live' ? 'badge-live' : 'badge-offpeak'}">
              ${liveMatch.status === 'live' ? 'LIVE NOW' : liveMatch.status.toUpperCase()}
            </span>
          </div>
          <div class="scoreboard-hero">
            <div>
              <div class="muted text-sm">Home / Side A</div>
              <h3 style="margin:6px 0 0;">${S.escapeHTML(liveMatch.teamA)}</h3>
            </div>
            <div class="score-big">${liveMatch.scoreA} : ${liveMatch.scoreB}</div>
            <div>
              <div class="muted text-sm">Away / Side B</div>
              <h3 style="margin:6px 0 0;">${S.escapeHTML(liveMatch.teamB)}</h3>
            </div>
          </div>
          <div style="margin-top:14px;">
            <div class="section-caption" style="padding:0;">Match Commentary &amp; Events</div>
            <div class="event-feed">
              ${
                liveMatch.events.length
                  ? [...liveMatch.events]
                      .reverse()
                      .map(
                        (ev) => `
                    <div class="event-item">
                      <span><strong>${ev.minute}'</strong> • ${S.escapeHTML(ev.type)} — ${S.escapeHTML(ev.detail)}</span>
                      <span class="badge badge-tournament">${S.escapeHTML(ev.team)}</span>
                    </div>
                  `
                      )
                      .join('')
                  : '<div class="text-sm muted">No match events logged yet.</div>'
              }
            </div>
          </div>
        </div>
      `
      : '';

    container.innerHTML = `
      ${scorecardHtml}
      <div class="card">
        <div class="card-header">
          <div>
            <h2 class="card-title">${S.escapeHTML(trn.name)} — Knockout Bracket</h2>
            <p class="card-sub">${S.escapeHTML(trn.sport)} • ${trn.format}-Team Knockout • Updates automatically as Tournament Admin scores matches.</p>
          </div>
        </div>
        <div class="bracket-scroll">
          <div class="bracket-board">${bracketHtml}</div>
        </div>
      </div>
    `;
  }

  global.PlayerDashboard = { getTabs, render };
})(window);

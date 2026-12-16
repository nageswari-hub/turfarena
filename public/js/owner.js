(function (global) {
  const S = global.TurfStore;

  function getTabs(state) {
    const rainCount = Object.values(state.slotOverrides).filter(
      (o) => o.status === 'rain_affected'
    ).length;
    const pendingBulk = (state.tournament?.bulkSlotRequests || []).filter((r) => r.status === 'pending').length;
    return [
      { id: 'analytics', label: 'Venue Occupancy Analytics', badge: '' },
      { id: 'inventory', label: 'Slot Grid & Peak Pricing', badge: '' },
      { id: 'bulk-approvals', label: 'Bulk Slot Approvals', badge: pendingBulk ? `${pendingBulk}` : '', badgeType: pendingBulk ? 'live' : '' },
      { id: 'rules', label: 'Cancellation & Rain Rules', badge: rainCount ? `${rainCount} rain` : '' },
      { id: 'venue', label: 'Venue Profile', badge: '' }
    ];
  }

  function render(tab, container, helpers) {
    if (tab === 'inventory') {
      renderInventory(container, helpers);
    } else if (tab === 'bulk-approvals') {
      renderBulkApprovals(container, helpers);
    } else if (tab === 'rules') {
      renderRules(container, helpers);
    } else if (tab === 'venue') {
      renderVenueProfile(container, helpers);
    } else {
      renderAnalytics(container, helpers);
    }
  }

  function renderAnalytics(container) {
    const state = S.getState();
    const stats = S.computeAnalytics();
    const peakPct = stats.totalRevenue
      ? Math.round((stats.peakRevenue / stats.totalRevenue) * 100)
      : 0;

    const turfBars = stats.byTurf
      .map(
        (t) => `
        <div class="bar-row">
          <div class="bar-meta">
            <span><strong>${S.escapeHTML(t.name)}</strong></span>
            <span>${t.occupancyPct}% occupied • <strong>${S.formatINR(t.revenue)}</strong></span>
          </div>
          <div class="progress-track">
            <div class="progress-fill" style="width:${t.occupancyPct}%"></div>
          </div>
        </div>
      `
      )
      .join('');

    const timeBlocks = [
      { label: '06–09h', hours: [6, 7, 8] },
      { label: '09–12h', hours: [9, 10, 11] },
      { label: '12–15h', hours: [12, 13, 14] },
      { label: '15–18h', hours: [15, 16, 17] },
      { label: '18–21h', hours: [18, 19, 20] },
      { label: '21–24h', hours: [21, 22, 23] }
    ];

    const heatmapRows = state.turfs
      .map((turf) => {
        const cells = timeBlocks
          .map((block) => {
            const occupied = block.hours.filter((h) => {
              const slot = S.getSlotState(turf.id, state.selectedDate, h);
              return slot.status === 'booked' || slot.status === 'split_pending' || slot.status === 'tournament';
            }).length;
            const pct = Math.round((occupied / block.hours.length) * 100);
            let bg = 'rgba(148, 163, 184, 0.12)';
            let color = 'var(--text-muted)';
            if (pct >= 67) {
              bg = 'rgba(16, 185, 129, 0.35)';
              color = '#a7f3d0';
            } else if (pct >= 33) {
              bg = 'rgba(245, 158, 11, 0.28)';
              color = '#fde68a';
            }
            return `<div class="heat-cell" style="background:${bg}; color:${color};">${pct}%</div>`;
          })
          .join('');
        return `
          <div style="font-weight:600; font-size:12px;">${S.escapeHTML(turf.name.split('—')[0].trim())}</div>
          ${cells}
        `;
      })
      .join('');

    const recentRows = state.bookings
      .slice(0, 8)
      .map((b) => {
        const turf = S.getTurf(b.turfId);
        let badge = '<span class="badge badge-offpeak">Confirmed</span>';
        if (b.status === 'split_pending') {
          badge = `<span class="badge badge-split">Split ${b.splitPaidShares}/${b.splitTotalShares}</span>`;
        } else if (b.status === 'rain_refunded') {
          badge = `<span class="badge badge-rain">Rain Refunded</span>`;
        } else if (b.status === 'cancelled') {
          badge = '<span class="badge badge-booked">Cancelled</span>';
        }
        return `
          <tr>
            <td><strong>${S.escapeHTML(b.id)}</strong><div class="text-sm muted">${S.escapeHTML(b.teamName)}</div></td>
            <td>${S.escapeHTML(turf.name.split('—')[0].trim())} • ${S.escapeHTML(b.date)} (${S.formatHour(b.hour)})</td>
            <td>${b.paymentMode === 'split' ? 'Split Link' : 'Full Pay'}</td>
            <td><strong>${S.formatINR(b.amount)}</strong></td>
            <td>${badge}</td>
          </tr>
        `;
      })
      .join('');

    container.innerHTML = `
      <div class="kpi-grid">
        <div class="kpi-card">
          <div class="kpi-label">Active Booking Revenue</div>
          <div class="kpi-value" style="color:var(--emerald);">${S.formatINR(stats.totalRevenue)}</div>
          <div class="kpi-meta">${stats.activeCount} active bookings (${stats.splitBookingsCount} split-pay)</div>
        </div>
        <div class="kpi-card">
          <div class="kpi-label">Today's Venue Occupancy (${S.escapeHTML(state.selectedDate)})</div>
          <div class="kpi-value" style="color:var(--amber);">${stats.occupancyPct}%</div>
          <div class="kpi-meta">${stats.bookedTodayCount} of ${stats.totalSlotCapacityToday} hourly slots filled</div>
        </div>
        <div class="kpi-card">
          <div class="kpi-label">Peak vs Off-Peak Share</div>
          <div class="kpi-value" style="color:var(--sky);">${peakPct}% <span class="text-sm muted">Peak</span></div>
          <div class="kpi-meta">${S.formatINR(stats.peakRevenue)} peak / ${S.formatINR(stats.offPeakRevenue)} off-peak</div>
        </div>
        <div class="kpi-card">
          <div class="kpi-label">Refunds &amp; Rain Credits Issued</div>
          <div class="kpi-value" style="color:var(--rose);">${S.formatINR(stats.refundsIssued)}</div>
          <div class="kpi-meta">${stats.rainRefundCount} rain-protected booking(s)</div>
        </div>
      </div>

      <div class="grid-2">
        <div class="card">
          <div class="card-header">
            <div>
              <h2 class="card-title">Pitch-Wise Occupancy &amp; Revenue</h2>
              <p class="card-sub">Live utilization for ${S.escapeHTML(state.selectedDate)} including tournament reservations.</p>
            </div>
          </div>
          ${turfBars}
        </div>

        <div class="card">
          <div class="card-header">
            <div>
              <h2 class="card-title">Hourly Occupancy Heatmap</h2>
              <p class="card-sub">Utilization density across 3-hour blocks for ${S.escapeHTML(state.selectedDate)}.</p>
            </div>
          </div>
          <div class="heatmap-grid">
            <div></div>
            ${timeBlocks.map((b) => `<div class="muted" style="text-align:center; font-weight:600;">${b.label}</div>`).join('')}
            ${heatmapRows}
          </div>
        </div>
      </div>

      <div class="card">
        <div class="card-header">
          <div>
            <h2 class="card-title">Bookings &amp; Split-Payment Ledger</h2>
            <p class="card-sub">Track full payments, pending team splits, and automated rain refunds.</p>
          </div>
        </div>
        <div class="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Booking</th>
                <th>Pitch &amp; Slot</th>
                <th>Mode</th>
                <th>Amount</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>${recentRows}</tbody>
          </table>
        </div>
      </div>
    `;
  }

  function renderBulkApprovals(container, helpers) {
    const state = S.getState();
    const requests = state.tournament?.bulkSlotRequests || [];
    container.innerHTML = `
      <div class="card">
        <div class="card-header">
          <div>
            <h2 class="card-title">Bulk Tournament Slot Approval Queue</h2>
            <p class="card-sub">Review multi-slot tournament requests from admins and approve or reject them.</p>
          </div>
        </div>
        ${
          requests.length === 0
            ? '<div class="text-sm muted" style="padding:12px 0;">No bulk slot approval requests yet.</div>'
            : `<div style="display:flex; flex-direction:column; gap:10px;">
                ${requests
                  .map((r) => {
                    const reqId = r._id || r.id;
                    const badgeClass =
                      r.status === 'approved' ? 'badge-offpeak' : r.status === 'rejected' ? 'badge-live' : 'badge-booked';
                    return `
                      <div class="card" style="background:var(--bg-elevated); padding:12px 14px; display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:10px;">
                        <div>
                          <div style="font-weight:700;">${S.escapeHTML(S.getTurf(r.turfId).name)}</div>
                          <div class="text-sm muted">Slots: ${r.slots.map((s) => `${S.escapeHTML(s.date)} ${s.hour}:00`).join(', ')}</div>
                          ${r.note ? `<div class="text-sm muted">Note: ${S.escapeHTML(r.note)}</div>` : ''}
                          <div style="margin-top:6px;">
                            <span class="badge ${badgeClass}">${S.escapeHTML(r.status.toUpperCase())}</span>
                            ${r.decidedBy ? `<span class="text-sm muted" style="margin-left:8px;">By ${S.escapeHTML(r.decidedBy)}</span>` : ''}
                          </div>
                        </div>
                        <div style="display:flex; gap:8px;">
                          <button class="btn btn-primary btn-sm" data-bulk-approve="${S.escapeHTML(reqId)}" ${r.status !== 'pending' ? 'disabled' : ''}>Approve</button>
                          <button class="btn btn-danger btn-sm" data-bulk-reject="${S.escapeHTML(reqId)}" ${r.status !== 'pending' ? 'disabled' : ''}>Reject</button>
                        </div>
                      </div>
                    `;
                  })
                  .join('')}
              </div>`
        }
      </div>
    `;

    container.querySelectorAll('[data-bulk-approve]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        try {
          await S.decideBulkSlotRequest(btn.dataset.bulkApprove, 'approved');
          helpers.toast('Bulk slot request approved and bookings confirmed!');
        } catch (err) {
          helpers.toast(err?.message || 'Failed to approve request.', 'error');
        }
      });
    });

    container.querySelectorAll('[data-bulk-reject]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        try {
          await S.decideBulkSlotRequest(btn.dataset.bulkReject, 'rejected');
          helpers.toast('Bulk slot request rejected.');
        } catch (err) {
          helpers.toast(err?.message || 'Failed to reject request.', 'error');
        }
      });
    });
  }

  function renderInventory(container, helpers) {
    const state = S.getState();
    const turf = S.getTurf(state.selectedTurfId);
    const hours = S.getOperatingHours();

    const slotControls = hours
      .map((hour) => {
        const info = S.getSlotState(turf.id, state.selectedDate, hour);
        let actionBtn = '';
        if (info.status === 'maintenance' || info.status === 'rain_affected') {
          actionBtn = `<button class="btn btn-ghost btn-sm" data-owner-slot="${hour}" data-mode="clear">Reopen Slot</button>`;
        } else if (info.status !== 'tournament') {
          actionBtn = `
            <div style="display:flex; gap:4px; margin-top:4px;">
              <button class="btn btn-ghost btn-sm" style="flex:1;" data-owner-slot="${hour}" data-mode="maintenance">Block</button>
              <button class="btn btn-danger btn-sm" style="flex:1;" data-owner-slot="${hour}" data-mode="rain_affected">Rain</button>
            </div>
          `;
        }

        const badgeClass =
          info.status === 'rain_affected' || info.status === 'maintenance'
            ? 'badge-rain'
            : info.status === 'tournament'
            ? 'badge-tournament'
            : info.status === 'booked'
            ? 'badge-booked'
            : info.status === 'split_pending'
            ? 'badge-split'
            : info.isPeak
            ? 'badge-peak'
            : 'badge-offpeak';

        return `
          <div class="slot-tile ${info.isPeak ? 'peak' : ''} ${info.status === 'rain_affected' ? 'rain' : ''}" style="cursor:default;">
            <div style="display:flex; justify-content:space-between; align-items:center;">
              <span class="slot-time">${S.formatHour(hour)}</span>
              <span class="badge ${badgeClass}">${S.escapeHTML(info.label)}</span>
            </div>
            <div class="slot-price">${S.formatINR(info.price)}</div>
            ${actionBtn}
          </div>
        `;
      })
      .join('');

    container.innerHTML = `
      <div class="card">
        <div class="card-header">
          <div>
            <h2 class="card-title">Peak &amp; Off-Peak Pricing Configuration</h2>
            <p class="card-sub">Changes reflect immediately in the Player / Captain Slot Grid.</p>
          </div>
          <div class="field-row">
            <div class="field">
              <label>Date</label>
              <input class="input" type="date" id="ownerDateInput" value="${S.escapeHTML(state.selectedDate)}" />
            </div>
            <div class="field">
              <label>Turf</label>
              <select class="select" id="ownerTurfSelect">
                ${state.turfs
                  .map(
                    (t) =>
                      `<option value="${t.id}" ${t.id === turf.id ? 'selected' : ''}>${S.escapeHTML(t.name)}</option>`
                  )
                  .join('')}
              </select>
            </div>
            <button type="button" class="btn btn-ghost" id="managePitchesBtn">Manage Pitches</button>
          </div>
        </div>

        <form id="pricingForm" class="field-row">
          <div class="field">
            <label>Off-Peak Rate (₹/hr)</label>
            <input class="input" type="number" id="offPeakRateInput" value="${turf.offPeakRate}" />
          </div>
          <div class="field">
            <label>Peak Rate (₹/hr)</label>
            <input class="input" type="number" id="peakRateInput" value="${turf.peakRate}" />
          </div>
          <div class="field">
            <label for="taxPercentInput">Tax (%)</label>
            <input class="input" type="number" id="taxPercentInput" min="0" max="100" step="any" placeholder="Not configured" value="${turf.taxPercent ?? ''}" />
          </div>
          <div class="field">
            <label>Peak Start Hour (0–23)</label>
            <input class="input" type="number" id="peakStartInput" value="${turf.peakStart}" />
          </div>
          <div class="field">
            <label>Peak End Hour (0–23)</label>
            <input class="input" type="number" id="peakEndInput" value="${turf.peakEnd}" />
          </div>
          <button type="submit" class="btn btn-amber">Save Pricing Rules</button>
        </form>
        <div id="pricingError" class="text-sm" style="color:var(--rose); margin-top:8px; display:none;"></div>
        <div id="pricingPreview" style="display:flex; flex-wrap:wrap; gap:6px; margin-top:12px;"></div>
      </div>

      <div class="card">
        <div class="card-header">
          <div>
            <h2 class="card-title">Owner Slot Control Grid — ${S.escapeHTML(turf.name)}</h2>
            <p class="card-sub">Block slots for maintenance or mark individual hours as Rain-Affected (auto-refunds booked teams).</p>
          </div>
        </div>
        <div class="slot-grid">${slotControls}</div>
      </div>
    `;

    container.querySelector('#ownerDateInput').addEventListener('change', (e) => {
      S.setSelectedDate(e.target.value);
    });
    container.querySelector('#ownerTurfSelect').addEventListener('change', (e) => {
      S.setSelectedTurf(e.target.value);
    });
    container.querySelector('#managePitchesBtn').addEventListener('click', () => {
      openManagePitchesModal(helpers);
    });

    const renderPricingPreview = () => {
      const off = Number(container.querySelector('#offPeakRateInput').value);
      const pk = Number(container.querySelector('#peakRateInput').value);
      const st = Number(container.querySelector('#peakStartInput').value);
      const en = Number(container.querySelector('#peakEndInput').value);
      const errEl = container.querySelector('#pricingError');
      const prevEl = container.querySelector('#pricingPreview');

      let errMsg = '';
      if (!Number.isFinite(off) || off <= 0 || !Number.isFinite(pk) || pk <= 0) {
        errMsg = 'Rates must be positive numbers (> 0).';
      } else if (pk < off) {
        errMsg = 'Peak rate must be >= off-peak rate.';
      } else if (!Number.isInteger(st) || !Number.isInteger(en) || st < 0 || en > 23 || st > en) {
        errMsg = 'Peak hours must be integers in 0–23 with start <= end.';
      }

      if (errMsg) {
        errEl.textContent = errMsg;
        errEl.style.display = 'block';
        prevEl.innerHTML = '';
        return false;
      }

      errEl.style.display = 'none';
      prevEl.innerHTML = hours
        .map((h) => {
          const isPk = h >= st && h <= en;
          return `<span class="badge ${isPk ? 'badge-peak' : 'badge-offpeak'}">${String(h).padStart(2, '0')}h: ${S.formatINR(isPk ? pk : off)}</span>`;
        })
        .join('');
      return true;
    };

    ['#offPeakRateInput', '#peakRateInput', '#peakStartInput', '#peakEndInput'].forEach((sel) => {
      container.querySelector(sel).addEventListener('input', renderPricingPreview);
    });
    renderPricingPreview();

    container.querySelector('#pricingForm').addEventListener('submit', (e) => {
      e.preventDefault();
      if (!renderPricingPreview()) {
        helpers.toast('Fix pricing validation errors before saving.', 'danger');
        return;
      }
      try {
        S.updateTurfPricing(turf.id, {
          offPeakRate: container.querySelector('#offPeakRateInput').value,
          peakRate: container.querySelector('#peakRateInput').value,
          taxPercent: container.querySelector('#taxPercentInput').value,
          peakStart: container.querySelector('#peakStartInput').value,
          peakEnd: container.querySelector('#peakEndInput').value
        });
        helpers.toast(`Updated peak/off-peak rates for ${turf.name}`);
      } catch (err) {
        helpers.toast(err.message, 'danger');
      }
    });

    container.querySelectorAll('[data-owner-slot]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const hour = Number(btn.dataset.ownerSlot);
        const mode = btn.dataset.mode;
        const res = S.toggleSlotOverride(turf.id, state.selectedDate, hour, mode);
        if (res.cleared) {
          helpers.toast(`Reopened ${S.formatHour(hour)} on ${turf.name}`);
        } else if (mode === 'rain_affected') {
          helpers.toast(
            `Marked ${S.formatHour(hour)} Rain-Affected. Auto-refunded ${res.refundedCount} booking(s).`,
            'warn'
          );
        } else {
          helpers.toast(`Marked ${S.formatHour(hour)} under Maintenance.`);
        }
      });
    });
  }

  function renderRules(container, helpers) {
    const state = S.getState();

    container.innerHTML = `
      <div class="grid-2">
        <div class="card">
          <div class="card-header">
            <div>
              <h2 class="card-title">Cancellation &amp; Rain-Refund Policy</h2>
              <p class="card-sub">Rules enforced automatically on Player cancellations and weather triggers.</p>
            </div>
          </div>
          <form id="rulesForm" style="display:flex; flex-direction:column; gap:12px;">
            <div class="field">
              <label>100% Refund Cutoff (hours before slot)</label>
              <input class="input" type="number" min="1" max="72" id="fullHoursInput" value="${state.rules.fullRefundHours}" />
            </div>
            <div class="field">
              <label>Partial Refund Cutoff (hours before slot)</label>
              <input class="input" type="number" min="1" max="48" id="partialHoursInput" value="${state.rules.partialRefundHours}" />
            </div>
            <div class="field">
              <label>Partial Refund Percentage (%)</label>
              <input class="input" type="number" min="0" max="100" id="partialPctInput" value="${state.rules.partialRefundPercent}" />
            </div>
            <div class="field">
              <label>Rain Disruption Compensation Mode</label>
              <select class="select" id="rainPolicySelect">
                <option value="wallet_100" ${state.rules.rainPolicy === 'wallet_100' ? 'selected' : ''}>100% Instant TurfArena Wallet Credit</option>
                <option value="original_100" ${state.rules.rainPolicy === 'original_100' ? 'selected' : ''}>100% Original Payment Source Refund</option>
              </select>
            </div>
            <label style="display:flex; align-items:center; gap:8px; font-size:13px; cursor:pointer;">
              <input type="checkbox" id="rainAutoCheckbox" ${state.rules.rainAutoRefund ? 'checked' : ''} />
              Auto-issue rain refunds immediately when slots are marked Rain-Affected
            </label>
            <button type="submit" class="btn btn-amber">Save Refund Rules</button>
          </form>
        </div>

        <div class="card">
          <div class="card-header">
            <div>
              <h2 class="card-title">Declare Rain Disruption Window</h2>
              <p class="card-sub">One-click weather trigger for waterlogged pitches. Blocks slots &amp; refunds booked captains.</p>
            </div>
          </div>
          <form id="rainWindowForm" style="display:flex; flex-direction:column; gap:12px;">
            <div class="field">
              <label>Turf / Pitch</label>
              <select class="select" id="rainTurfSelect">
                ${state.turfs
                  .map(
                    (t) =>
                      `<option value="${t.id}" ${t.id === state.selectedTurfId ? 'selected' : ''}>${S.escapeHTML(t.name)}</option>`
                  )
                  .join('')}
              </select>
            </div>
            <div class="field">
              <label>Date</label>
              <input class="input" type="date" id="rainDateInput" value="${S.escapeHTML(state.selectedDate)}" />
            </div>
            <div class="field-row">
              <div class="field" style="flex:1;">
                <label>From Hour</label>
                <input class="input" type="number" min="6" max="23" id="rainStartInput" value="18" />
              </div>
              <div class="field" style="flex:1;">
                <label>To Hour</label>
                <input class="input" type="number" min="6" max="23" id="rainEndInput" value="20" />
              </div>
            </div>
            <button type="submit" class="btn btn-danger">Trigger Rain Disruption &amp; Auto-Refund</button>
          </form>
        </div>
      </div>
    `;

    container.querySelector('#rulesForm').addEventListener('submit', (e) => {
      e.preventDefault();
      S.updateRules({
        fullRefundHours: container.querySelector('#fullHoursInput').value,
        partialRefundHours: container.querySelector('#partialHoursInput').value,
        partialRefundPercent: container.querySelector('#partialPctInput').value,
        rainPolicy: container.querySelector('#rainPolicySelect').value,
        rainAutoRefund: container.querySelector('#rainAutoCheckbox').checked
      });
      helpers.toast('Cancellation & rain-refund rules updated!');
    });

    container.querySelector('#rainWindowForm').addEventListener('submit', (e) => {
      e.preventDefault();
      const turfId = container.querySelector('#rainTurfSelect').value;
      const date = container.querySelector('#rainDateInput').value;
      const start = Number(container.querySelector('#rainStartInput').value);
      const end = Math.max(start, Number(container.querySelector('#rainEndInput').value));
      const refunded = S.declareRainWindow(turfId, date, start, end);
      helpers.toast(
        `Rain disruption declared (${S.formatHour(start)} to ${S.formatHour(end)}). ${refunded} booking(s) refunded.`,
        'danger'
      );
    });
  }

  function renderVenueProfile(container, helpers) {
    const state = S.getState();
    const v = state.venue || {};
    const hourOpts = (sel) =>
      Array.from({ length: 24 }, (_, h) => {
        const lbl = `${String(h).padStart(2, '0')}:00`;
        return `<option value="${h}" ${Number(sel) === h ? 'selected' : ''}>${lbl}</option>`;
      }).join('');

    container.innerHTML = `
      <div class="card">
        <div class="card-header">
          <div>
            <h2 class="card-title">Venue Onboarding &amp; Profile Settings</h2>
            <p class="card-sub">Edit complex details and operating hours (dynamically updates Player &amp; Owner slot grids).</p>
          </div>
        </div>
        <form id="venueProfileForm" style="display:flex; flex-direction:column; gap:12px;">
          <div class="field-row">
            <div class="field" style="flex:2;">
              <label>Complex / Venue Name</label>
              <input class="input" required id="vpComplexName" value="${S.escapeHTML(v.complexName || '')}" />
            </div>
            <div class="field" style="flex:1;">
              <label>Owner Name</label>
              <input class="input" id="vpOwnerName" value="${S.escapeHTML(v.ownerName || '')}" />
            </div>
          </div>
          <div class="field-row">
            <div class="field" style="flex:1;">
              <label>Contact Phone</label>
              <input class="input" id="vpPhone" value="${S.escapeHTML(v.contactPhone || '')}" />
            </div>
            <div class="field" style="flex:1;">
              <label>Contact Email</label>
              <input class="input" type="email" id="vpEmail" value="${S.escapeHTML(v.contactEmail || '')}" />
            </div>
            <div class="field" style="flex:1;">
              <label>GSTIN</label>
              <input class="input" id="vpGstin" value="${S.escapeHTML(v.gstin || '')}" />
            </div>
          </div>
          <div class="field">
            <label>Venue Address</label>
            <input class="input" id="vpAddress" value="${S.escapeHTML(v.address || '')}" />
          </div>
          <div class="field-row">
            <div class="field" style="flex:1;">
              <label>Opening Hour</label>
              <select class="select" id="vpOpenHour">${hourOpts(v.openHour ?? 6)}</select>
            </div>
            <div class="field" style="flex:1;">
              <label>Closing Hour (Last Slot Start)</label>
              <select class="select" id="vpCloseHour">${hourOpts(v.closeHour ?? 23)}</select>
            </div>
          </div>
          <div>
            <button type="submit" class="btn btn-amber">Save Venue Profile</button>
          </div>
        </form>
      </div>
    `;

    container.querySelector('#venueProfileForm').addEventListener('submit', (e) => {
      e.preventDefault();
      try {
        S.updateVenueProfile({
          complexName: container.querySelector('#vpComplexName').value,
          ownerName: container.querySelector('#vpOwnerName').value,
          contactPhone: container.querySelector('#vpPhone').value,
          contactEmail: container.querySelector('#vpEmail').value,
          address: container.querySelector('#vpAddress').value,
          gstin: container.querySelector('#vpGstin').value,
          openHour: Number(container.querySelector('#vpOpenHour').value),
          closeHour: Number(container.querySelector('#vpCloseHour').value)
        });
        helpers.toast('Venue profile & operating hours updated!');
      } catch (err) {
        helpers.toast(err.message, 'danger');
      }
    });
  }

  function openManagePitchesModal(helpers) {
    const state = S.getState();
    const listHtml = state.turfs
      .map(
        (t) => `
        <div class="event-item" style="flex-wrap:wrap; gap:8px;">
          <div style="flex:1; min-width:180px;">
            <strong>${S.escapeHTML(t.name)}</strong>
            <div class="text-sm muted">${S.escapeHTML(t.surface)} • ${S.escapeHTML(t.size)}</div>
          </div>
          <div style="display:flex; gap:6px;">
            <button class="btn btn-ghost btn-sm" data-edit-turf="${t.id}">Edit</button>
            <button class="btn btn-danger btn-sm" data-archive-turf="${t.id}" ${state.turfs.length <= 1 ? 'disabled' : ''}>Archive</button>
          </div>
        </div>
      `
      )
      .join('');

    helpers.openModal(`
      <div class="modal-header">
        <div>
          <h3 style="margin:0;">Manage Turfs / Pitches</h3>
          <div class="text-sm muted">Add, rename, or archive pitches (syncs across Player &amp; Admin dropdowns).</div>
        </div>
        <button class="btn btn-ghost btn-sm" id="closeModalBtn">Close</button>
      </div>
      <div style="display:flex; flex-direction:column; gap:14px;">
        <div class="event-feed">${listHtml}</div>
        <div class="divider" style="margin:4px 0;"></div>
        <form id="newTurfForm" style="display:flex; flex-direction:column; gap:10px;">
          <strong style="font-size:13px;">Add New Pitch</strong>
          <div class="field-row">
            <div class="field" style="flex:2;">
              <label>Pitch Name</label>
              <input class="input" required id="newTurfName" placeholder="e.g., Pitch D — Rooftop 6v6" />
            </div>
            <div class="field" style="flex:1;">
              <label>Sport / Size</label>
              <input class="input" id="newTurfSize" value="6v6 Football" />
            </div>
          </div>
          <div class="field-row">
            <div class="field" style="flex:2;">
              <label>Surface</label>
              <input class="input" id="newTurfSurface" value="FIFA Quality Turf" />
            </div>
            <div class="field" style="flex:1;">
              <label>Off-Peak (₹)</label>
              <input class="input" type="number" min="200" step="100" id="newTurfOffPeak" value="1200" />
            </div>
            <div class="field" style="flex:1;">
              <label>Peak (₹)</label>
              <input class="input" type="number" min="200" step="100" id="newTurfPeak" value="1800" />
            </div>
          </div>
          <button type="submit" class="btn btn-amber">Add Pitch</button>
        </form>
      </div>
    `);

    document.querySelectorAll('[data-edit-turf]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const t = S.getTurf(btn.dataset.editTurf);
        helpers.openModal(`
          <div class="modal-header">
            <h3 style="margin:0;">Edit ${S.escapeHTML(t.name)}</h3>
            <button class="btn btn-ghost btn-sm" id="closeModalBtn">Close</button>
          </div>
          <form id="editTurfForm" style="display:flex; flex-direction:column; gap:10px;">
            <div class="field"><label>Pitch Name</label><input class="input" required id="edTurfName" value="${S.escapeHTML(t.name)}" /></div>
            <div class="field"><label>Surface</label><input class="input" id="edTurfSurface" value="${S.escapeHTML(t.surface)}" /></div>
            <div class="field"><label>Sport / Size</label><input class="input" id="edTurfSize" value="${S.escapeHTML(t.size)}" /></div>
            <div style="display:flex; gap:8px; justify-content:flex-end;">
              <button type="button" class="btn btn-ghost" id="backPitchesBtn">Back</button>
              <button type="submit" class="btn btn-amber">Save Pitch</button>
            </div>
          </form>
        `);
        document.getElementById('backPitchesBtn').addEventListener('click', () => openManagePitchesModal(helpers));
        document.getElementById('editTurfForm').addEventListener('submit', (e) => {
          e.preventDefault();
          try {
            S.updateTurf(t.id, {
              name: document.getElementById('edTurfName').value,
              surface: document.getElementById('edTurfSurface').value,
              size: document.getElementById('edTurfSize').value
            });
            helpers.toast('Pitch updated!');
            openManagePitchesModal(helpers);
          } catch (err) {
            helpers.toast(err.message, 'danger');
          }
        });
      });
    });

    document.querySelectorAll('[data-archive-turf]').forEach((btn) => {
      btn.addEventListener('click', () => {
        try {
          S.archiveTurf(btn.dataset.archiveTurf);
          helpers.toast('Pitch archived.', 'warn');
          openManagePitchesModal(helpers);
        } catch (err) {
          helpers.toast(err.message, 'danger');
        }
      });
    });

    document.getElementById('newTurfForm').addEventListener('submit', (e) => {
      e.preventDefault();
      try {
        const created = S.createTurf({
          name: document.getElementById('newTurfName').value,
          size: document.getElementById('newTurfSize').value,
          surface: document.getElementById('newTurfSurface').value,
          offPeakRate: document.getElementById('newTurfOffPeak').value,
          peakRate: document.getElementById('newTurfPeak').value
        });
        helpers.toast(`Added ${created.name}!`);
        openManagePitchesModal(helpers);
      } catch (err) {
        helpers.toast(err.message, 'danger');
      }
    });
  }

  global.OwnerDashboard = { getTabs, render };
})(window);

(function (global) {
  const S = global.TurfStore;
  const Registry = global.TurfRegistry;

  function renderWalkInTab(container, helpers) {
    const state = S.getState();
    const turfs = state.turfs || [];
    let selectedTurfId = state.selectedTurfId || turfs[0]?.id || 'turf-a';
    let selectedDate = state.selectedDate || S.todayISO(0);
    let selectedHour = 16;

    function draw() {
      const latest = S.getState();
      const turf = S.getTurf(selectedTurfId);
      const slotInfo = turf ? S.getSlotState(turf.id, selectedDate, selectedHour) : { price: 0, isPeak: false, bookable: false };
      const opHours = S.getOperatingHours();

      const walkInRows = (latest.bookings || [])
        .filter((b) => b.bookingRef === 'cash_walkin' || String(b.id || '').startsWith('BK-WI-') || String(b.paymentRef || '').startsWith('CASH-'))
        .slice(0, 12)
        .map((b) => {
          const tName = S.getTurf(b.turfId)?.name?.split('—')[0]?.trim() || b.turfId;
          return `
            <tr>
              <td><strong>${S.escapeHTML(b.id)}</strong><div class="text-sm muted">${S.escapeHTML(b.teamName)}</div></td>
              <td>${S.escapeHTML(tName)} • ${S.escapeHTML(b.date)} (${S.formatHour(b.hour)})</td>
              <td><strong>${S.formatINR(b.amount)}</strong></td>
              <td><span class="badge badge-offpeak">Cash Confirmed</span></td>
            </tr>`;
        })
        .join('');

      container.innerHTML = `
        <div class="grid-2">
          <div class="card">
            <div class="card-header">
              <div>
                <h2 class="card-title">Walk-In / Cash Counter Booking</h2>
                <p class="card-sub">Log phone or counter bookings immediately; blocks the slot and updates revenue.</p>
              </div>
            </div>
            <form id="walkinForm" style="display:flex; flex-direction:column; gap:10px;">
              <div class="field">
                <label for="wiTurf">Pitch</label>
                <select class="select" id="wiTurf">
                  ${turfs.map((t) => `<option value="${S.escapeHTML(t.id)}" ${t.id === selectedTurfId ? 'selected' : ''}>${S.escapeHTML(t.name)}</option>`).join('')}
                </select>
              </div>
              <div style="display:grid; grid-template-columns:1fr 1fr; gap:10px;">
                <div class="field">
                  <label for="wiDate">Date</label>
                  <input class="input" type="date" id="wiDate" value="${S.escapeHTML(selectedDate)}" required />
                </div>
                <div class="field">
                  <label for="wiHour">Slot Hour</label>
                  <select class="select" id="wiHour">
                    ${opHours.map((h) => `<option value="${h}" ${h === selectedHour ? 'selected' : ''}>${S.formatHour(h)}</option>`).join('')}
                  </select>
                </div>
              </div>
              <div class="text-sm muted">
                Status: <strong>${S.escapeHTML(slotInfo.label || (slotInfo.bookable ? 'Available' : 'Unavailable'))}</strong>
                • Standard Rate: <strong>${S.formatINR(slotInfo.price)}</strong>
              </div>
              <div style="display:grid; grid-template-columns:1fr 1fr; gap:10px;">
                <div class="field">
                  <label for="wiTeam">Team / Customer Name</label>
                  <input class="input" type="text" id="wiTeam" placeholder="e.g. Weekend Strikers" maxlength="80" required />
                </div>
                <div class="field">
                  <label for="wiCaptain">Contact / Captain Name</label>
                  <input class="input" type="text" id="wiCaptain" placeholder="e.g. Rahul Verma" maxlength="80" />
                </div>
              </div>
              <div class="field">
                <label for="wiAmount">Cash Collected (₹)</label>
                <input class="input" type="number" id="wiAmount" min="0" value="${Number(slotInfo.price)}" required />
              </div>
              <div id="wiError" class="text-sm" style="color:var(--rose); display:none;"></div>
              <button type="submit" class="btn btn-primary" id="wiSubmitBtn" ${slotInfo.bookable ? '' : 'disabled'}>
                ${slotInfo.bookable ? 'Confirm Walk-In Cash Booking' : 'Selected Slot Unavailable'}
              </button>
            </form>
          </div>

          <div class="card">
            <div class="card-header">
              <div>
                <h2 class="card-title">Recent Cash Walk-In Entries</h2>
                <p class="card-sub">Offline bookings synced into Venue Analytics &amp; Slot Grid.</p>
              </div>
            </div>
            <div style="overflow-x:auto;">
              <table style="width:100%; border-collapse:collapse; font-size:13px;">
                <thead>
                  <tr style="text-align:left; border-bottom:1px solid var(--border);">
                    <th style="padding:8px 6px;">Ref &amp; Team</th>
                    <th style="padding:8px 6px;">Slot</th>
                    <th style="padding:8px 6px;">Cash</th>
                    <th style="padding:8px 6px;">Status</th>
                  </tr>
                </thead>
                <tbody>
                  ${walkInRows || '<tr><td colspan="4" class="text-sm muted">No walk-in cash bookings logged yet.</td></tr>'}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      `;

      ['#wiTurf', '#wiDate', '#wiHour'].forEach((sel) => {
        container.querySelector(sel)?.addEventListener('change', () => {
          selectedTurfId = container.querySelector('#wiTurf').value;
          selectedDate = container.querySelector('#wiDate').value;
          selectedHour = Number(container.querySelector('#wiHour').value);
          draw();
        });
      });

      const errEl = container.querySelector('#wiError');
      container.querySelector('#walkinForm')?.addEventListener('submit', async (e) => {
        e.preventDefault();
        errEl.style.display = 'none';
        const teamName = container.querySelector('#wiTeam').value.trim();
        const captainName = container.querySelector('#wiCaptain').value.trim() || teamName;
        const amount = Number(container.querySelector('#wiAmount').value);
        const apiOnline = S.isApiConnected && S.isApiConnected() && latest.auth?.token;

        try {
          if (apiOnline) {
            const res = await fetch('/api/m2/bookings/walkin', {
              method: 'POST',
              headers: S.getAuthHeaders(),
              body: JSON.stringify({ turfId: selectedTurfId, date: selectedDate, hour: selectedHour, teamName, captainName, amount })
            });
            const data = await res.json();
            if (!res.ok) throw new Error(data.error || 'Failed to save walk-in booking.');
            if (data.booking) latest.bookings.unshift(data.booking);
          } else {
            const id = `BK-WI-${Date.now().toString(36).toUpperCase()}`;
            latest.bookings.unshift({
              id,
              bookingRef: 'cash_walkin',
              turfId: selectedTurfId,
              date: selectedDate,
              hour: selectedHour,
              teamName,
              captainName,
              amount,
              isPeak: slotInfo.isPeak,
              paymentMode: 'full',
              status: 'confirmed',
              splitTotalShares: 1,
              splitPaidShares: 1,
              splitLink: '',
              teammates: [{ name: `${captainName} (Walk-In Cash)`, paid: true, amount }]
            });
          }
          helpers?.toast?.('Walk-in cash booking confirmed.');
          draw();
        } catch (err) {
          errEl.textContent = err.message;
          errEl.style.display = 'block';
          helpers?.toast?.(err.message, 'error');
        }
      });
    }

    draw();
  }

  if (Registry && typeof Registry.registerTab === 'function') {
    Registry.registerTab('owner', {
      id: 'm2-f08-walkin',
      label: 'Walk-In Entry',
      render: renderWalkInTab
    });
  }
})(window);

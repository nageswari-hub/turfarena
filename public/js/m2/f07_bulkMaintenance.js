(function (global) {
  const S = global.TurfStore;
  const Registry = global.TurfRegistry;

  const DAYS = [
    { id: 1, label: 'Mon' },
    { id: 2, label: 'Tue' },
    { id: 3, label: 'Wed' },
    { id: 4, label: 'Thu' },
    { id: 5, label: 'Fri' },
    { id: 6, label: 'Sat' },
    { id: 0, label: 'Sun' }
  ];

  let lastSummary = null;

  function renderBulkMaintenanceTab(container, helpers) {
    const state = S.getState();
    const turfs = state.turfs || [];
    const opHours = S.getOperatingHours();

    function draw() {
      const skippedRows = lastSummary?.skippedSlots?.length
        ? lastSummary.skippedSlots
            .map(
              (s) => `
              <li>${S.escapeHTML(s.date)} at ${S.formatHour(s.hour)} — booked by <strong>${S.escapeHTML(s.teamName || s.bookingId)}</strong></li>`
            )
            .join('')
        : '';

      container.innerHTML = `
        <div class="grid-2">
          <div class="card">
            <div class="card-header">
              <div>
                <h2 class="card-title">Weekly Maintenance Scheduler</h2>
                <p class="card-sub">Schedule recurring upkeep blocks across a date range; booked slots are safely skipped.</p>
              </div>
            </div>
            <form id="bulkMaintForm" style="display:flex; flex-direction:column; gap:10px;">
              <div class="field">
                <label for="bmTurf">Pitch</label>
                <select class="select" id="bmTurf">
                  ${turfs.map((t) => `<option value="${S.escapeHTML(t.id)}">${S.escapeHTML(t.name)}</option>`).join('')}
                </select>
              </div>
              <div style="display:grid; grid-template-columns:1fr 1fr; gap:10px;">
                <div class="field">
                  <label for="bmStart">Start Date</label>
                  <input class="input" type="date" id="bmStart" value="${S.escapeHTML(S.todayISO(0))}" required />
                </div>
                <div class="field">
                  <label for="bmEnd">End Date</label>
                  <input class="input" type="date" id="bmEnd" value="${S.escapeHTML(S.todayISO(21))}" required />
                </div>
              </div>
              <div class="field">
                <label>Weekdays</label>
                <div style="display:flex; flex-wrap:wrap; gap:8px;">
                  ${DAYS.map(
                    (d) => `
                    <label style="display:inline-flex; align-items:center; gap:5px; padding:4px 8px; border:1px solid var(--border); border-radius:6px; font-size:12px; cursor:pointer;">
                      <input type="checkbox" class="bm-day" value="${d.id}" ${d.id === 1 || d.id === 4 ? 'checked' : ''} />
                      <span>${d.label}</span>
                    </label>`
                  ).join('')}
                </div>
              </div>
              <div style="display:grid; grid-template-columns:1fr 1fr; gap:10px;">
                <div class="field">
                  <label for="bmHourFrom">From Hour</label>
                  <select class="select" id="bmHourFrom">
                    ${opHours.map((h) => `<option value="${h}" ${h === 13 ? 'selected' : ''}>${S.formatHour(h)}</option>`).join('')}
                  </select>
                </div>
                <div class="field">
                  <label for="bmHourTo">To Hour</label>
                  <select class="select" id="bmHourTo">
                    ${opHours.map((h) => `<option value="${h}" ${h === 14 ? 'selected' : ''}>${S.formatHour(h)}</option>`).join('')}
                  </select>
                </div>
              </div>
              <div class="field">
                <label for="bmNote">Maintenance Note</label>
                <input class="input" type="text" id="bmNote" value="Weekly turf brushing &amp; infill leveling" maxlength="140" required />
              </div>
              <div id="bmError" class="text-sm" style="color:var(--rose); display:none;"></div>
              <button type="submit" class="btn btn-primary" id="bmSubmitBtn">Schedule Recurring Blocks</button>
            </form>
          </div>

          <div class="card">
            <div class="card-header">
              <div>
                <h2 class="card-title">Last Scheduler Run Summary</h2>
                <p class="card-sub">Reports created maintenance blocks vs skipped booking conflicts.</p>
              </div>
            </div>
            ${
              lastSummary
                ? `<div style="display:flex; flex-direction:column; gap:10px;">
                    <div style="display:grid; grid-template-columns:1fr 1fr; gap:10px;">
                      <div style="padding:12px; border:1px solid var(--border); border-radius:10px;">
                        <div class="text-sm muted">Blocks Created</div>
                        <div style="font-size:22px; font-weight:700; color:var(--emerald);">${lastSummary.createdCount}</div>
                      </div>
                      <div style="padding:12px; border:1px solid var(--border); border-radius:10px;">
                        <div class="text-sm muted">Conflicts Skipped</div>
                        <div style="font-size:22px; font-weight:700; color:var(--amber);">${lastSummary.skippedCount}</div>
                      </div>
                    </div>
                    ${
                      skippedRows
                        ? `<div>
                            <div class="text-sm" style="font-weight:600; margin-bottom:6px;">Skipped Slots (Active Bookings Protected):</div>
                            <ul class="text-sm muted" style="padding-left:18px; margin:0;">${skippedRows}</ul>
                          </div>`
                        : '<div class="text-sm muted">All matching slots were clear and scheduled.</div>'
                    }
                  </div>`
                : '<div class="text-sm muted">Submit the scheduler form to block recurring maintenance windows.</div>'
            }
          </div>
        </div>
      `;

      const errEl = container.querySelector('#bmError');
      container.querySelector('#bulkMaintForm')?.addEventListener('submit', async (e) => {
        e.preventDefault();
        errEl.style.display = 'none';

        const turfId = container.querySelector('#bmTurf').value;
        const startDate = container.querySelector('#bmStart').value;
        const endDate = container.querySelector('#bmEnd').value;
        const weekdays = [...container.querySelectorAll('.bm-day:checked')].map((el) => Number(el.value));
        const hFrom = Number(container.querySelector('#bmHourFrom').value);
        const hTo = Number(container.querySelector('#bmHourTo').value);
        const note = container.querySelector('#bmNote').value.trim();

        if (!weekdays.length) {
          errEl.textContent = 'Select at least one weekday.';
          errEl.style.display = 'block';
          return;
        }
        if (hTo < hFrom) {
          errEl.textContent = 'To Hour must be on or after From Hour.';
          errEl.style.display = 'block';
          return;
        }
        const hours = Array.from({ length: hTo - hFrom + 1 }, (_, i) => hFrom + i);
        const apiOnline = S.isApiConnected && S.isApiConnected() && state.auth?.token;

        try {
          if (apiOnline) {
            const res = await fetch('/api/m2/maintenance/bulk', {
              method: 'POST',
              headers: S.getAuthHeaders(),
              body: JSON.stringify({ turfId, startDate, endDate, weekdays, hours, note })
            });
            const data = await res.json();
            if (!res.ok) throw new Error(data.error || 'Failed to schedule bulk maintenance.');
            lastSummary = data;
          } else {
            let createdCount = 0;
            const skippedSlots = [];
            const daySet = new Set(weekdays);
            const cur = new Date(`${startDate}T00:00:00Z`);
            const end = new Date(`${endDate}T00:00:00Z`);
            while (cur <= end) {
              if (daySet.has(cur.getUTCDay())) {
                const dateStr = cur.toISOString().slice(0, 10);
                for (const h of hours) {
                  const slot = S.getSlotState(turfId, dateStr, h);
                  if (slot.status === 'booked' || slot.status === 'split_pending') {
                    skippedSlots.push({ date: dateStr, hour: h, teamName: slot.booking?.teamName || 'Booked' });
                  } else {
                    state.slotOverrides[`${turfId}_${dateStr}_${h}`] = { status: 'maintenance', note };
                    createdCount += 1;
                  }
                }
              }
              cur.setUTCDate(cur.getUTCDate() + 1);
            }
            lastSummary = { createdCount, skippedCount: skippedSlots.length, skippedSlots };
          }
          helpers?.toast?.(`Scheduled ${lastSummary.createdCount} maintenance block(s); skipped ${lastSummary.skippedCount}.`);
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
      id: 'm2-f07-bulk-maintenance',
      label: 'Weekly Maintenance',
      render: renderBulkMaintenanceTab
    });
  }
})(window);

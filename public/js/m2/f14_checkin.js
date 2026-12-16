(function (global) {
  const S = global.TurfStore;
  const Registry = global.TurfRegistry;

  let checkins = [];
  let lastResult = null;

  function renderCheckInTab(container, helpers) {
    const state = S.getState();
    const apiOnline = S.isApiConnected && S.isApiConnected() && state.auth?.token;

    async function load() {
      if (apiOnline) {
        try {
          const res = await fetch('/api/m2/checkins', { headers: S.getAuthHeaders() });
          if (res.ok) {
            const data = await res.json();
            checkins = data.checkins || [];
          }
        } catch (e) {
          // Keep local cache
        }
      }
      draw();
    }

    async function verify(inputValue) {
      const val = String(inputValue || '').trim();
      if (!val) return;
      const latest = S.getState();

      if (apiOnline) {
        try {
          const isJwt = val.split('.').length === 3;
          const res = await fetch('/api/m2/checkin', {
            method: 'POST',
            headers: S.getAuthHeaders(),
            body: JSON.stringify(isJwt ? { token: val } : { bookingId: val })
          });
          const data = await res.json();
          if (!res.ok) {
            lastResult = { ok: false, message: data.error || 'Check-in rejected.', bookingId: data.bookingId || val };
            helpers?.toast?.(lastResult.message, 'error');
          } else {
            lastResult = {
              ok: true,
              message: `Verified: ${data.teamName} (${S.formatHour(data.hour)})`,
              bookingId: data.bookingId,
              checkedInAt: data.checkedInAt
            };
            checkins.unshift(data.record || data);
            helpers?.toast?.(`Checked in ${data.bookingId}`);
          }
        } catch (err) {
          lastResult = { ok: false, message: err.message, bookingId: val };
        }
      } else {
        const b = (latest.bookings || []).find((x) => x.id === val || x.bookingRef === val);
        if (!b) {
          lastResult = { ok: false, message: 'Booking not found.', bookingId: val };
        } else if (b.status !== 'confirmed') {
          lastResult = { ok: false, message: `Rejected: status is "${b.status}".`, bookingId: b.id };
        } else if (checkins.some((c) => c.bookingId === b.id)) {
          lastResult = { ok: false, message: 'Already checked in.', bookingId: b.id };
        } else {
          const rec = { bookingId: b.id, teamName: b.teamName, turfId: b.turfId, date: b.date, hour: b.hour, checkedInAt: new Date().toISOString() };
          checkins.unshift(rec);
          lastResult = { ok: true, message: `Verified: ${b.teamName} (${S.formatHour(b.hour)})`, bookingId: b.id, checkedInAt: rec.checkedInAt };
        }
      }
      draw();
    }

    function draw() {
      const latest = S.getState();
      const checkedSet = new Set(checkins.map((c) => c.bookingId));

      const statusBanner = lastResult
        ? `<div style="margin-top:12px; padding:12px; border-radius:10px; border:1px solid ${
            lastResult.ok ? 'var(--emerald)' : 'var(--rose)'
          }; background:${lastResult.ok ? 'rgba(16,185,129,0.14)' : 'rgba(244,63,94,0.14)'};">
            <div style="font-weight:700; color:${lastResult.ok ? 'var(--emerald)' : 'var(--rose)'};">
              ${lastResult.ok ? 'CHECK-IN PASSED' : 'CHECK-IN REJECTED'} — ${S.escapeHTML(lastResult.bookingId)}
            </div>
            <div class="text-sm" style="margin-top:4px;">${S.escapeHTML(lastResult.message)}</div>
          </div>`
        : '';

      const upcomingRows = (latest.bookings || [])
        .slice(0, 8)
        .map((b) => {
          const done = checkedSet.has(b.id);
          return `
            <tr>
              <td><strong>${S.escapeHTML(b.id)}</strong><div class="text-sm muted">${S.escapeHTML(b.teamName)}</div></td>
              <td>${S.escapeHTML(b.date)} • ${S.formatHour(b.hour)}</td>
              <td><span class="badge ${b.status === 'confirmed' ? 'badge-offpeak' : 'badge-split'}">${S.escapeHTML(b.status)}</span></td>
              <td>
                ${
                  done
                    ? '<span class="badge badge-offpeak">Checked In</span>'
                    : `<button type="button" class="btn btn-ghost btn-sm" data-quick-checkin="${S.escapeHTML(b.id)}">Verify</button>`
                }
              </td>
            </tr>`;
        })
        .join('');

      container.innerHTML = `
        <div class="grid-2">
          <div class="card">
            <div class="card-header">
              <div>
                <h2 class="card-title">Booking QR Check-In Console</h2>
                <p class="card-sub">Paste a Booking ID or signed QR pass token; only confirmed, unpaid-free passes succeed.</p>
              </div>
            </div>
            <form id="checkinForm" style="display:flex; flex-direction:column; gap:10px;">
              <div class="field">
                <label for="ciInput">Booking ID or QR Pass Token</label>
                <input class="input" type="text" id="ciInput" placeholder="e.g. BK-4082 or eyJhbGci..." required />
              </div>
              <button type="submit" class="btn btn-primary" id="ciSubmitBtn">Verify &amp; Stamp Check-In</button>
            </form>
            ${statusBanner}
          </div>

          <div class="card">
            <div class="card-header">
              <div>
                <h2 class="card-title">Today's Bookings &amp; Check-Ins</h2>
                <p class="card-sub">${checkins.length} checked in • Rejected if cancelled or split_pending.</p>
              </div>
            </div>
            <div style="overflow-x:auto;">
              <table style="width:100%; border-collapse:collapse; font-size:13px;">
                <thead>
                  <tr style="text-align:left; border-bottom:1px solid var(--border);">
                    <th style="padding:8px 6px;">Booking</th>
                    <th style="padding:8px 6px;">Slot</th>
                    <th style="padding:8px 6px;">Status</th>
                    <th style="padding:8px 6px;">Action</th>
                  </tr>
                </thead>
                <tbody>${upcomingRows || '<tr><td colspan="4" class="text-sm muted">No bookings available.</td></tr>'}</tbody>
              </table>
            </div>
          </div>
        </div>
      `;

      container.querySelector('#checkinForm')?.addEventListener('submit', (e) => {
        e.preventDefault();
        verify(container.querySelector('#ciInput').value);
      });

      container.querySelectorAll('[data-quick-checkin]').forEach((btn) => {
        btn.addEventListener('click', () => verify(btn.dataset.quickCheckin));
      });
    }

    load();
  }

  if (Registry && typeof Registry.registerTab === 'function') {
    Registry.registerTab('owner', {
      id: 'm2-f14-checkin',
      label: 'Team Check-In',
      render: renderCheckInTab
    });
  }
})(window);

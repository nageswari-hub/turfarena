(function (global) {
  const S = global.TurfStore;
  const Registry = global.TurfRegistry;

  let events = [];

  function renderRainClearTab(container, helpers) {
    const state = S.getState();
    const apiOnline = S.isApiConnected && S.isApiConnected() && state.auth?.token;

    container.innerHTML = '<div class="card"><div class="text-sm muted">Loading rain disruption history...</div></div>';

    async function load() {
      if (apiOnline) {
        try {
          const res = await fetch('/api/m2/rain-events', { headers: S.getAuthHeaders() });
          if (res.ok) {
            const data = await res.json();
            events = data.events || [];
          }
        } catch (e) {
          events = [];
        }
      }
      draw();
    }

    function draw() {
      const latest = S.getState();
      const localRainOverrides = Object.entries(latest.slotOverrides || {})
        .filter(([, v]) => v.status === 'rain_affected')
        .map(([key, v]) => ({ key, ...v }));

      const eventRows = events.length
        ? events
            .map((ev) => {
              const tName = S.getTurf(ev.turfId)?.name || ev.turfId;
              const isCleared = ev.status === 'cleared';
              return `
                <tr>
                  <td><strong>${S.escapeHTML(tName)}</strong><div class="text-sm muted">${S.escapeHTML(ev.reason || '')}</div></td>
                  <td>${S.escapeHTML(ev.date)} • ${S.formatHour(ev.startHour).split(' ')[0]}–${S.formatHour(ev.endHour).split(' ').pop()}</td>
                  <td>${ev.affectedBookingsCount} booking(s) • <strong>${S.formatINR(ev.totalRefunded)}</strong></td>
                  <td>
                    <span class="badge ${isCleared ? 'badge-offpeak' : 'badge-rain'}">${
                      isCleared ? 'Dry / Reopened' : 'Rain Blocked'
                    }</span>
                  </td>
                  <td>
                    ${
                      isCleared
                        ? `<span class="text-sm muted">Cleared by ${S.escapeHTML(ev.clearedBy || 'Owner')}</span>`
                        : `<button type="button" class="btn btn-primary btn-sm" data-clear-rain-event="${S.escapeHTML(ev._id)}">Mark Pitch Dry / Reopen</button>`
                    }
                  </td>
                </tr>`;
            })
            .join('')
        : '<tr><td colspan="5" class="text-sm muted">No RainEvent logs yet. Trigger a rain window first or clear active slot overrides below.</td></tr>';

      const overrideChips = localRainOverrides.length
        ? localRainOverrides
            .map((o) => {
              const [tId, d, h] = o.key.split('_');
              return `<button type="button" class="btn btn-ghost btn-sm" data-clear-rain-slot="${S.escapeHTML(o.key)}">Dry ${S.escapeHTML(tId)} ${S.escapeHTML(d)} ${S.formatHour(Number(h))}</button>`;
            })
            .join(' ')
        : '<span class="text-sm muted">No active rain_affected slot overrides.</span>';

      container.innerHTML = `
        <div class="card" style="margin-bottom:16px;">
          <div class="card-header">
            <div>
              <h2 class="card-title">Rain Disruption History &amp; Clear Weather</h2>
              <p class="card-sub">Reopening dry slots clears rain blocks without deleting past rain refund audit records.</p>
            </div>
            <button type="button" class="btn btn-ghost btn-sm" id="refreshRainEventsBtn">Refresh</button>
          </div>
          <div style="overflow-x:auto;">
            <table style="width:100%; border-collapse:collapse; font-size:13px;">
              <thead>
                <tr style="text-align:left; border-bottom:1px solid var(--border);">
                  <th style="padding:8px 6px;">Pitch &amp; Note</th>
                  <th style="padding:8px 6px;">Window</th>
                  <th style="padding:8px 6px;">Refunds Issued</th>
                  <th style="padding:8px 6px;">Status</th>
                  <th style="padding:8px 6px;">Action</th>
                </tr>
              </thead>
              <tbody>${eventRows}</tbody>
            </table>
          </div>
        </div>

        <div class="card">
          <div class="card-header">
            <div>
              <h3 class="card-title">Active Rain-Affected Slots (${localRainOverrides.length})</h3>
              <p class="card-sub">Quick reopen individual rain-blocked hours.</p>
            </div>
          </div>
          <div style="display:flex; flex-wrap:wrap; gap:8px;">${overrideChips}</div>
        </div>
      `;

      container.querySelector('#refreshRainEventsBtn')?.addEventListener('click', load);

      container.querySelectorAll('[data-clear-rain-event]').forEach((btn) => {
        btn.addEventListener('click', async () => {
          const eventId = btn.dataset.clearRainEvent;
          try {
            const res = await fetch('/api/m2/rain-window/clear', {
              method: 'POST',
              headers: S.getAuthHeaders(),
              body: JSON.stringify({ eventId })
            });
            const data = await res.json();
            if (!res.ok) throw new Error(data.error || 'Failed to clear rain window.');
            helpers?.toast?.('Pitch marked dry & reopened; refund records preserved.');
            await load();
          } catch (err) {
            helpers?.toast?.(err.message, 'error');
          }
        });
      });

      container.querySelectorAll('[data-clear-rain-slot]').forEach((btn) => {
        btn.addEventListener('click', async () => {
          const [turfId, d, hStr] = btn.dataset.clearRainSlot.split('_');
          const h = Number(hStr);
          try {
            if (apiOnline) {
              const res = await fetch('/api/m2/rain-window/clear', {
                method: 'POST',
                headers: S.getAuthHeaders(),
                body: JSON.stringify({ turfId, date: d, startHour: h, endHour: h })
              });
              const data = await res.json();
              if (!res.ok) throw new Error(data.error || 'Failed to reopen slot.');
            }
            delete latest.slotOverrides[btn.dataset.clearRainSlot];
            helpers?.toast?.('Slot reopened for bookings.');
            draw();
          } catch (err) {
            helpers?.toast?.(err.message, 'error');
          }
        });
      });
    }

    load();
  }

  if (Registry && typeof Registry.registerTab === 'function') {
    Registry.registerTab('owner', {
      id: 'm2-f13-rain-clear',
      label: 'Rain History',
      render: renderRainClearTab
    });
  }
})(window);

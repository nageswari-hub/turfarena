(function (global) {
  const S = global.TurfStore;
  const Registry = global.TurfRegistry;

  let policy = { graceMinutes: 15, excludeFromRefunds: true, penaltyNote: 'Missed check-in past grace period' };
  let flaggedMap = new Map();

  function renderNoShowTab(container, helpers) {
    const state = S.getState();
    const apiOnline = S.isApiConnected && S.isApiConnected() && state.auth?.token;

    container.innerHTML = '<div class="card"><div class="text-sm muted">Loading No-Show Queue...</div></div>';

    async function load() {
      if (apiOnline) {
        try {
          const res = await fetch('/api/m2/noshow-policy', { headers: S.getAuthHeaders() });
          if (res.ok) {
            const data = await res.json();
            if (data.policy) policy = data.policy;
            flaggedMap = new Map((data.records || []).map((r) => [r.bookingId, r]));
          }
        } catch (e) {
          // Keep local state
        }
      }
      draw();
    }

    function draw() {
      const latest = S.getState();
      const activeBookings = (latest.bookings || []).filter(
        (b) => b.status === 'confirmed' || b.status === 'split_pending'
      );

      const rows = activeBookings.length
        ? activeBookings
            .map((b) => {
              const isFlagged =
                flaggedMap.has(b.id) || String(b.refundNote || '').startsWith('No-Show Penalty');
              const tName = S.getTurf(b.turfId)?.name?.split('—')[0]?.trim() || b.turfId;
              return `
                <tr>
                  <td><strong>${S.escapeHTML(b.id)}</strong><div class="text-sm muted">${S.escapeHTML(b.teamName)}</div></td>
                  <td>${S.escapeHTML(tName)} • ${S.escapeHTML(b.date)} (${S.formatHour(b.hour)})</td>
                  <td>${S.formatINR(b.amount)}</td>
                  <td>
                    ${
                      isFlagged
                        ? '<span class="badge badge-booked">No-Show • Refund Excluded</span>'
                        : `<button type="button" class="btn btn-ghost btn-sm" data-mark-noshow="${S.escapeHTML(b.id)}">Mark No-Show</button>`
                    }
                  </td>
                </tr>`;
            })
            .join('')
        : '<tr><td colspan="4" class="text-sm muted">No active bookings in check-in queue.</td></tr>';

      container.innerHTML = `
        <div class="grid-2">
          <div class="card">
            <div class="card-header">
              <div>
                <h2 class="card-title">No-Show Grace Period Policy</h2>
                <p class="card-sub">Configure check-in grace window; flagged no-shows forfeit refund eligibility.</p>
              </div>
            </div>
            <form id="noShowPolicyForm" style="display:flex; flex-direction:column; gap:10px;">
              <div class="field">
                <label for="nsGrace">Check-In Grace Window (minutes: 0–60)</label>
                <input class="input" type="number" id="nsGrace" min="0" max="60" value="${Number(policy.graceMinutes)}" required />
              </div>
              <div class="field">
                <label for="nsNote">Default Penalty Note</label>
                <input class="input" type="text" id="nsNote" maxlength="140" value="${S.escapeHTML(policy.penaltyNote || '')}" required />
              </div>
              <label style="display:inline-flex; align-items:center; gap:8px; font-size:13px;">
                <input type="checkbox" id="nsExclude" ${policy.excludeFromRefunds !== false ? 'checked' : ''} />
                <span>Exclude flagged no-show bookings from all refunds</span>
              </label>
              <button type="submit" class="btn btn-primary">Save Grace Policy</button>
            </form>
          </div>

          <div class="card">
            <div class="card-header">
              <div>
                <h2 class="card-title">No-Show Queue (${activeBookings.length})</h2>
                <p class="card-sub">Flag bookings whose team did not arrive within ${Number(policy.graceMinutes)}m of kickoff.</p>
              </div>
            </div>
            <div style="overflow-x:auto;">
              <table style="width:100%; border-collapse:collapse; font-size:13px;">
                <thead>
                  <tr style="text-align:left; border-bottom:1px solid var(--border);">
                    <th style="padding:8px 6px;">Booking</th>
                    <th style="padding:8px 6px;">Slot</th>
                    <th style="padding:8px 6px;">Paid / Total</th>
                    <th style="padding:8px 6px;">No-Show Action</th>
                  </tr>
                </thead>
                <tbody>${rows}</tbody>
              </table>
            </div>
          </div>
        </div>
      `;

      container.querySelector('#noShowPolicyForm')?.addEventListener('submit', async (e) => {
        e.preventDefault();
        const graceMinutes = Number(container.querySelector('#nsGrace').value);
        const penaltyNote = container.querySelector('#nsNote').value.trim();
        const excludeFromRefunds = container.querySelector('#nsExclude').checked;
        try {
          if (apiOnline) {
            const res = await fetch('/api/m2/noshow-policy', {
              method: 'PUT',
              headers: S.getAuthHeaders(),
              body: JSON.stringify({ graceMinutes, penaltyNote, excludeFromRefunds })
            });
            const data = await res.json();
            if (!res.ok) throw new Error(data.error || 'Failed to save grace policy.');
            policy = data.policy;
          } else {
            policy = { graceMinutes, penaltyNote, excludeFromRefunds };
          }
          helpers?.toast?.('No-show grace policy updated.');
          draw();
        } catch (err) {
          helpers?.toast?.(err.message, 'error');
        }
      });

      container.querySelectorAll('[data-mark-noshow]').forEach((btn) => {
        btn.addEventListener('click', async () => {
          const bookingId = btn.dataset.markNoshow;
          try {
            if (apiOnline) {
              const res = await fetch(`/api/m2/bookings/${encodeURIComponent(bookingId)}/noshow`, {
                method: 'POST',
                headers: S.getAuthHeaders(),
                body: JSON.stringify({})
              });
              const data = await res.json();
              if (!res.ok) throw new Error(data.error || 'Failed to flag no-show.');
              if (data.record) flaggedMap.set(bookingId, data.record);
            } else {
              flaggedMap.set(bookingId, { bookingId, refundExcluded: true });
            }
            const b = (latest.bookings || []).find((x) => x.id === bookingId);
            if (b) {
              b.refundAmount = 0;
              b.refundNote = `No-Show Penalty (${policy.graceMinutes}m grace expired — excluded from refunds)`;
            }
            helpers?.toast?.(`Marked ${bookingId} as No-Show (excluded from refunds).`, 'warn');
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
      id: 'm2-f10-noshow',
      label: 'No-Show Queue',
      render: renderNoShowTab
    });
  }
})(window);

(function (global) {
  const S = global.TurfStore;
  const Registry = global.TurfRegistry;

  let history = [];

  function paidTotal(b) {
    return (b.teammates || [])
      .filter((t) => t.paid)
      .reduce((s, t) => s + Number(t.amount || 0), 0);
  }

  function renderManualRefundTab(container, helpers) {
    const state = S.getState();
    const apiOnline = S.isApiConnected && S.isApiConnected() && state.auth?.token;
    let selectedBookingId = '';

    async function load() {
      if (apiOnline) {
        try {
          const res = await fetch('/api/m2/refunds/goodwill', { headers: S.getAuthHeaders() });
          if (res.ok) {
            const data = await res.json();
            history = data.refunds || [];
          }
        } catch (e) {
          // Keep local list
        }
      }
      draw();
    }

    function draw() {
      const latest = S.getState();
      const eligible = (latest.bookings || []).filter((b) => {
        const cap = Math.max(0, paidTotal(b) - Number(b.refundAmount || 0));
        return cap > 0 && !String(b.refundNote || '').startsWith('No-Show');
      });

      if (!selectedBookingId || !eligible.some((b) => b.id === selectedBookingId)) {
        selectedBookingId = eligible[0]?.id || '';
      }
      const chosen = eligible.find((b) => b.id === selectedBookingId);
      const maxCap = chosen ? Math.max(0, paidTotal(chosen) - Number(chosen.refundAmount || 0)) : 0;

      const historyRows = history.length
        ? history
            .map(
              (r) => `
              <tr>
                <td><strong>${S.escapeHTML(r.bookingId)}</strong><div class="text-sm muted">${S.escapeHTML(r.teamName)}</div></td>
                <td><strong style="color:var(--rose);">${S.formatINR(r.amount)}</strong></td>
                <td>${S.escapeHTML(r.reason)}</td>
                <td><span class="badge badge-split">${S.escapeHTML(r.refundType === 'manual_refund' ? 'Manual Refund' : 'Goodwill Credit')}</span></td>
              </tr>`
            )
            .join('')
        : '<tr><td colspan="4" class="text-sm muted">No discretionary refunds issued yet.</td></tr>';

      container.innerHTML = `
        <div class="grid-2">
          <div class="card">
            <div class="card-header">
              <div>
                <h2 class="card-title">Issue Goodwill Refund</h2>
                <p class="card-sub">Discretionary refund or wallet credit strictly capped at the booking's paid balance.</p>
              </div>
            </div>
            <form id="goodwillForm" style="display:flex; flex-direction:column; gap:10px;">
              <div class="field">
                <label for="gwBooking">Select Booking</label>
                <select class="select" id="gwBooking" ${eligible.length ? '' : 'disabled'}>
                  ${
                    eligible.length
                      ? eligible
                          .map((b) => {
                            const cap = Math.max(0, paidTotal(b) - Number(b.refundAmount || 0));
                            return `<option value="${S.escapeHTML(b.id)}" ${b.id === selectedBookingId ? 'selected' : ''}>${S.escapeHTML(b.id)} — ${S.escapeHTML(b.teamName)} (Max ${S.formatINR(cap)})</option>`;
                          })
                          .join('')
                      : '<option value="">No refundable bookings available</option>'
                  }
                </select>
              </div>
              <div style="display:grid; grid-template-columns:1fr 1fr; gap:10px;">
                <div class="field">
                  <label for="gwAmount">Refund Amount (Max: ${S.formatINR(maxCap)})</label>
                  <input class="input" type="number" id="gwAmount" min="1" max="${maxCap}" value="${Math.min(maxCap, 200)}" required />
                </div>
                <div class="field">
                  <label for="gwType">Credit Method</label>
                  <select class="select" id="gwType">
                    <option value="goodwill_credit">Goodwill Wallet Credit</option>
                    <option value="manual_refund">Manual Source Refund</option>
                  </select>
                </div>
              </div>
              <div class="field">
                <label for="gwReason">Discretionary Reason</label>
                <input class="input" type="text" id="gwReason" maxlength="160" placeholder="e.g. Floodlight flicker delay compensation" required />
              </div>
              <div id="gwError" class="text-sm" style="color:var(--rose); display:none;"></div>
              <button type="submit" class="btn btn-primary" ${eligible.length ? '' : 'disabled'}>Issue Goodwill Refund</button>
            </form>
          </div>

          <div class="card">
            <div class="card-header">
              <div>
                <h2 class="card-title">Goodwill &amp; Manual Refund Log (${history.length})</h2>
                <p class="card-sub">Audit trail of owner discretionary credits.</p>
              </div>
            </div>
            <div style="overflow-x:auto;">
              <table style="width:100%; border-collapse:collapse; font-size:13px;">
                <thead>
                  <tr style="text-align:left; border-bottom:1px solid var(--border);">
                    <th style="padding:8px 6px;">Booking</th>
                    <th style="padding:8px 6px;">Amount</th>
                    <th style="padding:8px 6px;">Reason</th>
                    <th style="padding:8px 6px;">Type</th>
                  </tr>
                </thead>
                <tbody>${historyRows}</tbody>
              </table>
            </div>
          </div>
        </div>
      `;

      container.querySelector('#gwBooking')?.addEventListener('change', (e) => {
        selectedBookingId = e.target.value;
        draw();
      });

      const errEl = container.querySelector('#gwError');
      container.querySelector('#goodwillForm')?.addEventListener('submit', async (e) => {
        e.preventDefault();
        errEl.style.display = 'none';
        const amount = Number(container.querySelector('#gwAmount').value);
        const refundType = container.querySelector('#gwType').value;
        const reason = container.querySelector('#gwReason').value.trim();

        if (!chosen) return;
        if (!Number.isFinite(amount) || amount <= 0 || amount > maxCap) {
          errEl.textContent = `Refund amount must be between ₹1 and ₹${maxCap}.`;
          errEl.style.display = 'block';
          return;
        }

        try {
          if (apiOnline) {
            const res = await fetch(`/api/m2/bookings/${encodeURIComponent(chosen.id)}/refund`, {
              method: 'POST',
              headers: S.getAuthHeaders(),
              body: JSON.stringify({ amount, reason, refundType })
            });
            const data = await res.json();
            if (!res.ok) throw new Error(data.error || 'Failed to issue refund.');
            if (data.refund) history.unshift(data.refund);
          } else {
            history.unshift({ bookingId: chosen.id, teamName: chosen.teamName, amount, reason, refundType });
          }
          chosen.refundAmount = Number(chosen.refundAmount || 0) + amount;
          chosen.refundNote = `Owner Goodwill: ${reason}`;
          helpers?.toast?.(`Issued ${S.formatINR(amount)} goodwill refund on ${chosen.id}.`);
          draw();
        } catch (err) {
          errEl.textContent = err.message;
          errEl.style.display = 'block';
          helpers?.toast?.(err.message, 'error');
        }
      });
    }

    load();
  }

  if (Registry && typeof Registry.registerTab === 'function') {
    Registry.registerTab('owner', {
      id: 'm2-f16-manual-refund',
      label: 'Goodwill Refunds',
      render: renderManualRefundTab
    });
  }
})(window);

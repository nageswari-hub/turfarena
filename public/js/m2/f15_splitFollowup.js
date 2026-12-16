(function (global) {
  const S = global.TurfStore;
  const Registry = global.TurfRegistry;

  const localNudges = new Map();

  function renderSplitFollowupTab(container, helpers) {
    const state = S.getState();
    const apiOnline = S.isApiConnected && S.isApiConnected() && state.auth?.token;
    let items = [];

    async function load() {
      if (apiOnline) {
        try {
          const res = await fetch('/api/m2/pending-splits', { headers: S.getAuthHeaders() });
          if (res.ok) {
            const data = await res.json();
            items = data.pendingSplits || [];
            draw();
            return;
          }
        } catch (e) {
          // Fall back to TurfStore pending bookings
        }
      }

      items = (S.getState().bookings || [])
        .filter((b) => b.status === 'split_pending')
        .map((b) => {
          const paidAmount = (b.teammates || [])
            .filter((t) => t.paid)
            .reduce((s, t) => s + Number(t.amount || 0), 0);
          const nudgeMeta = localNudges.get(b.id) || { lastNudgedAt: null, nudgeCount: 0 };
          return {
            id: b.id,
            turfId: b.turfId,
            date: b.date,
            hour: b.hour,
            teamName: b.teamName,
            captainName: b.captainName,
            amount: b.amount,
            paidAmount,
            remainingAmount: Math.max(0, Number(b.amount || 0) - paidAmount),
            paidShares: b.splitPaidShares || (b.teammates || []).filter((t) => t.paid).length,
            totalShares: b.splitTotalShares || (b.teammates || []).length || 1,
            lastNudgedAt: nudgeMeta.lastNudgedAt,
            nudgeCount: nudgeMeta.nudgeCount
          };
        });
      draw();
    }

    function draw() {
      const cards = items.length
        ? items
            .map((b) => {
              const pct = b.amount ? Math.min(100, Math.round((b.paidAmount / b.amount) * 100)) : 0;
              const turfName = S.getTurf(b.turfId)?.name || b.turfId;
              const nudgedText = b.lastNudgedAt
                ? `Last nudged: ${new Date(b.lastNudgedAt).toLocaleString()} (${b.nudgeCount || 1}x)`
                : 'Not nudged yet';
              return `
                <div style="padding:14px; border:1px solid var(--border); border-radius:10px; margin-bottom:10px;">
                  <div style="display:flex; justify-content:space-between; align-items:flex-start; gap:10px; flex-wrap:wrap;">
                    <div>
                      <strong>${S.escapeHTML(b.id)} • ${S.escapeHTML(b.teamName)}</strong>
                      <div class="text-sm muted">Captain: ${S.escapeHTML(b.captainName)} • ${S.escapeHTML(turfName)} • ${S.escapeHTML(b.date)} (${S.formatHour(b.hour)})</div>
                    </div>
                    <div style="text-align:right;">
                      <span class="badge badge-split">${b.paidShares}/${b.totalShares} shares paid</span>
                      <div class="text-sm" style="margin-top:4px;">Remaining: <strong style="color:var(--amber);">${S.formatINR(b.remainingAmount)}</strong></div>
                    </div>
                  </div>
                  <div class="progress-track" style="margin:10px 0;">
                    <div class="progress-fill" style="width:${pct}%"></div>
                  </div>
                  <div style="display:flex; justify-content:space-between; align-items:center; gap:8px; flex-wrap:wrap;">
                    <span class="text-sm muted">${S.escapeHTML(nudgedText)}</span>
                    <button type="button" class="btn btn-primary btn-sm" data-nudge-booking="${S.escapeHTML(b.id)}">Send Captain Nudge</button>
                  </div>
                </div>`;
            })
            .join('')
        : '<div class="text-sm muted">All bookings are settled — zero pending split payments!</div>';

      container.innerHTML = `
        <div class="card">
          <div class="card-header">
            <div>
              <h2 class="card-title">Pending Split-Payment Follow-Up (${items.length})</h2>
              <p class="card-sub">Monitor incomplete split bookings and nudge captains without editing core booking flows.</p>
            </div>
            <button type="button" class="btn btn-ghost btn-sm" id="refreshSplitsBtn">Refresh</button>
          </div>
          ${cards}
        </div>
      `;

      container.querySelector('#refreshSplitsBtn')?.addEventListener('click', load);

      container.querySelectorAll('[data-nudge-booking]').forEach((btn) => {
        btn.addEventListener('click', async () => {
          const bookingId = btn.dataset.nudgeBooking;
          try {
            let stampedAt = new Date().toISOString();
            if (apiOnline) {
              const res = await fetch(`/api/m2/bookings/${encodeURIComponent(bookingId)}/nudge`, {
                method: 'POST',
                headers: S.getAuthHeaders(),
                body: JSON.stringify({})
              });
              const data = await res.json();
              if (!res.ok) throw new Error(data.error || 'Failed to send nudge.');
              if (data.lastNudgedAt) stampedAt = data.lastNudgedAt;
            }
            const prev = localNudges.get(bookingId) || { nudgeCount: 0 };
            localNudges.set(bookingId, { lastNudgedAt: stampedAt, nudgeCount: prev.nudgeCount + 1 });
            helpers?.toast?.(`Captain nudge sent for ${bookingId}.`);
            await load();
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
      id: 'm2-f15-split-followup',
      label: 'Split Follow-Up',
      render: renderSplitFollowupTab
    });
  }
})(window);

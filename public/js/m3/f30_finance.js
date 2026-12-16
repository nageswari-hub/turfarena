(function (global) {
  const S = global.TurfStore;
  const Registry = global.TurfRegistry;

  function renderFinanceTab(container, helpers) {
    const state = S.getState();
    const trn = state.tournament || {};

    container.innerHTML = `
      <div class="card">
        <div class="card-header">
          <div>
            <h2 class="card-title">Prize Pool &amp; Entry Fee Tracker</h2>
            <p class="card-sub">${S.escapeHTML(trn.name || 'Tournament')} • Track entry fees collected from paid approved teams vs configured prize pool.</p>
          </div>
          <button type="button" class="btn btn-ghost btn-sm" id="refreshFinanceBtn">Refresh</button>
        </div>
        <div id="financeSummaryWrap" class="text-sm muted" style="margin-bottom:16px;">Loading financial summary...</div>

        <form id="prizePoolForm" class="field-row" style="align-items:flex-end;">
          <div class="field" style="flex:1;">
            <label>Entry Fee per Team (₹)</label>
            <input class="input" type="number" min="0" id="finEntryFeeInput" value="1000" />
          </div>
          <div class="field" style="flex:1;">
            <label>Configured Prize Pool (₹)</label>
            <input class="input" type="number" min="0" id="finPrizePoolInput" value="0" />
          </div>
          <button type="submit" class="btn btn-primary btn-sm" id="saveFinanceBtn">Save Prize Pool</button>
        </form>
      </div>
    `;

    const summaryWrap = container.querySelector('#financeSummaryWrap');

    async function loadFinance() {
      summaryWrap.innerHTML = '<div class="text-sm muted">Loading financial summary...</div>';
      try {
        const headers = typeof S.getAuthHeaders === 'function' ? S.getAuthHeaders() : {};
        const query = trn.id ? `?tournamentId=${encodeURIComponent(trn.id)}` : '';
        const res = await fetch(`/api/m3/finance${query}`, { headers });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Failed to load financial summary.');

        container.querySelector('#finEntryFeeInput').value = data.entryFee ?? 1000;
        container.querySelector('#finPrizePoolInput').value = data.prizePool ?? 0;

        summaryWrap.innerHTML = `
          <div style="display:grid; grid-template-columns:repeat(auto-fit, minmax(160px, 1fr)); gap:10px;">
            <div class="card" style="background:var(--bg-elevated); padding:10px;">
              <div class="text-sm muted">Collected Entry Fees</div>
              <div style="font-size:18px; font-weight:700;">₹${Number(data.collectedFees || 0).toLocaleString()}</div>
            </div>
            <div class="card" style="background:var(--bg-elevated); padding:10px;">
              <div class="text-sm muted">Configured Prize Pool</div>
              <div style="font-size:18px; font-weight:700;">₹${Number(data.prizePool || 0).toLocaleString()}</div>
            </div>
            <div class="card" style="background:var(--bg-elevated); padding:10px;">
              <div class="text-sm muted">Remaining Balance</div>
              <div style="font-size:18px; font-weight:700; color:${data.remainingAfterPrizePool < 0 ? 'var(--danger, #ef4444)' : 'var(--accent, #10b981)'};">
                ₹${Number(data.remainingAfterPrizePool || 0).toLocaleString()}
              </div>
            </div>
            <div class="card" style="background:var(--bg-elevated); padding:10px;">
              <div class="text-sm muted">Paid / Approved Teams</div>
              <div style="font-size:18px; font-weight:700;">${data.paidTeamsCount || 0} / ${data.approvedTeamsCount || 0}</div>
              <div class="text-sm muted">Pending payments: ${data.pendingPaymentsCount || 0}</div>
            </div>
          </div>
        `;
      } catch (err) {
        summaryWrap.innerHTML = `<span class="badge badge-live">${S.escapeHTML(err.message || 'Error loading finance.')}</span>`;
      }
    }

    container.querySelector('#prizePoolForm')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const entryFee = Number(container.querySelector('#finEntryFeeInput')?.value);
      const prizePool = Number(container.querySelector('#finPrizePoolInput')?.value);
      if (!Number.isFinite(entryFee) || entryFee < 0 || !Number.isFinite(prizePool) || prizePool < 0) {
        if (helpers?.toast) helpers.toast('Entry fee and prize pool must be non-negative numbers.', 'error');
        return;
      }

      const btn = container.querySelector('#saveFinanceBtn');
      if (btn) btn.disabled = true;
      try {
        const headers = {
          'Content-Type': 'application/json',
          ...(typeof S.getAuthHeaders === 'function' ? S.getAuthHeaders() : {})
        };
        const res = await fetch('/api/m3/finance', {
          method: 'PUT',
          headers,
          body: JSON.stringify({ entryFee, prizePool, tournamentId: trn.id })
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Failed to update prize pool.');
        if (helpers?.toast) helpers.toast('Prize pool configuration saved!');
        loadFinance();
      } catch (err) {
        if (helpers?.toast) helpers.toast(err.message || 'Failed to update prize pool.', 'error');
      } finally {
        if (btn) btn.disabled = false;
      }
    });

    container.querySelector('#refreshFinanceBtn')?.addEventListener('click', loadFinance);
    loadFinance();
  }

  if (Registry && typeof Registry.registerTab === 'function') {
    Registry.registerTab('admin', {
      id: 'm3-f30-finance',
      label: 'Prize Pool & Entry Fee Tracker',
      render: renderFinanceTab
    });
  }
})(window);

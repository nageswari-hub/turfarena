(function (global) {
  const S = global.TurfStore;
  const Registry = global.TurfRegistry;

  async function renderDisciplineTab(container, helpers) {
    const state = S.getState();
    const trn = state.tournament || {};

    container.innerHTML = `
      <div class="card">
        <div class="card-header">
          <div>
            <h2 class="card-title">Discipline &amp; Card Suspension Tracker</h2>
            <p class="card-sub">${S.escapeHTML(trn.name || 'Tournament')} • Players with 2 yellow cards or 1 red card are automatically suspended.</p>
          </div>
          <button type="button" class="btn btn-ghost btn-sm" id="refreshDisciplineBtn">Refresh</button>
        </div>
        <div id="disciplineTableWrap" class="text-sm muted">Loading disciplinary records...</div>
      </div>
    `;

    const wrap = container.querySelector('#disciplineTableWrap');

    async function loadDiscipline() {
      wrap.innerHTML = '<div class="text-sm muted">Loading disciplinary records...</div>';
      try {
        const headers = typeof S.getAuthHeaders === 'function' ? S.getAuthHeaders() : {};
        const query = trn.id ? `?tournamentId=${encodeURIComponent(trn.id)}` : '';
        const res = await fetch(`/api/m3/discipline${query}`, { headers });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Failed to load discipline tracker.');

        const records = data.records || [];
        if (!records.length) {
          wrap.innerHTML = '<div class="text-sm muted" style="padding:12px 0;">No yellow or red card events recorded yet.</div>';
          return;
        }

        wrap.innerHTML = `
          <div style="overflow-x:auto;">
            <table style="width:100%; border-collapse:collapse; font-size:13px;">
              <thead>
                <tr style="text-align:left; border-bottom:1px solid var(--border);">
                  <th style="padding:8px;">Player</th>
                  <th style="padding:8px;">Team</th>
                  <th style="padding:8px;">Yellow</th>
                  <th style="padding:8px;">Red</th>
                  <th style="padding:8px;">Matches</th>
                  <th style="padding:8px;">Status</th>
                </tr>
              </thead>
              <tbody>
                ${records
                  .map(
                    (r) => `
                  <tr style="border-bottom:1px solid var(--border); ${r.suspended ? 'background:rgba(239,68,68,0.08);' : ''}">
                    <td style="padding:8px; font-weight:600;">${S.escapeHTML(r.playerName)}</td>
                    <td style="padding:8px;">${S.escapeHTML(r.teamName)}</td>
                    <td style="padding:8px;">🟨 ${r.yellowCards}</td>
                    <td style="padding:8px;">🟥 ${r.redCards}</td>
                    <td style="padding:8px;">${S.escapeHTML((r.matchRefs || []).join(', '))}</td>
                    <td style="padding:8px;">
                      ${
                        r.suspended
                          ? `<span class="badge badge-live">Suspended</span> <span class="text-sm muted">${S.escapeHTML(r.reason)}</span>`
                          : '<span class="badge badge-offpeak">Eligible</span>'
                      }
                    </td>
                  </tr>`
                  )
                  .join('')}
              </tbody>
            </table>
          </div>
        `;
      } catch (err) {
        wrap.innerHTML = `<div class="badge badge-live">${S.escapeHTML(err.message || 'Error loading discipline tracker.')}</div>`;
        if (helpers?.toast) helpers.toast(err.message || 'Failed to load discipline tracker.', 'error');
      }
    }

    container.querySelector('#refreshDisciplineBtn')?.addEventListener('click', loadDiscipline);
    loadDiscipline();
  }

  if (Registry && typeof Registry.registerTab === 'function') {
    Registry.registerTab('admin', {
      id: 'm3-f21-discipline',
      label: 'Discipline Tracker',
      render: renderDisciplineTab
    });
  }
})(window);

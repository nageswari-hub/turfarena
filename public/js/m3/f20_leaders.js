(function (global) {
  const S = global.TurfStore;
  const Registry = global.TurfRegistry;

  async function renderLeadersTab(container, helpers) {
    const state = S.getState();
    const trn = state.tournament || {};

    container.innerHTML = `
      <div class="card">
        <div class="card-header">
          <div>
            <h2 class="card-title">Golden Boot &amp; Top Scorers Leaderboard</h2>
            <p class="card-sub">${S.escapeHTML(trn.name || 'Tournament')} • Top 10 performers by goals/runs.</p>
          </div>
          <button type="button" class="btn btn-ghost btn-sm" id="refreshLeadersBtn">Refresh</button>
        </div>
        <div id="leadersTableWrap" class="text-sm muted">Loading leaderboard...</div>
      </div>
    `;

    const wrap = container.querySelector('#leadersTableWrap');

    async function loadLeaders() {
      wrap.innerHTML = '<div class="text-sm muted">Loading leaderboard...</div>';
      try {
        const headers = typeof S.getAuthHeaders === 'function' ? S.getAuthHeaders() : {};
        const query = trn.id ? `?tournamentId=${encodeURIComponent(trn.id)}` : '';
        const res = await fetch(`/api/m3/leaders${query}`, { headers });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Failed to load leaderboard.');

        const leaders = data.leaders || [];
        const unitLabel = data.scoringType === 'runs' ? 'Runs' : 'Goals';

        if (!leaders.length) {
          wrap.innerHTML = '<div class="text-sm muted" style="padding:12px 0;">No scoring events recorded yet.</div>';
          return;
        }

        wrap.innerHTML = `
          <div style="overflow-x:auto;">
            <table style="width:100%; border-collapse:collapse; font-size:13px;">
              <thead>
                <tr style="text-align:left; border-bottom:1px solid var(--border);">
                  <th style="padding:8px;">Rank</th>
                  <th style="padding:8px;">Player</th>
                  <th style="padding:8px;">Team</th>
                  <th style="padding:8px;">Matches</th>
                  <th style="padding:8px;">${unitLabel}</th>
                </tr>
              </thead>
              <tbody>
                ${leaders
                  .map(
                    (row) => `
                  <tr style="border-bottom:1px solid var(--border); ${row.rank === 1 ? 'background:rgba(245,158,11,0.1);' : ''}">
                    <td style="padding:8px; font-weight:700;">#${row.rank}</td>
                    <td style="padding:8px; font-weight:${row.rank === 1 ? '700' : '500'};">
                      ${S.escapeHTML(row.playerName)}
                      ${row.rank === 1 ? '<span class="badge badge-offpeak" style="margin-left:6px;">🥇 Golden Boot</span>' : ''}
                    </td>
                    <td style="padding:8px;">${S.escapeHTML(row.teamName)}</td>
                    <td style="padding:8px;">${row.matchesPlayed}</td>
                    <td style="padding:8px; font-weight:700;">${row.total}</td>
                  </tr>`
                  )
                  .join('')}
              </tbody>
            </table>
          </div>
        `;
      } catch (err) {
        wrap.innerHTML = `<div class="badge badge-live">${S.escapeHTML(err.message || 'Error loading leaderboard.')}</div>`;
        if (helpers?.toast) helpers.toast(err.message || 'Failed to load leaderboard.', 'error');
      }
    }

    container.querySelector('#refreshLeadersBtn')?.addEventListener('click', loadLeaders);
    loadLeaders();
  }

  if (Registry && typeof Registry.registerTab === 'function') {
    Registry.registerTab('admin', {
      id: 'm3-f20-leaders',
      label: 'Golden Boot & Leaders',
      render: renderLeadersTab
    });
  }
})(window);

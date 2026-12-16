(function (global) {
  const S = global.TurfStore;
  const Registry = global.TurfRegistry;

  function renderSpectatorTab(container, helpers) {
    const state = S.getState();
    const trn = state.tournament || {};
    const shareUrl = `${global.location.origin}/?spectator=1${trn.id ? `&tournamentId=${encodeURIComponent(trn.id)}` : ''}`;

    container.innerHTML = `
      <div class="card">
        <div class="card-header">
          <div>
            <h2 class="card-title">Public Spectator Scoreboard</h2>
            <p class="card-sub">Shareable, read-only live scoreboard for fans and players (no login required).</p>
          </div>
          <div style="display:flex; gap:8px;">
            <button type="button" class="btn btn-primary btn-sm" id="copySpectatorLinkBtn">Copy Spectator Link</button>
            <button type="button" class="btn btn-ghost btn-sm" id="refreshSpectatorBtn">Refresh</button>
          </div>
        </div>
        <div class="field" style="margin-bottom:14px;">
          <label>Shareable Public URL</label>
          <input class="input" id="spectatorShareUrl" readonly value="${S.escapeHTML(shareUrl)}" />
        </div>
        <div id="spectatorBoardWrap" class="text-sm muted">Loading public scoreboard...</div>
      </div>
    `;

    container.querySelector('#copySpectatorLinkBtn')?.addEventListener('click', async () => {
      try {
        await navigator.clipboard.writeText(shareUrl);
        if (helpers?.toast) helpers.toast('Spectator link copied to clipboard!');
      } catch {
        if (helpers?.toast) helpers.toast('Copy the URL from the input field.', 'error');
      }
    });

    const wrap = container.querySelector('#spectatorBoardWrap');

    async function loadPublicScoreboard() {
      try {
        const query = trn.id ? `?tournamentId=${encodeURIComponent(trn.id)}` : '';
        const res = await fetch(`/api/m3/public/scoreboard${query}`);
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Failed to load public scoreboard.');

        if (!data.tournament) {
          wrap.innerHTML = '<div class="text-sm muted">No public tournament available right now.</div>';
          return;
        }

        const matches = data.matches || [];
        wrap.innerHTML = `
          ${
            data.tournament.champion
              ? `<div class="badge badge-offpeak" style="margin-bottom:12px; font-size:13px;">🏆 Champion: ${S.escapeHTML(data.tournament.champion)}</div>`
              : ''
          }
          <div style="display:grid; grid-template-columns:repeat(auto-fit, minmax(240px, 1fr)); gap:10px;">
            ${matches
              .map(
                (m) => `
              <div class="card" style="background:var(--bg-elevated); padding:10px 12px;">
                <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:6px;">
                  <span class="text-sm muted">${S.escapeHTML(m.roundLabel || 'Match')}</span>
                  <span class="badge ${m.status === 'completed' ? 'badge-offpeak' : m.status === 'scheduled' ? 'badge-booked' : 'badge-live'}">${S.escapeHTML(String(m.status).toUpperCase())}</span>
                </div>
                <div style="display:flex; justify-content:space-between; font-weight:600;">
                  <span>${S.escapeHTML(m.teamA)}</span><span>${m.scoreA}</span>
                </div>
                <div style="display:flex; justify-content:space-between; font-weight:600; margin-top:4px;">
                  <span>${S.escapeHTML(m.teamB)}</span><span>${m.scoreB}</span>
                </div>
                ${m.mvpPlayer ? `<div class="text-sm muted" style="margin-top:6px;">🏅 MVP: ${S.escapeHTML(m.mvpPlayer)}</div>` : ''}
              </div>`
              )
              .join('')}
          </div>
        `;
      } catch (err) {
        wrap.innerHTML = `<span class="badge badge-live">${S.escapeHTML(err.message || 'Unable to load scoreboard.')}</span>`;
      }
    }

    container.querySelector('#refreshSpectatorBtn')?.addEventListener('click', loadPublicScoreboard);
    loadPublicScoreboard();
  }

  if (Registry && typeof Registry.registerTab === 'function') {
    Registry.registerTab('admin', {
      id: 'm3-f25-spectator',
      label: 'Spectator Link',
      render: renderSpectatorTab
    });
  }
})(window);

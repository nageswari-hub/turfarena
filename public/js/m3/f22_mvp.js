(function (global) {
  const S = global.TurfStore;
  const Registry = global.TurfRegistry;

  function renderMvpTab(container, helpers) {
    const state = S.getState();
    const trn = state.tournament || {};
    const matches = (trn.matches || []).filter((m) => m.teamA !== 'BYE' && m.teamB !== 'BYE');

    container.innerHTML = `
      <div class="card">
        <div class="card-header">
          <div>
            <h2 class="card-title">Match MVP Award Selector</h2>
            <p class="card-sub">${S.escapeHTML(trn.name || 'Tournament')} • Select and save the Most Valuable Player for any live or completed match.</p>
          </div>
        </div>
        ${
          matches.length === 0
            ? '<div class="text-sm muted" style="padding:12px 0;">No matches available yet.</div>'
            : `<div style="display:flex; flex-direction:column; gap:10px;">
                ${matches
                  .map(
                    (m) => `
                  <div class="card" style="background:var(--bg-elevated); padding:12px 14px;">
                    <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px; margin-bottom:8px;">
                      <div>
                        <strong>${S.escapeHTML(m.teamA)}</strong> vs <strong>${S.escapeHTML(m.teamB)}</strong>
                        <span class="text-sm muted" style="margin-left:8px;">(${S.escapeHTML(m.roundLabel || 'Match')} • ${m.scoreA}:${m.scoreB})</span>
                      </div>
                      <span class="badge ${m.mvpPlayer ? 'badge-offpeak' : 'badge-booked'}">
                        ${m.mvpPlayer ? `🏅 MVP: ${S.escapeHTML(m.mvpPlayer)}` : 'No MVP Selected'}
                      </span>
                    </div>
                    <div class="field-row" style="align-items:flex-end;">
                      <div class="field" style="flex:1;">
                        <label>Team</label>
                        <select class="select" data-mvp-team="${S.escapeHTML(m.id)}">
                          <option value="${S.escapeHTML(m.teamA)}">${S.escapeHTML(m.teamA)}</option>
                          <option value="${S.escapeHTML(m.teamB)}">${S.escapeHTML(m.teamB)}</option>
                        </select>
                      </div>
                      <div class="field" style="flex:2;">
                        <label>MVP Player Name</label>
                        <input class="input" data-mvp-player="${S.escapeHTML(m.id)}" value="${S.escapeHTML(m.mvpPlayer || '')}" placeholder="Enter player name" />
                      </div>
                      <button type="button" class="btn btn-primary btn-sm" data-save-mvp="${S.escapeHTML(m.id)}">Save MVP</button>
                    </div>
                  </div>`
                  )
                  .join('')}
              </div>`
        }
      </div>
    `;

    container.querySelectorAll('[data-save-mvp]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const matchId = btn.dataset.saveMvp;
        const team = container.querySelector(`[data-mvp-team="${matchId}"]`)?.value;
        const mvpPlayer = container.querySelector(`[data-mvp-player="${matchId}"]`)?.value?.trim();
        if (!mvpPlayer) {
          if (helpers?.toast) helpers.toast('Enter an MVP player name.', 'error');
          return;
        }
        btn.disabled = true;
        try {
          const headers = {
            'Content-Type': 'application/json',
            ...(typeof S.getAuthHeaders === 'function' ? S.getAuthHeaders() : {})
          };
          const res = await fetch(`/api/m3/matches/${encodeURIComponent(matchId)}/mvp`, {
            method: 'PATCH',
            headers,
            body: JSON.stringify({ mvpPlayer, team, mvpCount: 1 })
          });
          const data = await res.json();
          if (!res.ok) throw new Error(data.error || 'Failed to save MVP.');
          if (helpers?.toast) helpers.toast(`MVP saved: ${data.mvpPlayer}`);
          const targetMatch = (S.getState().tournament?.matches || []).find((x) => x.id === matchId);
          if (targetMatch) targetMatch.mvpPlayer = data.mvpPlayer;
          renderMvpTab(container, helpers);
        } catch (err) {
          if (helpers?.toast) helpers.toast(err.message || 'Error saving MVP.', 'error');
        } finally {
          btn.disabled = false;
        }
      });
    });
  }

  if (Registry && typeof Registry.registerTab === 'function') {
    Registry.registerTab('admin', {
      id: 'm3-f22-mvp',
      label: 'Match MVP Selector',
      render: renderMvpTab
    });
  }
})(window);

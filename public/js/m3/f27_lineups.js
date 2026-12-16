(function (global) {
  const S = global.TurfStore;
  const Registry = global.TurfRegistry;

  function renderLineupsTab(container, helpers) {
    const state = S.getState();
    const trn = state.tournament || {};
    const maxSquad = trn.rulebook?.maxSquadSize || 11;
    const matches = (trn.matches || []).filter((m) => m.teamA !== 'BYE' && m.teamB !== 'BYE');

    container.innerHTML = `
      <div class="card">
        <div class="card-header">
          <div>
            <h2 class="card-title">Match Lineups &amp; Starting Squad Sheet</h2>
            <p class="card-sub">${S.escapeHTML(trn.name || 'Tournament')} • Max ${maxSquad} players per side. Editable before kickoff.</p>
          </div>
        </div>
        ${
          matches.length === 0
            ? '<div class="text-sm muted" style="padding:12px 0;">No matches available yet.</div>'
            : `<div style="display:flex; flex-direction:column; gap:10px;">
                ${matches
                  .map((m) => {
                    const locked = m.status !== 'scheduled';
                    const lineA = (m.lineups?.teamA || []).join(', ');
                    const lineB = (m.lineups?.teamB || []).join(', ');
                    return `
                      <div class="card" style="background:var(--bg-elevated); padding:12px 14px;">
                        <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px; margin-bottom:8px;">
                          <div>
                            <strong>${S.escapeHTML(m.teamA)}</strong> vs <strong>${S.escapeHTML(m.teamB)}</strong>
                            <span class="text-sm muted" style="margin-left:8px;">(${S.escapeHTML(m.roundLabel || 'Match')})</span>
                          </div>
                          <span class="badge ${locked ? 'badge-live' : 'badge-offpeak'}">${locked ? 'Locked (Started)' : 'Editable'}</span>
                        </div>
                        <div class="field-row" style="align-items:flex-end;">
                          <div class="field" style="flex:1;">
                            <label>${S.escapeHTML(m.teamA)} Starting XI (comma-separated)</label>
                            <input class="input" data-lineup-a="${S.escapeHTML(m.id)}" value="${S.escapeHTML(lineA)}" placeholder="Player 1, Player 2..." ${locked ? 'disabled' : ''} />
                          </div>
                          <div class="field" style="flex:1;">
                            <label>${S.escapeHTML(m.teamB)} Starting XI (comma-separated)</label>
                            <input class="input" data-lineup-b="${S.escapeHTML(m.id)}" value="${S.escapeHTML(lineB)}" placeholder="Player 1, Player 2..." ${locked ? 'disabled' : ''} />
                          </div>
                          <button type="button" class="btn btn-primary btn-sm" data-save-lineup="${S.escapeHTML(m.id)}" ${locked ? 'disabled' : ''}>Save Lineup</button>
                        </div>
                      </div>`;
                  })
                  .join('')}
              </div>`
        }
      </div>
    `;

    container.querySelectorAll('[data-save-lineup]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const matchId = btn.dataset.saveLineup;
        const rawA = container.querySelector(`[data-lineup-a="${matchId}"]`)?.value || '';
        const rawB = container.querySelector(`[data-lineup-b="${matchId}"]`)?.value || '';
        const teamA = rawA.split(',').map((s) => s.trim()).filter(Boolean);
        const teamB = rawB.split(',').map((s) => s.trim()).filter(Boolean);

        btn.disabled = true;
        try {
          const headers = {
            'Content-Type': 'application/json',
            ...(typeof S.getAuthHeaders === 'function' ? S.getAuthHeaders() : {})
          };
          const res = await fetch(`/api/m3/matches/${encodeURIComponent(matchId)}/lineups`, {
            method: 'PUT',
            headers,
            body: JSON.stringify({ teamA, teamB })
          });
          const data = await res.json();
          if (!res.ok) throw new Error(data.error || 'Failed to save lineups.');

          const targetMatch = (S.getState().tournament?.matches || []).find((x) => x.id === matchId);
          if (targetMatch) targetMatch.lineups = data.lineups;
          if (helpers?.toast) helpers.toast('Starting lineups saved!');
        } catch (err) {
          if (helpers?.toast) helpers.toast(err.message || 'Failed to save lineups.', 'error');
        } finally {
          btn.disabled = false;
        }
      });
    });
  }

  if (Registry && typeof Registry.registerTab === 'function') {
    Registry.registerTab('admin', {
      id: 'm3-f27-lineups',
      label: 'Match Lineups',
      render: renderLineupsTab
    });
  }
})(window);

(function (global) {
  const S = global.TurfStore;
  const Registry = global.TurfRegistry;

  function renderWalkoverTab(container, helpers) {
    const state = S.getState();
    const trn = state.tournament || {};
    const eligibleMatches = (trn.matches || []).filter(
      (m) => m.status !== 'completed' && m.teamA !== 'BYE' && m.teamB !== 'BYE' && !m.teamA.startsWith('TBD') && !m.teamB.startsWith('TBD')
    );

    container.innerHTML = `
      <div class="card">
        <div class="card-header">
          <div>
            <h2 class="card-title">Award Walkover / Forfeit Resolution</h2>
            <p class="card-sub">${S.escapeHTML(trn.name || 'Tournament')} • Award a 3–0 walkover to the present team and advance them automatically.</p>
          </div>
        </div>
        ${
          eligibleMatches.length === 0
            ? '<div class="text-sm muted" style="padding:12px 0;">No scheduled matches eligible for walkover resolution.</div>'
            : `<div style="display:flex; flex-direction:column; gap:10px;">
                ${eligibleMatches
                  .map(
                    (m) => `
                  <div class="card" style="background:var(--bg-elevated); padding:12px 14px;">
                    <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px; margin-bottom:8px;">
                      <div>
                        <strong>${S.escapeHTML(m.teamA)}</strong> vs <strong>${S.escapeHTML(m.teamB)}</strong>
                        <span class="text-sm muted" style="margin-left:8px;">(${S.escapeHTML(m.roundLabel || 'Match')} • ${S.escapeHTML(m.date)} ${m.hour}:00)</span>
                      </div>
                      <span class="badge badge-booked">Proposed: 3–0 Walkover</span>
                    </div>
                    <div class="field-row" style="align-items:flex-end;">
                      <div class="field" style="flex:1;">
                        <label>Present / Winning Team</label>
                        <select class="select" data-wo-winner="${S.escapeHTML(m.id)}">
                          <option value="${S.escapeHTML(m.teamA)}">${S.escapeHTML(m.teamA)}</option>
                          <option value="${S.escapeHTML(m.teamB)}">${S.escapeHTML(m.teamB)}</option>
                        </select>
                      </div>
                      <div class="field" style="flex:2;">
                        <label>Forfeit Reason</label>
                        <input class="input" data-wo-reason="${S.escapeHTML(m.id)}" placeholder="Opponent absent / forfeited" />
                      </div>
                      <button type="button" class="btn btn-danger btn-sm" data-award-wo="${S.escapeHTML(m.id)}">Award 3–0 Walkover</button>
                    </div>
                  </div>`
                  )
                  .join('')}
              </div>`
        }
      </div>
    `;

    container.querySelectorAll('[data-award-wo]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const matchId = btn.dataset.awardWo;
        const winnerTeam = container.querySelector(`[data-wo-winner="${matchId}"]`)?.value;
        const reason = container.querySelector(`[data-wo-reason="${matchId}"]`)?.value?.trim();
        if (!reason) {
          if (helpers?.toast) helpers.toast('Enter a forfeiture reason.', 'error');
          return;
        }
        if (!window.confirm(`Award a 3–0 walkover to ${winnerTeam}?`)) return;

        btn.disabled = true;
        try {
          const headers = {
            'Content-Type': 'application/json',
            ...(typeof S.getAuthHeaders === 'function' ? S.getAuthHeaders() : {})
          };
          const res = await fetch(`/api/m3/matches/${encodeURIComponent(matchId)}/walkover`, {
            method: 'POST',
            headers,
            body: JSON.stringify({ winnerTeam, reason })
          });
          const data = await res.json();
          if (!res.ok) throw new Error(data.error || 'Failed to award walkover.');
          if (helpers?.toast) helpers.toast(`Walkover (3–0) awarded to ${data.winner}!`);
          const targetMatch = (S.getState().tournament?.matches || []).find((x) => x.id === matchId);
          if (targetMatch) {
            targetMatch.status = 'completed';
            targetMatch.winner = data.winner;
          }
          renderWalkoverTab(container, helpers);
        } catch (err) {
          if (helpers?.toast) helpers.toast(err.message || 'Error awarding walkover.', 'error');
        } finally {
          btn.disabled = false;
        }
      });
    });
  }

  if (Registry && typeof Registry.registerTab === 'function') {
    Registry.registerTab('admin', {
      id: 'm3-f24-walkover',
      label: 'Award Walkover',
      render: renderWalkoverTab
    });
  }
})(window);

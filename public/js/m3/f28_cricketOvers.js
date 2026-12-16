(function (global) {
  const S = global.TurfStore;
  const Registry = global.TurfRegistry;

  function renderCricketTab(container, helpers) {
    const state = S.getState();
    const trn = state.tournament || {};
    const matches = (trn.matches || []).filter((m) => m.teamA !== 'BYE' && m.teamB !== 'BYE');

    container.innerHTML = `
      <div class="card">
        <div class="card-header">
          <div>
            <h2 class="card-title">Box Cricket Overs &amp; Wickets Tracker</h2>
            <p class="card-sub">${S.escapeHTML(trn.name || 'Tournament')} • Ball-by-ball runs, wickets, and overs (6 legal balls = 1.0 over).</p>
          </div>
        </div>
        ${
          matches.length === 0
            ? '<div class="text-sm muted" style="padding:12px 0;">No matches available yet.</div>'
            : `<div style="display:flex; flex-direction:column; gap:10px;">
                ${matches
                  .map((m) => {
                    const c = m.cricket || {
                      inningsA: { runs: m.scoreA || 0, wickets: 0, legalBalls: 0, overs: '0.0' },
                      inningsB: { runs: m.scoreB || 0, wickets: 0, legalBalls: 0, overs: '0.0' }
                    };
                    return `
                      <div class="card" style="background:var(--bg-elevated); padding:12px 14px;">
                        <div style="display:flex; justify-content:space-between; flex-wrap:wrap; gap:8px; margin-bottom:10px;">
                          <div>
                            <strong>${S.escapeHTML(m.teamA)}</strong>: ${c.inningsA.runs}/${c.inningsA.wickets} (${c.inningsA.overs} ov)
                            <span class="muted" style="margin:0 8px;">vs</span>
                            <strong>${S.escapeHTML(m.teamB)}</strong>: ${c.inningsB.runs}/${c.inningsB.wickets} (${c.inningsB.overs} ov)
                          </div>
                          <span class="badge ${m.status === 'completed' ? 'badge-offpeak' : 'badge-live'}">${S.escapeHTML(String(m.status).toUpperCase())}</span>
                        </div>
                        <div style="display:flex; gap:6px; flex-wrap:wrap; align-items:center;">
                          <select class="select" style="width:auto;" data-cr-inn="${S.escapeHTML(m.id)}">
                            <option value="A">Innings: ${S.escapeHTML(m.teamA)}</option>
                            <option value="B">Innings: ${S.escapeHTML(m.teamB)}</option>
                          </select>
                          <button type="button" class="btn btn-ghost btn-sm" data-cr-ball="${S.escapeHTML(m.id)}:0:0">0</button>
                          <button type="button" class="btn btn-primary btn-sm" data-cr-ball="${S.escapeHTML(m.id)}:1:0">+1</button>
                          <button type="button" class="btn btn-primary btn-sm" data-cr-ball="${S.escapeHTML(m.id)}:4:0">+4</button>
                          <button type="button" class="btn btn-primary btn-sm" data-cr-ball="${S.escapeHTML(m.id)}:6:0">+6</button>
                          <button type="button" class="btn btn-danger btn-sm" data-cr-ball="${S.escapeHTML(m.id)}:0:1">Wicket</button>
                        </div>
                      </div>`;
                  })
                  .join('')}
              </div>`
        }
      </div>
    `;

    container.querySelectorAll('[data-cr-ball]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const [matchId, runsStr, wicketStr] = btn.dataset.crBall.split(':');
        const innings = container.querySelector(`[data-cr-inn="${matchId}"]`)?.value || 'A';
        btn.disabled = true;
        try {
          const headers = {
            'Content-Type': 'application/json',
            ...(typeof S.getAuthHeaders === 'function' ? S.getAuthHeaders() : {})
          };
          const res = await fetch(`/api/m3/matches/${encodeURIComponent(matchId)}/ball`, {
            method: 'POST',
            headers,
            body: JSON.stringify({
              innings,
              runs: Number(runsStr),
              isWicket: wicketStr === '1',
              isExtra: false
            })
          });
          const data = await res.json();
          if (!res.ok) throw new Error(data.error || 'Failed to record ball.');
          const targetMatch = (S.getState().tournament?.matches || []).find((x) => x.id === matchId);
          if (targetMatch) {
            targetMatch.cricket = data.cricket;
            targetMatch.scoreA = data.cricket.inningsA.runs;
            targetMatch.scoreB = data.cricket.inningsB.runs;
          }
          if (helpers?.toast) helpers.toast('Ball recorded!');
          renderCricketTab(container, helpers);
        } catch (err) {
          if (helpers?.toast) helpers.toast(err.message || 'Failed to record ball.', 'error');
        } finally {
          btn.disabled = false;
        }
      });
    });
  }

  if (Registry && typeof Registry.registerTab === 'function') {
    Registry.registerTab('admin', {
      id: 'm3-f28-cricket-overs',
      label: 'Cricket Scorecard',
      render: renderCricketTab
    });
  }
})(window);

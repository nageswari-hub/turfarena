(function (global) {
  const S = global.TurfStore;
  const Registry = global.TurfRegistry;

  function renderThirdPlaceTab(container, helpers) {
    const state = S.getState();
    const trn = state.tournament || {};
    const matches = trn.matches || [];
    const sf1 = matches.find((m) => m.id === 'M-SF1');
    const sf2 = matches.find((m) => m.id === 'M-SF2');
    const thirdMatch = matches.find((m) => m.id === 'M-3RD');

    const loser1 = sf1?.status === 'completed' && sf1.winner ? (sf1.winner === sf1.teamA ? sf1.teamB : sf1.teamA) : 'TBD (SF1 Loser)';
    const loser2 = sf2?.status === 'completed' && sf2.winner ? (sf2.winner === sf2.teamA ? sf2.teamB : sf2.teamA) : 'TBD (SF2 Loser)';

    container.innerHTML = `
      <div class="card">
        <div class="card-header">
          <div>
            <h2 class="card-title">3rd-Place Playoff Fixture Generator</h2>
            <p class="card-sub">${S.escapeHTML(trn.name || 'Tournament')} • Generate a bronze-medal playoff from the two semifinal losers.</p>
          </div>
          <button type="button" class="btn btn-primary btn-sm" id="genThirdPlaceBtn" ${thirdMatch ? 'disabled' : ''}>
            ${thirdMatch ? '3rd-Place Generated' : 'Generate 3rd-Place Playoff'}
          </button>
        </div>

        <div class="card" style="background:var(--bg-elevated); padding:12px; margin-bottom:12px;">
          <div class="text-sm muted" style="margin-bottom:4px;">Eligible Semifinal Losers</div>
          <div><strong>${S.escapeHTML(loser1)}</strong> vs <strong>${S.escapeHTML(loser2)}</strong></div>
        </div>

        ${
          thirdMatch
            ? `<div class="card" style="background:var(--bg-elevated); padding:12px;">
                <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px;">
                  <div>
                    <strong>${S.escapeHTML(thirdMatch.teamA)}</strong> vs <strong>${S.escapeHTML(thirdMatch.teamB)}</strong>
                    <div class="text-sm muted">${S.escapeHTML(thirdMatch.date)} • ${thirdMatch.hour}:00 • Score: ${thirdMatch.scoreA} : ${thirdMatch.scoreB}</div>
                  </div>
                  ${
                    thirdMatch.winner
                      ? `<span class="badge badge-offpeak">🥉 Bronze: ${S.escapeHTML(thirdMatch.winner)}</span>`
                      : `<span class="badge badge-booked">${S.escapeHTML(String(thirdMatch.status).toUpperCase())}</span>`
                  }
                </div>
              </div>`
            : '<div class="text-sm muted">No 3rd-Place Playoff fixture generated yet.</div>'
        }
      </div>
    `;

    container.querySelector('#genThirdPlaceBtn')?.addEventListener('click', async () => {
      if (!window.confirm('Generate the 3rd-Place Playoff match (M-3RD) from the semifinal losers?')) return;
      const btn = container.querySelector('#genThirdPlaceBtn');
      if (btn) btn.disabled = true;
      try {
        const headers = {
          'Content-Type': 'application/json',
          ...(typeof S.getAuthHeaders === 'function' ? S.getAuthHeaders() : {})
        };
        const res = await fetch('/api/m3/tournaments/active/third-place', {
          method: 'POST',
          headers,
          body: JSON.stringify({})
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Failed to generate 3rd-Place Playoff.');
        if (trn.matches) trn.matches.push(data.match);
        if (helpers?.toast) helpers.toast('3rd-Place Playoff (M-3RD) generated!');
        renderThirdPlaceTab(container, helpers);
      } catch (err) {
        if (helpers?.toast) helpers.toast(err.message || 'Failed to generate 3rd-Place Playoff.', 'error');
        if (btn) btn.disabled = false;
      }
    });
  }

  if (Registry && typeof Registry.registerTab === 'function') {
    Registry.registerTab('admin', {
      id: 'm3-f31-third-place',
      label: '3rd-Place Playoff',
      render: renderThirdPlaceTab
    });
  }
})(window);

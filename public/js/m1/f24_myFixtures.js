(function (global) {
  const { TurfRegistry, TurfStore: S } = global;
  if (!TurfRegistry?.registerTab) {
    console.error('My Fixtures requires TurfRegistry.registerTab.');
    return;
  }

  async function request(path, signal) {
    const response = await fetch('/api/' + path, {
      headers: S.getAuthHeaders(), cache: 'no-store', signal
    });
    if (!response.headers.get('content-type')?.includes('application/json')) {
      throw new Error('Fixture service unavailable.');
    }
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || 'Could not load fixtures.');
    return data;
  }

  function render(container) {
    const auth = S.getState().auth;
    const token = auth?.token;
    if (!token) {
      container.textContent = 'Sign in to view your team fixtures.';
      return;
    }
    container.innerHTML = `
      <section class="card">
        <div class="card-header">
          <div>
            <h2 class="card-title">My Fixtures</h2>
            <p class="card-sub">Upcoming and live matches · All times in IST</p>
          </div>
          <div class="field-row">
            <label class="field">Team<select class="select" disabled></select></label>
            <button class="btn btn-ghost btn-sm">Refresh</button>
          </div>
        </div>
        <p class="text-sm muted" role="status"></p>
        <div class="kpi-grid"></div>
      </section>`;
    const select = container.querySelector('select');
    const refresh = container.querySelector('button');
    const status = container.querySelector('[role="status"]');
    const grid = container.querySelector('.kpi-grid');
    const esc = S.escapeHTML;
    let controller;

    async function load(refreshTeams) {
      controller?.abort();
      controller = new AbortController();
      const { signal } = controller;
      const current = () => !signal.aborted && grid.isConnected && S.getState().auth?.token === token;
      if (!current()) return;
      refresh.disabled = true;
      grid.replaceChildren();
      status.textContent = 'Loading fixtures…';
      try {
        if (refreshTeams) {
          const path = auth.user.role === 'captain' ? 'teams' : 'teams/mine';
          const teams = await request(path, signal);
          if (!current()) return;
          const previous = select.value;
          select.replaceChildren(...teams.map(t => new Option(t.name + ' · ' + t.sport, t._id)));
          select.disabled = teams.length === 0;
          if (!teams.length) {
            status.textContent = 'Join or create a team to see its fixtures.';
            return;
          }
          if (teams.some(t => t._id === previous)) select.value = previous;
        }
        const query = new URLSearchParams({ team: select.value });
        const { fixtures, teamName } = await request('m1/fixtures?' + query, signal);
        if (!current()) return;
        status.textContent = fixtures.length ? teamName + ' · Next kickoff first'
          : 'No upcoming or live matches for ' + teamName + '.';
        grid.innerHTML = fixtures.map(f => `
          <article class="kpi-card">
            <div class="card-header">
              <span class="kpi-label">${esc(f.tournamentName)}</span>
              ${f.status === 'live'
                ? '<span class="badge badge-offpeak">Live</span>'
                : '<span class="badge badge-tournament">Scheduled</span>'}
            </div>
            <h3 class="card-title">vs ${esc(f.opponent)}</h3>
            <p>${esc(f.date)} · <strong>${esc(f.time)} IST</strong></p>
            <div class="kpi-meta">Pitch · ${esc(f.pitch)}</div>
          </article>`).join('');
      } catch (err) {
        if (current()) status.textContent = err.message;
      } finally {
        if (current()) refresh.disabled = false;
      }
    }

    select.onchange = () => load(false);
    refresh.onclick = () => load(true);
    load(true);
  }

  TurfRegistry.registerTab({ id: 'm1-f24-fixtures', label: 'My Fixtures', render });
})(window);

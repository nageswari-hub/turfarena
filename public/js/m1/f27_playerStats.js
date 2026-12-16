(function (global) {
  const { TurfRegistry, TurfStore: S } = global;
  if (!TurfRegistry?.registerTab) {
    console.error('My Career Stats requires TurfRegistry.registerTab.');
    return;
  }

  const metrics = [
    ['goals', 'Goals', 'var(--emerald)'],
    ['yellowCards', 'Yellow cards', 'var(--amber)'],
    ['redCards', 'Red cards', '#f87171'],
    ['mvpAwards', 'MVP awards', 'var(--violet)']
  ];
  const esc = value => S.escapeHTML(String(value));
  let dispose;

  function display(output, { stats, leaderboard, myPosition }) {
    const rows = [...leaderboard];
    if (myPosition && !rows.some(row => row.isMe)) rows.push(myPosition);
    const hasStats = metrics.some(([key]) => stats[key] > 0);
    output.innerHTML = `
      <div class="kpi-grid">
        ${metrics.map(([key, label, color]) => `
          <div class="kpi-card">
            <div class="kpi-label">${label}</div>
            <div class="kpi-value" style="color:${color}">${esc(stats[key])}</div>
          </div>`).join('')}
      </div>
      ${hasStats ? '' : '<p class="muted">No career events linked to your account yet.</p>'}
      <div class="card-header">
        <h3 class="card-title">Top scorers</h3>
        ${myPosition ? `<span class="badge badge-offpeak">Your rank · #${esc(myPosition.rank)}</span>` : ''}
      </div>
      ${rows.length ? `<div class="table-wrap">
        <table>
          <thead><tr><th>Rank</th><th>Player</th><th>Team</th><th>Total goals</th></tr></thead>
          <tbody>${rows.map(row => `
            <tr ${row.isMe ? 'style="background:rgba(16,185,129,.14);color:var(--emerald)"' : ''}>
              <td>#${esc(row.rank)}</td>
              <td>${esc(row.playerName)} ${row.isMe ? '<span class="badge badge-offpeak">You</span>' : ''}</td>
              <td>${esc(row.team || '—')}</td>
              <td><strong>${esc(row.goals)}</strong></td>
            </tr>`).join('')}
          </tbody>
        </table>
      </div>` : '<p class="muted">No goals recorded for named players yet.</p>'}`;
  }

  function render(container) {
    dispose?.();
    const token = S.getState().auth?.token;
    if (!token) {
      container.textContent = 'Sign in to view your career statistics.';
      return;
    }
    container.innerHTML = `
      <section class="card">
        <div class="card-header">
          <h2 class="card-title">My Career Stats</h2>
          <button class="btn btn-ghost btn-sm">Refresh</button>
        </div>
        <p class="text-sm muted" role="status">Loading match statistics…</p>
        <div data-stats></div>
      </section>`;
    const output = container.querySelector('[data-stats]');
    const status = container.querySelector('[role="status"]');
    const button = container.querySelector('button');
    const controller = new AbortController();
    const current = () => !controller.signal.aborted && output.isConnected && S.getState().auth?.token === token;
    let timer;

    function cleanup() {
      clearTimeout(timer);
      controller.abort();
      if (dispose === cleanup) dispose = undefined;
    }

    async function load() {
      if (!current()) return cleanup();
      clearTimeout(timer);
      if (button.disabled) return;
      if (document.hidden || !output.getClientRects().length) {
        timer = setTimeout(load, 20000);
        return;
      }
      button.disabled = true;
      button.textContent = 'Refreshing…';
      try {
        const response = await fetch('/api/m1/stats', {
          headers: S.getAuthHeaders(), cache: 'no-store', signal: controller.signal
        });
        if (!response.headers.get('content-type')?.includes('application/json')) {
          throw new Error('Career statistics service unavailable.');
        }
        const data = await response.json();
        if (!current()) return;
        if (!response.ok) throw new Error(data.error || 'Unable to load statistics.');
        display(output, data);
        status.textContent = 'All tournaments · Updates every 20 seconds';
      } catch (err) {
        if (current()) status.textContent = err.message + (output.childElementCount ? ' Showing previous results.' : '');
      } finally {
        if (current()) {
          button.disabled = false;
          button.textContent = 'Refresh';
          timer = setTimeout(load, 20000);
        }
      }
    }
    dispose = cleanup;
    button.onclick = load;
    load();
    return cleanup;
  }

  TurfRegistry.registerTab({ id: 'm1-f27-stats', label: 'My Career Stats', render });
})(window);

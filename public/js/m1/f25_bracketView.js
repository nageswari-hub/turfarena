(function (global) {
  const { TurfRegistry, TurfStore: S } = global;
  if (!TurfRegistry?.registerTab) {
    console.error('Tournament Bracket requires TurfRegistry.registerTab.');
    return;
  }

  const esc = value => S.escapeHTML(String(value ?? ''));
  const same = (a, b) => Boolean(a && b && a.trim().toLowerCase() === b.trim().toLowerCase());

  function draw(view, tournament) {
    const { rounds } = tournament;
    const width = 224, gap = 48, height = 116, heading = 34;
    const span = Math.max(...rounds.map(r => r.matches.length)) * (height + 22);
    const totalWidth = rounds.length * (width + gap) - gap;
    const positions = new Map();
    const headings = rounds.map((round, column) => {
      const x = column * (width + gap);
      round.matches.forEach((match, index) => {
        const y = heading + (index + 0.5) * span / round.matches.length;
        positions.set(match.id, { match, x, y });
      });
      return `<strong class="kpi-label" style="position:absolute;left:${x}px;width:${width}px;text-align:center">
        ${esc(round.label || 'Round ' + round.round)}</strong>`;
    }).join('');

    const links = [];
    const cards = [];
    for (const { match: m, x, y } of positions.values()) {
      const next = positions.get(m.nextMatchId);
      const mine = m.ownA || m.ownB;
      const advanced = (m.ownA && same(m.winner, m.teamA)) || (m.ownB && same(m.winner, m.teamB));
      if (next) {
        const middle = (x + width + next.x) / 2;
        const end = next.y + (m.nextSlot === 'A' ? -12 : m.nextSlot === 'B' ? 12 : 0);
        links.push(`<path d="M${x + width} ${y} H${middle} V${end} H${next.x}"
          stroke="${advanced ? 'var(--emerald)' : '#64748b'}" stroke-width="${advanced ? 3 : 1.5}"/>`);
      }
      const side = (team, score, own) => {
        const won = same(m.winner, team);
        return `<div class="f25-side" style="color:${own ? 'var(--emerald)' : 'inherit'}">
          <span title="${esc(team)}">${own ? '★ ' : ''}${esc(team || 'TBD')}</span>
          ${won ? '<small>Winner</small>' : ''}
          <b>${m.status === 'scheduled' ? '–' : esc(score ?? '–')}</b>
        </div>`;
      };
      const live = m.status === 'live';
      const label = live ? 'Live' : m.status === 'completed' ? 'Final' : 'Upcoming';
      const time = Number.isInteger(m.hour) ? String(m.hour).padStart(2, '0') + ':00 IST' : 'Time TBD';
      cards.push(`
        <article class="f25-match" tabindex="0" style="left:${x}px;top:${y - height / 2}px;width:${width}px;height:${height}px;
          border-color:${mine ? 'var(--emerald)' : 'var(--border-strong)'}">
          <div class="f25-side">
            <span class="text-sm muted">Match ${esc(m.matchNo)}</span>
            <span class="badge ${live ? 'badge-offpeak' : 'badge-tournament'}">${label}</span>
          </div>
          ${side(m.teamA, m.scoreA, m.ownA)}
          ${side(m.teamB, m.scoreB, m.ownB)}
          <small class="muted">${esc(m.date)} · ${time}</small>
        </article>`);
    }
    view.innerHTML = `<div style="position:relative;width:${totalWidth}px;height:${span + heading}px">
      <svg aria-hidden="true" width="${totalWidth}" height="${span + heading}" fill="none"
        style="position:absolute;inset:0;pointer-events:none">${links.join('')}</svg>
      ${headings}${cards.join('')}
    </div>`;
  }

  function render(container) {
    const token = S.getState().auth?.token;
    if (!token) {
      container.textContent = 'Sign in to view tournament brackets.';
      return;
    }
    container.innerHTML = `
      <style>
        .f25-view {overflow-x:auto;max-width:100%;padding:3px 2px 12px;overscroll-behavior-x:contain}
        .f25-match {position:absolute;box-sizing:border-box;display:grid;align-content:space-between;
          background:var(--bg-elevated);border:1px solid;border-radius:12px;padding:9px 12px;font-size:13px}
        .f25-match:focus-visible {outline:2px solid var(--emerald)}
        .f25-side {display:flex;align-items:center;justify-content:space-between;gap:7px;min-width:0}
        .f25-side span:first-child {overflow:hidden;text-overflow:ellipsis;white-space:nowrap;flex:1}
        .f25-side small {color:var(--amber)}
        .f25-side b {min-width:18px;text-align:right;font-variant-numeric:tabular-nums}
      </style>
      <section class="card" style="min-width:0;max-width:100%">
        <div class="card-header">
          <h2 class="card-title">Tournament Bracket</h2>
          <div class="field-row" style="max-width:100%">
            <label class="field" style="max-width:100%">Tournament<select class="select" disabled></select></label>
            <button class="btn btn-ghost btn-sm">Refresh</button>
          </div>
        </div>
        <p class="text-sm muted" role="status">Loading brackets…</p>
        <div class="f25-view" role="region" aria-label="Knockout rounds" tabindex="0"></div>
      </section>`;
    const select = container.querySelector('select');
    const refresh = container.querySelector('button');
    const status = container.querySelector('[role="status"]');
    const view = container.querySelector('.f25-view');
    const current = () => view.isConnected && token === S.getState().auth?.token;
    let tournaments = [], timer, previous;

    function show() {
      const event = tournaments.find(t => t.id === select.value);
      if (!event) {
        view.replaceChildren();
        previous = null;
        status.textContent = 'No active knockout brackets yet.';
        return;
      }
      const snapshot = JSON.stringify(event);
      if (snapshot !== previous) {
        const offset = view.scrollLeft;
        draw(view, event);
        view.scrollLeft = offset;
        previous = snapshot;
      }
      const own = event.ownTeams.length ? ' · ★ ' + event.ownTeams.join(', ') : '';
      status.textContent = event.sport + own + ' · Updates every 20 seconds';
    }

    async function load() {
      clearTimeout(timer);
      if (!current()) return;
      refresh.disabled = true;
      if (previous) status.textContent = 'Refreshing bracket…';
      try {
        const response = await fetch('/api/m1/tournaments/active/bracket', {
          headers: S.getAuthHeaders(), cache: 'no-store'
        });
        if (!response.headers.get('content-type')?.includes('application/json')) {
          throw new Error('Tournament bracket service unavailable.');
        }
        const data = await response.json();
        if (!current()) return;
        if (!response.ok) throw new Error(data.error || 'Unable to load brackets.');
        const selected = select.value;
        tournaments = data.tournaments;
        select.replaceChildren(...tournaments.map(t => new Option(t.name, t.id)));
        select.disabled = !tournaments.length;
        if (tournaments.some(t => t.id === selected)) select.value = selected;
        else view.scrollLeft = 0;
        show();
      } catch (err) {
        if (current()) status.textContent = err.message + (previous ? ' Showing the last loaded bracket.' : ' Try Refresh.');
      } finally {
        if (current()) {
          refresh.disabled = false;
          timer = setTimeout(load, 20000);
        }
      }
    }
    select.onchange = () => {
      view.scrollLeft = 0;
      show();
    };
    refresh.onclick = load;
    load();
  }

  TurfRegistry.registerTab({ id: 'm1-f25-bracket', label: 'Tournament Bracket', render });
})(window);

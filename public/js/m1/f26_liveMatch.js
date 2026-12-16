(function (global) {
  const { TurfRegistry, TurfStore: S } = global;
  if (!TurfRegistry?.registerTab) {
    console.error('Live Scorecard requires TurfRegistry.registerTab.');
    return;
  }

  const esc = value => S.escapeHTML(String(value ?? ''));
  const clock = new Intl.DateTimeFormat('en-IN', {
    hour: '2-digit', minute: '2-digit', second: '2-digit', timeZone: 'Asia/Kolkata'
  });
  let dispose;

  function eventRow(event) {
    const label = event.type.replace(/[_-]/g, ' ');
    const color = /red card/i.test(label) ? '#f87171' : /yellow card/i.test(label)
      ? 'var(--amber)' : /goal/i.test(label) ? 'var(--emerald)' : 'inherit';
    const time = event.timestamp ? new Date(event.timestamp) : null;
    return `<li>
      <strong>${esc(event.minute)}′</strong>
      <div><b style="color:${color}">${esc(label)}</b> · ${esc(event.team)}
        ${event.detail && event.detail !== 'Match Event' ? `<div class="muted text-sm">${esc(event.detail)}</div>` : ''}
      </div>
      ${time && Number.isFinite(time.getTime()) ? `<small class="muted">${clock.format(time)} IST</small>` : ''}
    </li>`;
  }

  function scorecard(match) {
    return `<article class="card f26-card">
      <div class="card-header">
        <div><h3 class="card-title">${esc(match.tournamentName)}</h3>
          <div class="card-sub">${esc(match.sport)} · ${esc(match.roundLabel)}</div>
        </div>
        <span class="badge badge-offpeak f26-live">LIVE</span>
      </div>
      <div class="f26-score">
        <strong>${esc(match.teamA)}</strong>
        <b>${esc(match.scoreA)} – ${esc(match.scoreB)}</b>
        <strong>${esc(match.teamB)}</strong>
      </div>
      <h4 class="kpi-label">Match timeline</h4>
      ${match.events.length ? `<ol>${match.events.map(eventRow).join('')}</ol>`
        : '<p class="text-sm muted">No match events yet.</p>'}
    </article>`;
  }

  function render(container) {
    dispose?.();
    const token = S.getState().auth?.token;
    if (!token) {
      container.textContent = 'Sign in to follow live matches.';
      return;
    }
    container.innerHTML = `
      <style>
        .f26-live::before {content:"";width:7px;height:7px;border-radius:50%;background:currentColor;
          display:inline-block;margin-right:6px;animation:f26-pulse 1.5s ease-in-out infinite}
        @keyframes f26-pulse {50% {opacity:.3;transform:scale(.8)}}
        @media (prefers-reduced-motion:reduce) {.f26-live::before {animation:none}}
        .f26-score {display:grid;grid-template-columns:minmax(0,1fr) auto minmax(0,1fr);
          align-items:center;gap:12px;text-align:center;overflow-wrap:anywhere;
          background:var(--bg-elevated);padding:18px 8px;border-radius:12px}
        .f26-score b {font-size:clamp(20px,4vw,34px);font-variant-numeric:tabular-nums}
        .f26-card ol {list-style:none;padding:0;margin:0}
        .f26-card li {display:grid;grid-template-columns:3em 1fr auto;gap:8px;align-items:baseline;
          border-top:1px solid var(--border);padding:12px 0;overflow-wrap:anywhere}
      </style>
      <section data-live-feed>
        <h2 class="card-title">Live Scorecard</h2>
        <p class="text-sm muted" role="status">Loading live matches…</p>
        <div data-cards style="display:grid;gap:16px"></div>
      </section>`;
    const panel = container.querySelector('[data-live-feed]');
    const cards = panel.querySelector('[data-cards]');
    const status = panel.querySelector('[role="status"]');
    let timer, request, lastSnapshot, stopped = false;
    const mounted = () => !stopped && panel.isConnected && S.getState().auth?.token === token;
    const visible = () => mounted() && !document.hidden &&
      !panel.closest('[hidden], [aria-hidden="true"]') && panel.getClientRects().length > 0;

    async function poll() {
      if (!visible()) return sync();
      if (request) return;
      const controller = new AbortController();
      request = controller;
      try {
        const response = await fetch('/api/m1/matches/live', {
          headers: S.getAuthHeaders(), cache: 'no-store', signal: controller.signal
        });
        if (!response.headers.get('content-type')?.includes('application/json')) {
          throw new Error('Live scorecard service unavailable.');
        }
        const data = await response.json();
        if (!response.ok) throw new Error(data.error || 'Unable to refresh scores.');
        if (controller.signal.aborted || !visible()) return;
        const snapshot = JSON.stringify(data.matches);
        if (lastSnapshot !== snapshot) {
          cards.innerHTML = data.matches.map(scorecard).join('');
          lastSnapshot = snapshot;
        }
        status.textContent = data.matches.length
          ? 'Updated ' + clock.format(new Date()) + ' IST · Refreshes every 5 seconds'
          : 'No live matches right now. Checking every 5 seconds.';
      } catch (err) {
        if (!controller.signal.aborted && visible()) {
          status.textContent = err.message + (cards.childElementCount ? ' Showing last known scores.' : '') + ' Retrying…';
        }
      } finally {
        request = null;
      }
    }

    function pause() {
      clearInterval(timer);
      timer = undefined;
      request?.abort();
    }

    function sync() {
      if (!mounted()) return cleanup();
      if (!visible()) return pause();
      if (timer !== undefined) return;
      timer = setInterval(poll, 5000);
      poll();
    }

    function cleanup() {
      stopped = true;
      pause();
      observer.disconnect();
      document.removeEventListener('visibilitychange', sync);
      global.removeEventListener('pagehide', pause);
      global.removeEventListener('pageshow', sync);
      if (dispose === cleanup) dispose = undefined;
    }

    // Support dashboards that replace a tab's content or hide its parent.
    const observer = new MutationObserver(sync);
    for (let node = panel; node; node = node.parentElement) {
      observer.observe(node, {
        childList: true, attributes: true, attributeFilter: ['class', 'style', 'hidden', 'aria-hidden']
      });
    }
    dispose = cleanup;
    document.addEventListener('visibilitychange', sync);
    global.addEventListener('pagehide', pause);
    global.addEventListener('pageshow', sync);
    sync();
    return cleanup;
  }

  TurfRegistry.registerTab({ id: 'm1-f26-live', label: 'Live Scorecard', render });
})(window);

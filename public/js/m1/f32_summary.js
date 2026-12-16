(function (global) {
  const { TurfRegistry, TurfStore: S } = global;
  if (!TurfRegistry?.registerTab) {
    console.error('Player Overview requires TurfRegistry.registerTab.');
    return;
  }

  const STYLE_ID = 'm1-f32-overview-styles';

  function ensureStyles() {
    if (document.getElementById(STYLE_ID)) return;
    const style = document.createElement('style');
    style.id = STYLE_ID;
    style.textContent = `
      .m1-f32-overview {
        width: 100%;
        max-width: 100%;
        min-width: 0;
        box-sizing: border-box;
        overflow-x: hidden;
      }
      .m1-f32-overview *,
      .m1-f32-overview *::before,
      .m1-f32-overview *::after {
        box-sizing: border-box;
        max-width: 100%;
      }
      .m1-f32-header {
        display: flex;
        align-items: flex-start;
        justify-content: space-between;
        gap: 12px;
        flex-wrap: wrap;
        margin-bottom: 14px;
      }
      .m1-f32-title {
        margin: 0;
        font-size: clamp(1.1rem, 3.2vw, 1.35rem);
        line-height: 1.25;
        overflow-wrap: anywhere;
      }
      .m1-f32-sub {
        margin: 4px 0 0;
        font-size: 0.875rem;
        line-height: 1.4;
        overflow-wrap: anywhere;
      }
      .m1-f32-grid {
        display: grid;
        grid-template-columns: repeat(auto-fit, minmax(min(100%, 220px), 1fr));
        gap: 12px;
        width: 100%;
        min-width: 0;
      }
      .m1-f32-kpi {
        min-width: 0;
        padding: 14px;
        display: flex;
        flex-direction: column;
        gap: 6px;
        overflow-wrap: anywhere;
      }
      .m1-f32-kpi-label {
        font-size: 0.78rem;
        text-transform: uppercase;
        letter-spacing: 0.04em;
        color: var(--text-muted);
      }
      .m1-f32-kpi-value {
        font-size: clamp(1.2rem, 4vw, 1.55rem);
        font-weight: 700;
        line-height: 1.2;
        overflow-wrap: anywhere;
      }
      .m1-f32-kpi-meta {
        font-size: 0.84rem;
        line-height: 1.4;
        color: var(--text-muted);
        overflow-wrap: anywhere;
      }
      .m1-f32-actions {
        display: flex;
        align-items: center;
        gap: 8px;
        flex-wrap: wrap;
      }
      @media (max-width: 480px) {
        .m1-f32-overview.card {
          padding: 14px;
        }
        .m1-f32-header {
          flex-direction: column;
          align-items: stretch;
        }
        .m1-f32-actions {
          justify-content: space-between;
        }
        .m1-f32-kpi {
          padding: 12px;
        }
      }
    `;
    document.head.appendChild(style);
  }

  function render(container) {
    ensureStyles();
    const state = S.getState();
    const token = state.auth?.token;

    if (!token) {
      container.innerHTML = `
        <section class="card m1-f32-overview">
          <h2 class="m1-f32-title">Player Overview</h2>
          <p class="m1-f32-sub muted">Sign in to view your wallet balance, next match, and pending split payments.</p>
        </section>`;
      return;
    }

    const esc = S.escapeHTML;
    const fallbackName = state.auth?.user?.name || 'Player';

    container.innerHTML = `
      <section class="card m1-f32-overview">
        <div class="m1-f32-header">
          <div style="min-width:0;">
            <h2 class="m1-f32-title" data-welcome>Welcome back, ${esc(fallbackName)}</h2>
            <p class="m1-f32-sub muted" data-subtitle>Loading your dashboard summary…</p>
          </div>
          <div class="m1-f32-actions">
            <span class="badge badge-offpeak" data-sync-badge>Loading…</span>
            <button type="button" class="btn btn-ghost btn-sm" data-refresh>Refresh</button>
          </div>
        </div>

        <p role="status" class="text-sm muted" data-status>Loading summary…</p>
        <div class="m1-f32-actions" data-error-wrap hidden style="margin-bottom:12px;">
          <button type="button" class="btn btn-ghost btn-sm" data-retry>Retry</button>
        </div>

        <div class="m1-f32-grid" data-kpis hidden></div>
        <p class="text-sm muted" data-empty hidden style="margin-top:12px;"></p>
      </section>`;

    const welcomeEl = container.querySelector('[data-welcome]');
    const subtitleEl = container.querySelector('[data-subtitle]');
    const syncBadge = container.querySelector('[data-sync-badge]');
    const refreshBtn = container.querySelector('[data-refresh]');
    const statusEl = container.querySelector('[data-status]');
    const errorWrap = container.querySelector('[data-error-wrap]');
    const retryBtn = container.querySelector('[data-retry]');
    const kpisEl = container.querySelector('[data-kpis]');
    const emptyEl = container.querySelector('[data-empty]');
    const current = () => kpisEl.isConnected && S.getState().auth?.token === token;
    let loading = false;

    function renderSummary(data) {
      const playerName = data.player?.name || fallbackName;
      const roleLabel = data.player?.role === 'captain' ? 'Captain' : 'Player';
      const teamLabel = data.player?.teamName ? ` • ${data.player.teamName}` : '';

      welcomeEl.textContent = `Welcome back, ${playerName}`;
      subtitleEl.textContent = `${roleLabel}${teamLabel}`;
      syncBadge.textContent = 'Live';

      const wallet = data.wallet || {};
      const hasWallet = wallet.available && Number.isFinite(wallet.balance);
      const walletValue = hasWallet ? S.formatINR(wallet.balance) : 'Not set';
      const walletMeta = hasWallet
        ? `${wallet.transactionCount || 0} wallet transaction${wallet.transactionCount === 1 ? '' : 's'}`
        : 'No wallet balance or transactions yet';

      const match = data.nextMatch;
      let matchValue = 'None scheduled';
      let matchMeta = 'No upcoming match or booking found';
      if (match) {
        const turf = S.getTurf(match.turfId);
        const turfName = match.turfName || turf?.name || match.turfId || 'Turf TBD';
        matchValue = match.source === 'tournament' && match.opponent
          ? `vs ${match.opponent}`
          : (match.teamName || 'Upcoming Match');
        const dateTime = `${match.date || ''} • ${match.time || S.formatHour(match.hour)}`;
        const tag = match.source === 'tournament' && match.tournamentName
          ? `${match.tournamentName} • `
          : '';
        matchMeta = `${tag}${dateTime} • ${turfName}`;
      }

      const splits = data.pendingSplits || { count: 0, amount: 0 };
      const splitCount = Number(splits.count || 0);
      const splitAmount = Number(splits.amount || 0);
      const splitValue = splitCount > 0 ? S.formatINR(splitAmount) : S.formatINR(0);
      const splitMeta = splitCount > 0
        ? `${splitCount} pending split booking${splitCount === 1 ? '' : 's'}`
        : 'All split payments settled';

      kpisEl.innerHTML = `
        <article class="kpi-card m1-f32-kpi" data-kpi="wallet">
          <div class="m1-f32-kpi-label">Wallet Balance</div>
          <div class="m1-f32-kpi-value" style="color:var(--emerald);">${esc(walletValue)}</div>
          <div class="m1-f32-kpi-meta">${esc(walletMeta)}</div>
        </article>
        <article class="kpi-card m1-f32-kpi" data-kpi="next-match">
          <div class="m1-f32-kpi-label">Next Match</div>
          <div class="m1-f32-kpi-value">${esc(matchValue)}</div>
          <div class="m1-f32-kpi-meta">${esc(matchMeta)}</div>
        </article>
        <article class="kpi-card m1-f32-kpi" data-kpi="pending-splits">
          <div class="m1-f32-kpi-label">Pending Split Payments</div>
          <div class="m1-f32-kpi-value" style="color:${splitCount > 0 ? 'var(--amber)' : 'var(--text)'};">${esc(splitValue)}</div>
          <div class="m1-f32-kpi-meta">${esc(splitMeta)}</div>
        </article>`;
      kpisEl.hidden = false;

      const isCompletelyEmpty = !hasWallet && !match && splitCount === 0;
      if (isCompletelyEmpty) {
        emptyEl.textContent = 'No wallet activity, upcoming matches, or pending split payments recorded yet.';
        emptyEl.hidden = false;
        statusEl.textContent = 'Dashboard synced (no active items).';
      } else {
        emptyEl.hidden = true;
        statusEl.textContent = 'Dashboard synced.';
      }
    }

    async function load() {
      if (loading || !current()) return;
      loading = true;
      refreshBtn.disabled = true;
      errorWrap.hidden = true;
      syncBadge.textContent = 'Loading…';
      statusEl.textContent = 'Loading player overview…';

      try {
        const response = await fetch('/api/m1/dashboard', {
          headers: S.getAuthHeaders(),
          cache: 'no-store'
        });
        if (!response.headers.get('content-type')?.includes('application/json')) {
          throw new Error('Player dashboard service unavailable.');
        }
        const data = await response.json();
        if (!current()) return;
        if (!response.ok) throw new Error(data.error || 'Could not load player overview.');
        renderSummary(data);
      } catch (err) {
        if (!current()) return;
        kpisEl.hidden = true;
        emptyEl.hidden = true;
        syncBadge.textContent = 'Unavailable';
        statusEl.textContent = err.message || 'Unable to load player overview.';
        errorWrap.hidden = false;
      } finally {
        loading = false;
        if (current()) refreshBtn.disabled = false;
      }
    }

    refreshBtn.onclick = load;
    retryBtn.onclick = load;
    load();
  }

  TurfRegistry.registerTab({ id: 'm1-f32-overview', label: 'Player Overview', render });
})(window);

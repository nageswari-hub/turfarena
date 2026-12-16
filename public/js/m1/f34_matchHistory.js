(function (global) {
  const { TurfRegistry, TurfStore: S } = global;
  if (!TurfRegistry?.registerTab) {
    console.error('Match History requires TurfRegistry.registerTab.');
    return;
  }

  const RESULT_BADGES = {
    WIN: 'badge-offpeak',
    DRAW: 'badge-split',
    LOSS: 'badge-rain'
  };

  function render(container, helpers = {}) {
    const token = S.getState().auth?.token;
    if (!token) {
      container.innerHTML = '<section class="card"><h2 class="card-title">Match History</h2><p class="text-sm muted">Sign in to view your completed match history.</p></section>';
      return;
    }

    container.innerHTML = `
      <section class="card" style="display:grid;gap:14px;">
        <div class="card-header">
          <div>
            <h2 class="card-title">Match History</h2>
            <p class="card-sub">Completed matches with scores, results, and personal stats.</p>
          </div>
          <span class="badge badge-offpeak" data-total-badge>Loading…</span>
        </div>

        <form data-filter-form style="display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,160px),1fr));gap:10px;align-items:end;">
          <label class="field">
            <span class="text-sm">Opponent or Turf</span>
            <input class="input" type="search" name="search" placeholder="Search opponent or turf…" maxlength="100" />
          </label>
          <label class="field">
            <span class="text-sm">From Date</span>
            <input class="input" type="date" name="from" />
          </label>
          <label class="field">
            <span class="text-sm">To Date</span>
            <input class="input" type="date" name="to" />
          </label>
          <label class="field">
            <span class="text-sm">Result</span>
            <select class="select" name="result">
              <option value="ALL">All Results</option>
              <option value="WIN">WIN</option>
              <option value="DRAW">DRAW</option>
              <option value="LOSS">LOSS</option>
            </select>
          </label>
          <div class="field-row" style="gap:8px;flex-wrap:wrap;">
            <button type="submit" class="btn btn-primary btn-sm">Apply</button>
            <button type="button" class="btn btn-ghost btn-sm" data-reset>Reset Filters</button>
          </div>
        </form>

        <p role="status" class="text-sm muted" data-status>Loading match history…</p>
        <div class="field-row" data-error-wrap hidden>
          <button type="button" class="btn btn-ghost btn-sm" data-retry>Retry</button>
        </div>

        <div data-list style="display:grid;gap:12px;"></div>
        <div data-detail-fallback hidden></div>

        <div class="card-header" data-pagination hidden>
          <button type="button" class="btn btn-ghost btn-sm" data-prev>Previous</button>
          <span class="text-sm muted" data-page-info></span>
          <button type="button" class="btn btn-ghost btn-sm" data-next>Next</button>
        </div>
      </section>`;

    const form = container.querySelector('[data-filter-form]');
    const resetBtn = container.querySelector('[data-reset]');
    const totalBadge = container.querySelector('[data-total-badge]');
    const statusEl = container.querySelector('[data-status]');
    const errorWrap = container.querySelector('[data-error-wrap]');
    const retryBtn = container.querySelector('[data-retry]');
    const listEl = container.querySelector('[data-list]');
    const detailFallback = container.querySelector('[data-detail-fallback]');
    const paginationEl = container.querySelector('[data-pagination]');
    const prevBtn = container.querySelector('[data-prev]');
    const nextBtn = container.querySelector('[data-next]');
    const pageInfo = container.querySelector('[data-page-info]');
    const current = () => listEl.isConnected && S.getState().auth?.token === token;

    let currentPage = 1;
    let totalPages = 1;
    let currentMatches = [];
    let loading = false;

    function buildQuery(page) {
      const params = new URLSearchParams();
      params.set('page', String(page));
      params.set('limit', '10');
      const search = form.elements.search.value.trim();
      const from = form.elements.from.value;
      const to = form.elements.to.value;
      const result = form.elements.result.value;
      if (search) params.set('search', search);
      if (from) params.set('from', from);
      if (to) params.set('to', to);
      if (result && result !== 'ALL') params.set('result', result);
      return params.toString();
    }

    function openMatchDetails(match) {
      const esc = S.escapeHTML;
      const stats = match.personalStats || { goals: 0, yellowCards: 0, redCards: 0 };
      const eventsHtml = (match.events || []).length
        ? match.events.map(ev => `
            <div class="card-header" style="padding:6px 0;border-bottom:1px solid var(--border);">
              <span><strong>${esc(ev.minute ?? 0)}'</strong> · ${esc(ev.type)} (${esc(ev.team || 'Match')})</span>
              <span class="text-sm muted">${esc(ev.detail || '')}</span>
            </div>`).join('')
        : '<p class="text-sm muted">No match events recorded.</p>';

      const content = `
        <div class="modal-header">
          <div>
            <h3 style="margin:0;">${esc(match.teamA)} vs ${esc(match.teamB)}</h3>
            <div class="text-sm muted">${esc(match.tournamentName)} · ${esc(match.roundLabel || match.sport)}</div>
          </div>
          ${typeof helpers.openModal === 'function' ? '<button class="btn btn-ghost btn-sm" id="closeModalBtn">Close</button>' : ''}
        </div>
        <div style="display:grid;gap:10px;margin-top:10px;">
          <div class="kpi-card">
            <div><strong>Score:</strong> ${esc(match.teamA)} ${match.scoreA} – ${match.scoreB} ${esc(match.teamB)}</div>
            <div class="text-sm muted">${esc(match.date)} ${match.time ? '• ' + esc(match.time) : ''} • ${esc(match.turfName)}</div>
            <div style="margin-top:6px;">
              <span class="badge ${RESULT_BADGES[match.result] || 'badge-split'}">${esc(match.result)}</span>
            </div>
          </div>
          <div class="kpi-card">
            <div style="font-weight:600;margin-bottom:4px;">Your Match Stats</div>
            <div class="text-sm">Goals: <strong>${stats.goals || 0}</strong> · Yellow Cards: <strong>${stats.yellowCards || 0}</strong> · Red Cards: <strong>${stats.redCards || 0}</strong></div>
          </div>
          <div>
            <div style="font-weight:600;margin-bottom:4px;">Match Events</div>
            ${eventsHtml}
          </div>
        </div>`;

      if (typeof helpers.openModal === 'function') {
        helpers.openModal(content);
      } else {
        detailFallback.innerHTML = `<div class="kpi-card">${content}</div>`;
        detailFallback.hidden = false;
      }
    }

    function drawMatches(data) {
      const esc = S.escapeHTML;
      currentMatches = data.matches || [];
      currentPage = Number(data.currentPage || 1);
      totalPages = Number(data.totalPages || 1);
      const totalRecords = Number(data.totalRecords || 0);

      totalBadge.textContent = `${totalRecords} match${totalRecords === 1 ? '' : 'es'}`;

      if (!currentMatches.length) {
        listEl.innerHTML = '<p class="text-sm muted">No completed matches match your filters.</p>';
        paginationEl.hidden = true;
        statusEl.textContent = 'No completed matches found.';
        return;
      }

      statusEl.textContent = `Showing ${currentMatches.length} of ${totalRecords} completed match${totalRecords === 1 ? '' : 'es'}.`;
      listEl.innerHTML = currentMatches.map((m, idx) => {
        const stats = m.personalStats || { goals: 0, yellowCards: 0, redCards: 0 };
        const badgeClass = RESULT_BADGES[m.result] || 'badge-split';
        const cardsCount = (stats.yellowCards || 0) + (stats.redCards || 0);
        return `
          <article class="kpi-card" style="display:grid;gap:8px;">
            <div class="card-header" style="align-items:flex-start;gap:10px;flex-wrap:wrap;">
              <div>
                <h3 class="card-title" style="margin:0;">${esc(m.myTeam)} ${m.myScore} – ${m.opponentScore} ${esc(m.opponent)}</h3>
                <div class="text-sm muted">${esc(m.date)}${m.time ? ' • ' + esc(m.time) : ''} • ${esc(m.turfName)} • ${esc(m.tournamentName)}</div>
              </div>
              <span class="badge ${badgeClass}">${esc(m.result)}</span>
            </div>
            <div class="card-header" style="gap:8px;flex-wrap:wrap;">
              <div class="text-sm muted">
                Personal stats: <strong>${stats.goals || 0}</strong> goal${stats.goals === 1 ? '' : 's'} ·
                <strong>${stats.yellowCards || 0}</strong> yellow · <strong>${stats.redCards || 0}</strong> red${cardsCount ? '' : ''}
              </div>
              <button type="button" class="btn btn-ghost btn-sm" data-details-idx="${idx}">View Details</button>
            </div>
          </article>`;
      }).join('');

      paginationEl.hidden = totalPages <= 1;
      pageInfo.textContent = `Page ${currentPage} of ${totalPages}`;
      prevBtn.disabled = currentPage <= 1;
      nextBtn.disabled = currentPage >= totalPages;
    }

    async function load(page = 1) {
      if (loading || !current()) return;
      loading = true;
      errorWrap.hidden = true;
      detailFallback.hidden = true;
      totalBadge.textContent = 'Loading…';
      statusEl.textContent = 'Loading match history…';

      try {
        const response = await fetch(`/api/m1/matches/history?${buildQuery(page)}`, {
          headers: S.getAuthHeaders(),
          cache: 'no-store'
        });
        if (!response.headers.get('content-type')?.includes('application/json')) {
          throw new Error('Match history service unavailable.');
        }
        const data = await response.json();
        if (!current()) return;
        if (!response.ok) throw new Error(data.error || 'Could not load match history.');
        drawMatches(data);
      } catch (err) {
        if (!current()) return;
        listEl.replaceChildren();
        paginationEl.hidden = true;
        totalBadge.textContent = 'Unavailable';
        statusEl.textContent = err.message || 'Failed to load match history.';
        errorWrap.hidden = false;
      } finally {
        loading = false;
      }
    }

    form.addEventListener('submit', event => {
      event.preventDefault();
      load(1);
    });

    resetBtn.addEventListener('click', () => {
      form.reset();
      load(1);
    });

    prevBtn.addEventListener('click', () => {
      if (currentPage > 1) load(currentPage - 1);
    });

    nextBtn.addEventListener('click', () => {
      if (currentPage < totalPages) load(currentPage + 1);
    });

    listEl.addEventListener('click', event => {
      const btn = event.target.closest('[data-details-idx]');
      if (!btn) return;
      const match = currentMatches[Number(btn.dataset.detailsIdx)];
      if (match) openMatchDetails(match);
    });

    retryBtn.addEventListener('click', () => load(currentPage));
    load(1);
  }

  TurfRegistry.registerTab({ id: 'm1-f34-match-history', label: 'Match History', render });
})(window);

(function (global) {
  const { TurfRegistry, TurfStore: S } = global;
  if (!TurfRegistry?.registerTab) {
    console.error('Matchday RSVP requires TurfRegistry.registerTab.');
    return;
  }

  const RESPONSES = [
    { key: 'IN', label: 'IN', badgeClass: 'badge-offpeak', desc: 'Available to play' },
    { key: 'MAYBE', label: 'MAYBE', badgeClass: 'badge-split', desc: 'Might make it' },
    { key: 'OUT', label: 'OUT', badgeClass: 'badge-rain', desc: 'Cannot play' }
  ];

  function render(container) {
    const token = S.getState().auth?.token;
    if (!token) {
      container.innerHTML = '<section class="card"><p class="text-sm muted">Sign in to view and respond to matchday availability.</p></section>';
      return;
    }

    container.innerHTML = `
      <section class="card">
        <div class="card-header">
          <div>
            <h2 class="card-title">Matchday RSVP</h2>
            <p class="card-sub">Respond IN, MAYBE, or OUT for upcoming team bookings.</p>
          </div>
          <div class="field-row">
            <span class="badge badge-offpeak" data-count>Loading…</span>
            <button type="button" class="btn btn-ghost btn-sm" data-refresh>Refresh</button>
          </div>
        </div>
        <p role="status" class="text-sm muted" data-status>Loading upcoming team bookings…</p>
        <div class="field-row" data-error-wrap hidden style="margin-bottom:12px;">
          <button type="button" class="btn btn-ghost btn-sm" data-retry>Retry</button>
        </div>
        <div data-feed style="display:grid;gap:12px;"></div>
      </section>`;

    const feed = container.querySelector('[data-feed]');
    const count = container.querySelector('[data-count]');
    const status = container.querySelector('[data-status]');
    const refreshBtn = container.querySelector('[data-refresh]');
    const errorWrap = container.querySelector('[data-error-wrap]');
    const retryBtn = container.querySelector('[data-retry]');
    const current = () => feed.isConnected && S.getState().auth?.token === token;
    let loading = false;

    async function load() {
      if (loading || !current()) return;
      loading = true;
      refreshBtn.disabled = true;
      errorWrap.hidden = true;
      count.textContent = 'Loading…';
      status.textContent = 'Loading upcoming team bookings…';

      try {
        const response = await fetch('/api/m1/bookings/team/upcoming', {
          headers: S.getAuthHeaders(),
          cache: 'no-store'
        });
        if (!response.headers.get('content-type')?.includes('application/json')) {
          throw new Error('Matchday RSVP service unavailable.');
        }
        const data = await response.json();
        if (!current()) return;
        if (!response.ok) throw new Error(data.error || 'Could not load upcoming team bookings.');
        renderBookings(data.bookings || []);
      } catch (err) {
        if (!current()) return;
        feed.replaceChildren();
        count.textContent = 'Error';
        status.textContent = err.message || 'Failed to load upcoming team bookings.';
        errorWrap.hidden = false;
      } finally {
        loading = false;
        if (current()) refreshBtn.disabled = false;
      }
    }

    function applyCardState(card, myResponse, counts) {
      const safeCounts = {
        IN: Number(counts?.IN || 0),
        MAYBE: Number(counts?.MAYBE || 0),
        OUT: Number(counts?.OUT || 0)
      };
      const total = safeCounts.IN + safeCounts.MAYBE + safeCounts.OUT;

      card.style.borderLeft = `4px solid ${myResponse ? 'var(--emerald)' : 'transparent'}`;
      card.querySelectorAll('[data-rsvp-btn]').forEach(btn => {
        const active = btn.dataset.response === myResponse;
        btn.classList.toggle('btn-primary', active);
        btn.classList.toggle('btn-ghost', !active);
        btn.setAttribute('aria-pressed', active ? 'true' : 'false');
      });

      const inPill = card.querySelector('[data-pill="IN"]');
      const maybePill = card.querySelector('[data-pill="MAYBE"]');
      const outPill = card.querySelector('[data-pill="OUT"]');
      const respondedEl = card.querySelector('[data-responded]');

      if (inPill) inPill.textContent = `${safeCounts.IN} IN`;
      if (maybePill) maybePill.textContent = `${safeCounts.MAYBE} MAYBE`;
      if (outPill) outPill.textContent = `${safeCounts.OUT} OUT`;
      if (respondedEl) respondedEl.textContent = `(${total} responded)`;
    }

    function renderBookings(bookings) {
      if (!bookings.length) {
        feed.replaceChildren();
        count.textContent = '0 bookings';
        status.textContent = 'No upcoming team bookings found.';
        return;
      }

      count.textContent = `${bookings.length} booking${bookings.length === 1 ? '' : 's'}`;
      status.textContent = `${bookings.length} upcoming team booking${bookings.length === 1 ? '' : 's'}.`;

      const esc = S.escapeHTML;
      const fmtHour = S.formatHour;

      feed.innerHTML = bookings.map(b => {
        const turf = S.getTurf(b.turfId);
        const turfLabel = b.turfName || turf?.name || b.turfId;
        const counts = b.rsvpCounts || { IN: 0, MAYBE: 0, OUT: 0 };
        const myResponse = b.myRsvp || null;
        const total = (counts.IN || 0) + (counts.MAYBE || 0) + (counts.OUT || 0);
        const statusBadgeClass = b.status === 'confirmed' ? 'badge-offpeak' : 'badge-split';

        return `
          <article class="card" data-booking="${esc(b.id)}" style="border-left:4px solid ${myResponse ? 'var(--emerald)' : 'transparent'}">
            <div class="card-header">
              <div>
                <h3 class="card-title">${esc(b.teamName)} @ ${esc(turfLabel)}</h3>
                <p class="card-sub">${esc(b.date)} • ${fmtHour(b.hour)} • ${esc(b.isPeak ? 'Peak' : 'Off-Peak')} • ${S.formatINR(b.amount)}</p>
              </div>
              <span class="badge ${statusBadgeClass}">${esc(String(b.status || '').replace('_', ' '))}</span>
            </div>

            <div class="kpi-card" style="margin-top:8px; display:flex; flex-wrap:wrap; gap:8px; align-items:center;">
              <span style="font-weight:600; min-width:72px;">Your RSVP:</span>
              ${RESPONSES.map(r => {
                const active = r.key === myResponse;
                return `
                  <button type="button"
                    class="btn btn-sm ${active ? 'btn-primary' : 'btn-ghost'}"
                    data-rsvp-btn
                    data-response="${r.key}"
                    aria-pressed="${active ? 'true' : 'false'}"
                    style="border-radius:999px; display:inline-flex; align-items:center; gap:6px;"
                    title="${esc(r.desc)}">
                    <span class="badge ${r.badgeClass}">${r.label}</span>
                  </button>`;
              }).join('')}
              <span class="text-sm muted" data-card-status style="margin-left:auto;"></span>
            </div>

            <div class="kpi-card" style="margin-top:8px; display:flex; flex-wrap:wrap; gap:8px; align-items:center;">
              <span style="font-weight:600;">Headcount:</span>
              <span class="badge badge-offpeak" data-pill="IN">${counts.IN || 0} IN</span>
              <span class="badge badge-split" data-pill="MAYBE">${counts.MAYBE || 0} MAYBE</span>
              <span class="badge badge-rain" data-pill="OUT">${counts.OUT || 0} OUT</span>
              <span class="text-sm muted" data-responded>(${total} responded)</span>
            </div>

            <div class="text-sm muted" style="margin-top:6px;">
              Captain: ${esc(b.captainName || '—')} • ${b.teammates?.length || 0} share${(b.teammates?.length || 0) === 1 ? '' : 's'}
            </div>
          </article>`;
      }).join('');

      feed.querySelectorAll('[data-booking]').forEach(card => {
        const bookingId = card.dataset.booking;
        card.querySelectorAll('[data-rsvp-btn]').forEach(btn => {
          btn.addEventListener('click', () => handleResponse(card, bookingId, btn.dataset.response));
        });
      });
    }

    async function handleResponse(card, bookingId, response) {
      if (!current() || !card.isConnected) return;
      const buttons = card.querySelectorAll('[data-rsvp-btn]');
      const cardStatus = card.querySelector('[data-card-status]');

      buttons.forEach(b => { b.disabled = true; });
      if (cardStatus) cardStatus.textContent = 'Saving…';

      try {
        const res = await fetch(`/api/m1/bookings/${encodeURIComponent(bookingId)}/rsvp`, {
          method: 'POST',
          headers: S.getAuthHeaders(),
          cache: 'no-store',
          body: JSON.stringify({ response })
        });
        if (!res.headers.get('content-type')?.includes('application/json')) {
          throw new Error('RSVP service unavailable.');
        }
        const data = await res.json();
        if (!current() || !card.isConnected) return;
        if (!res.ok) throw new Error(data.error || 'Failed to save RSVP.');

        applyCardState(card, data.response, data.counts);
        if (cardStatus) cardStatus.textContent = `Saved (${data.response}).`;
      } catch (err) {
        if (!current() || !card.isConnected) return;
        if (cardStatus) cardStatus.textContent = err.message || 'Could not save RSVP.';
      } finally {
        if (current() && card.isConnected) {
          buttons.forEach(b => { b.disabled = false; });
        }
      }
    }

    refreshBtn.onclick = load;
    retryBtn.onclick = load;
    load();
  }

  TurfRegistry.registerTab({ id: 'm1-f31-rsvp', label: 'Matchday RSVP', render });
})(window);

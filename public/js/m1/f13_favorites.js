(function (global) {
  const { TurfRegistry, TurfStore: S } = global;
  if (!TurfRegistry?.registerTab) {
    console.error('Favorites & Quick Rebook requires TurfRegistry.registerTab.');
    return;
  }

  async function request(path, body) {
    const response = await fetch(path, {
      method: body ? 'POST' : 'GET',
      headers: S.getAuthHeaders(),
      body: JSON.stringify(body)
    });
    if (!response.headers.get('content-type')?.includes('application/json')) {
      throw new Error('Favorites service unavailable.');
    }
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || 'Request failed. Please try again.');
    return data;
  }

  function tomorrow() {
    const day = new Date();
    day.setDate(day.getDate() + 1);
    const pad = value => String(value).padStart(2, '0');
    return `${day.getFullYear()}-${pad(day.getMonth() + 1)}-${pad(day.getDate())}`;
  }

  async function render(container, helpers = {}) {
    const token = S.getState().auth?.token;
    container.innerHTML = '<section class="card" role="status">Loading favorites…</section>';
    const panel = container.firstElementChild;
    if (!token) {
      panel.textContent = 'Sign in to save turfs and rebook.';
      return;
    }
    const current = () => panel.isConnected && S.getState().auth?.token === token;
    const esc = S.escapeHTML;
    try {
      const [turfs, { turfIds }, { booking }] = await Promise.all([
        request('/api/turfs'), request('/api/m1/favorites'), request('/api/m1/last-booking')
      ]);
      if (!current()) return;
      const favorites = new Set(turfIds);
      const previous = booking && turfs.find(t => t.id === booking.turfId);
      const date = tomorrow();
      panel.removeAttribute('role');
      panel.innerHTML = `
        <h2 class="card-title">Favorites &amp; Quick Rebook</h2>
        <div class="card-header" style="margin-top:16px">
          ${previous ? `<div>
            <strong>${esc(previous.name)}</strong>
            <p class="card-sub">Tomorrow · ${date} · ${booking.hours.map(h => S.formatHour(h)).join(', ')}</p>
          </div>
          <button class="btn btn-primary" data-rebook>One-Click Rebook</button>`
          : '<p class="muted">No confirmed booking to rebook yet.</p>'}
        </div>
        <p class="text-sm" role="status"></p>
        <div data-venues></div>`;
      const status = panel.querySelector('[role="status"]');
      const list = panel.querySelector('[data-venues]');

      function draw() {
        list.innerHTML = [true, false].map(saved => {
          const cards = turfs.filter(t => favorites.has(t.id) === saved).map(t => `
            <article class="kpi-card">
              <div class="card-header">
                <strong>${esc(t.name)}</strong>
                <button class="btn btn-ghost" data-star="${esc(t.id)}" aria-pressed="${saved}"
                  aria-label="${saved ? 'Remove' : 'Save'} ${esc(t.name)}" style="font-size:22px;color:var(--amber)">${saved ? '★' : '☆'}</button>
              </div>
              <div class="kpi-meta">${esc(t.size)} · From ${S.formatINR(t.offPeakRate)}/hr</div>
            </article>`).join('');
          if (!saved && !cards) return '';
          return `<h3>${saved ? 'Favorite turfs' : 'Other turfs'}</h3>
            ${cards ? `<div class="kpi-grid">${cards}</div>` :
              `<p class="muted">${turfs.length ? 'Select a star to save a turf.' : 'No turfs available.'}</p>`}`;
        }).join('');
      }
      draw();
      list.onclick = async event => {
        const button = event.target.closest('[data-star]');
        if (!button || !current()) return;
        const id = button.dataset.star;
        button.disabled = true;
        try {
          const result = await request('/api/m1/favorites/' + encodeURIComponent(id), { favorite: !favorites.has(id) });
          if (!current()) return;
          if (result.favorite) favorites.add(id);
          else favorites.delete(id);
          draw();
          status.textContent = result.favorite ? 'Turf saved to favorites.' : 'Turf removed from favorites.';
        } catch (err) {
          button.disabled = false;
          status.textContent = err.message;
        }
      };

      if (!previous) return;
      const rebook = panel.querySelector('[data-rebook]');
      rebook.onclick = async () => {
        if (!current()) return;
        if (date !== tomorrow()) return render(container, helpers);
        rebook.disabled = true;
        status.textContent = 'Checking tomorrow’s availability…';
        try {
          const { turfId, hours } = booking;
          if (!hours.length || hours.length > 4 || hours.some((h, i) => h !== hours[0] + i)) {
            throw new Error('Choose up to four consecutive hours in the slot grid.');
          }
          const slots = await request('/api/slots?' + new URLSearchParams({ turfId, date }));
          if (!current()) return;
          const unavailable = hours.filter(h => !slots.some(s => s.hour === h && s.bookable === true));
          if (unavailable.length) {
            throw new Error('Unavailable tomorrow: ' + unavailable.map(h => S.formatHour(h)).join(', '));
          }
          const quote = await request('/api/slots/quote?' + new URLSearchParams({ turfId, hours: hours.join(',') }));
          if (!current()) return;
          if (typeof helpers.openBookingModal !== 'function') {
            throw new Error('These hours are available, but checkout is not connected.');
          }
          S.setSelectedTurf(turfId);
          S.setSelectedDate(date);
          helpers.openBookingModal(previous, hours, quote, helpers);
        } catch (err) {
          status.textContent = err.message;
        } finally {
          rebook.disabled = false;
        }
      };
    } catch (err) {
      if (current()) panel.textContent = err.message;
    }
  }

  TurfRegistry.registerTab({ id: 'm1-f13-favorites', label: 'Favorites & Quick Rebook', render });
})(window);

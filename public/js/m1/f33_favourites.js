(function (global) {
  const { TurfRegistry, TurfStore: S } = global;
  if (!TurfRegistry?.registerTab) {
    console.error('Favourite Turfs requires TurfRegistry.registerTab.');
    return;
  }

  async function apiRequest(url, options = {}) {
    const response = await fetch(url, {
      ...options,
      headers: S.getAuthHeaders(),
      cache: 'no-store'
    });
    if (!response.headers.get('content-type')?.includes('application/json')) {
      throw new Error('Favourite Turfs service unavailable.');
    }
    const data = await response.json();
    if (!response.ok) {
      throw new Error(data.error || 'Request failed.');
    }
    return data;
  }

  function render(container, helpers = {}) {
    const token = S.getState().auth?.token;
    if (!token) {
      container.innerHTML = '<section class="card"><h2 class="card-title">Favourite Turfs</h2><p class="text-sm muted">Sign in to save favourite turfs and quick book.</p></section>';
      return;
    }

    container.innerHTML = `
      <section class="card" style="display:grid;gap:16px;">
        <div class="card-header">
          <div>
            <h2 class="card-title">Favourite Turfs</h2>
            <p class="card-sub">Save preferred turfs and launch the booking flow in one click.</p>
          </div>
          <span class="badge badge-offpeak" data-fav-count>Loading…</span>
        </div>

        <p role="status" class="text-sm muted" data-status>Loading your favourite turfs…</p>
        <div class="field-row" data-error-wrap hidden>
          <button type="button" class="btn btn-ghost btn-sm" data-retry>Retry</button>
        </div>

        <div data-fav-list style="display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,250px),1fr));gap:12px;"></div>

        <div style="border-top:1px solid var(--border);padding-top:14px;">
          <h3 class="card-title" style="margin-bottom:8px;">Discover &amp; Add Turfs</h3>
          <form data-search-form class="field-row" style="margin-bottom:12px;gap:8px;flex-wrap:wrap;">
            <input class="input" type="search" name="search" data-search-input
              placeholder="Search turfs by name…" maxlength="100" style="flex:1;min-width:200px;" />
            <button type="submit" class="btn btn-primary btn-sm">Search</button>
            <button type="button" class="btn btn-ghost btn-sm" data-clear-search>Clear</button>
          </form>
          <div data-catalog-list style="display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,250px),1fr));gap:12px;"></div>
        </div>
      </section>`;

    const countEl = container.querySelector('[data-fav-count]');
    const statusEl = container.querySelector('[data-status]');
    const errorWrap = container.querySelector('[data-error-wrap]');
    const retryBtn = container.querySelector('[data-retry]');
    const favList = container.querySelector('[data-fav-list]');
    const catalogList = container.querySelector('[data-catalog-list]');
    const searchForm = container.querySelector('[data-search-form]');
    const searchInput = container.querySelector('[data-search-input]');
    const clearSearchBtn = container.querySelector('[data-clear-search]');
    const current = () => favList.isConnected && S.getState().auth?.token === token;

    let favourites = [];
    let catalog = [];

    function drawFavourites() {
      const esc = S.escapeHTML;
      const fallbackLocation = S.getState().venue?.address || S.getState().venue?.complexName || '';
      countEl.textContent = `${favourites.length} saved`;

      if (!favourites.length) {
        favList.innerHTML = '<p class="text-sm muted">No favourite turfs saved yet. Search turfs below to add one.</p>';
        return;
      }

      favList.innerHTML = favourites.map(turf => {
        const location = turf.location || fallbackLocation || turf.size || 'TurfArena Venue';
        const ratingText = turf.averageRating != null
          ? `★ ${turf.averageRating} (${turf.reviewCount || 0})`
          : 'No ratings yet';
        return `
          <article class="kpi-card" data-fav-card="${esc(turf.id)}" style="display:flex;flex-direction:column;gap:8px;">
            <div class="card-header" style="align-items:flex-start;gap:8px;">
              <div>
                <h4 class="card-title" style="margin:0;">${esc(turf.name)}</h4>
                <div class="text-sm muted">${esc(location)}</div>
              </div>
              <span class="badge badge-offpeak">${esc(ratingText)}</span>
            </div>
            <div class="text-sm">
              <strong>${S.formatINR(turf.offPeakRate)}/hr</strong> off-peak · <strong>${S.formatINR(turf.peakRate)}/hr</strong> peak
            </div>
            <div class="text-sm muted">${esc(turf.size)} · ${esc(turf.surface)}</div>
            <div class="field-row" style="margin-top:auto;gap:8px;flex-wrap:wrap;">
              <button type="button" class="btn btn-primary btn-sm" data-quick-book="${esc(turf.id)}">Quick Book</button>
              <button type="button" class="btn btn-ghost btn-sm" data-remove-fav="${esc(turf.id)}">Remove Favourite</button>
            </div>
          </article>`;
      }).join('');
    }

    function drawCatalog() {
      const esc = S.escapeHTML;
      const savedSet = new Set(favourites.map(f => f.id));
      const fallbackLocation = S.getState().venue?.address || S.getState().venue?.complexName || '';

      if (!catalog.length) {
        catalogList.innerHTML = '<p class="text-sm muted">No matching turfs found.</p>';
        return;
      }

      catalogList.innerHTML = catalog.map(turf => {
        const isSaved = savedSet.has(turf.id);
        const location = turf.location || fallbackLocation || turf.size || 'TurfArena Venue';
        return `
          <article class="kpi-card" style="display:flex;flex-direction:column;gap:8px;">
            <div class="card-header" style="align-items:flex-start;gap:8px;">
              <div>
                <h4 class="card-title" style="margin:0;">${esc(turf.name)}</h4>
                <div class="text-sm muted">${esc(location)}</div>
              </div>
              <span class="badge ${isSaved ? 'badge-offpeak' : 'badge-split'}">${isSaved ? 'Saved' : esc(turf.size)}</span>
            </div>
            <div class="text-sm">
              From <strong>${S.formatINR(turf.offPeakRate)}/hr</strong> · Peak <strong>${S.formatINR(turf.peakRate)}/hr</strong>
            </div>
            <div class="field-row" style="margin-top:auto;gap:8px;flex-wrap:wrap;">
              <button type="button" class="btn ${isSaved ? 'btn-ghost' : 'btn-primary'} btn-sm"
                data-add-fav="${esc(turf.id)}" ${isSaved ? 'disabled' : ''}>
                ${isSaved ? 'In Favourites' : 'Add to Favourites'}
              </button>
              <button type="button" class="btn btn-ghost btn-sm" data-quick-book="${esc(turf.id)}">Quick Book</button>
            </div>
          </article>`;
      }).join('');
    }

    async function loadAll(searchTerm = '') {
      if (!current()) return;
      errorWrap.hidden = true;
      statusEl.textContent = 'Loading favourite turfs…';
      countEl.textContent = 'Loading…';

      try {
        const query = searchTerm ? `?search=${encodeURIComponent(searchTerm)}` : '';
        const [favData, turfData] = await Promise.all([
          apiRequest('/api/m1/favourites'),
          apiRequest('/api/turfs' + query)
        ]);
        if (!current()) return;
        favourites = favData.favourites || [];
        catalog = Array.isArray(turfData) ? turfData : [];
        drawFavourites();
        drawCatalog();
        statusEl.textContent = favourites.length
          ? `Showing ${favourites.length} favourite turf${favourites.length === 1 ? '' : 's'}.`
          : 'No favourite turfs saved yet.';
      } catch (err) {
        if (!current()) return;
        countEl.textContent = 'Error';
        statusEl.textContent = err.message || 'Could not load favourite turfs.';
        errorWrap.hidden = false;
      }
    }

    async function searchTurfs(searchTerm) {
      if (!current()) return;
      statusEl.textContent = searchTerm ? `Searching turfs for "${searchTerm}"…` : 'Loading turfs…';
      try {
        const query = searchTerm ? `?search=${encodeURIComponent(searchTerm)}` : '';
        const turfData = await apiRequest('/api/turfs' + query);
        if (!current()) return;
        catalog = Array.isArray(turfData) ? turfData : [];
        drawCatalog();
        statusEl.textContent = `Found ${catalog.length} turf${catalog.length === 1 ? '' : 's'}.`;
      } catch (err) {
        if (!current()) return;
        statusEl.textContent = err.message || 'Turf search failed.';
      }
    }

    async function addFavourite(turfId, button) {
      if (!current()) return;
      button.disabled = true;
      statusEl.textContent = 'Adding to favourites…';
      try {
        const data = await apiRequest('/api/m1/favourites/' + encodeURIComponent(turfId), {
          method: 'POST',
          body: JSON.stringify({})
        });
        if (!current()) return;
        if (data.favourite && !favourites.some(f => f.id === data.favourite.id)) {
          favourites = [data.favourite, ...favourites];
        }
        drawFavourites();
        drawCatalog();
        statusEl.textContent = 'Added turf to favourites.';
        if (typeof helpers.toast === 'function') helpers.toast('Added to Favourite Turfs.');
      } catch (err) {
        if (!current()) return;
        button.disabled = false;
        statusEl.textContent = err.message || 'Could not add favourite.';
      }
    }

    async function removeFavourite(turfId, button) {
      if (!current()) return;
      button.disabled = true;
      statusEl.textContent = 'Removing from favourites…';
      try {
        await apiRequest('/api/m1/favourites/' + encodeURIComponent(turfId), {
          method: 'DELETE'
        });
        if (!current()) return;
        favourites = favourites.filter(f => f.id !== turfId);
        drawFavourites();
        drawCatalog();
        statusEl.textContent = 'Removed turf from favourites.';
        if (typeof helpers.toast === 'function') helpers.toast('Removed from Favourite Turfs.');
      } catch (err) {
        if (!current()) return;
        button.disabled = false;
        statusEl.textContent = err.message || 'Could not remove favourite.';
      }
    }

    function openQuickBook(turfId) {
      // Delegate to the existing Hourly Turf Slot Grid workflow so slot availability,
      // SlotHold TTL, server-side pricing quotes, and payment validation remain intact.
      if (typeof S.setSelectedTurf === 'function') {
        S.setSelectedTurf(turfId);
      }
      if (typeof helpers.switchTab === 'function') {
        helpers.switchTab('slots');
        if (typeof helpers.toast === 'function') {
          helpers.toast('Select available slots to complete your booking.');
        }
      } else {
        statusEl.textContent = 'Turf selected. Open Hourly Turf Slot Grid to complete booking.';
      }
    }

    container.addEventListener('click', event => {
      const addBtn = event.target.closest('[data-add-fav]');
      if (addBtn) {
        addFavourite(addBtn.dataset.addFav, addBtn);
        return;
      }
      const removeBtn = event.target.closest('[data-remove-fav]');
      if (removeBtn) {
        removeFavourite(removeBtn.dataset.removeFav, removeBtn);
        return;
      }
      const bookBtn = event.target.closest('[data-quick-book]');
      if (bookBtn) {
        openQuickBook(bookBtn.dataset.quickBook);
      }
    });

    searchForm.addEventListener('submit', event => {
      event.preventDefault();
      searchTurfs(searchInput.value.trim());
    });

    clearSearchBtn.addEventListener('click', () => {
      searchInput.value = '';
      searchTurfs('');
    });

    retryBtn.addEventListener('click', () => loadAll(searchInput.value.trim()));
    loadAll();
  }

  TurfRegistry.registerTab({ id: 'm1-f33-favourites', label: 'Favourite Turfs', render });
})(window);

(function (global) {
  const S = global.TurfStore;
  const selectedHours = new Set();
  const filters = { search: '', sport: 'All', maxRate: '', sort: '' };
  let filterTimer;
  let request;
  let lastSearch;

  function getTabs(state) {
    const myPending = state.bookings.filter(
      (b) => b.captainName === state.playerProfile.name && b.status === 'split_pending'
    ).length;
    const liveCount = state.tournament.matches.filter((m) => m.status === 'live').length;
    return [
      { id: 'slots', label: 'Hourly Turf Slot Grid', badge: '' },
      ...(['captain', 'player'].includes(state.auth?.user?.role) ? [{ id: 'teams', label: 'My Team & Roster', badge: '' }] : []),
      { id: 'bookings', label: 'My Bookings & Split-Pay', badge: myPending ? `${myPending} split` : '' },
      { id: 'tournaments', label: 'Brackets & Live Scores', badge: liveCount ? 'LIVE' : '', badgeType: liveCount ? 'live' : '' }
    ];
  }

  function render(tab, container, helpers) {
    if (tab === 'teams' && S.getState().auth?.user) {
      renderTeams(container, helpers);
    } else if (tab === 'bookings') {
      renderBookings(container, helpers);
    } else if (tab === 'tournaments') {
      renderTournaments(container, helpers);
    } else {
      renderDiscovery(container, helpers);
    }
  }

  async function teamRequest(path = '', method = 'GET', body) {
    const response = await fetch('/api/teams' + path, {
      method, headers: S.getAuthHeaders(), body: JSON.stringify(body)
    });
    if (response.status === 204) return;
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || 'Unable to update team.');
    return data;
  }

  async function renderTeams(container, helpers) {
    const captain = S.getState().auth.user.role === 'captain';
    container.innerHTML = '<div class="card" role="status">Loading teams…</div>';
    const panel = container.firstElementChild;
    let teams;
    try {
      teams = await teamRequest(captain ? '' : '/mine');
    } catch (err) {
      if (panel.isConnected) {
        panel.textContent = err.message;
        const retry = document.createElement('button');
        retry.className = 'btn btn-ghost btn-sm';
        retry.textContent = 'Retry';
        retry.onclick = helpers.rerender;
        panel.append(retry);
      }
      return;
    }
    if (!panel.isConnected) return;
    const esc = S.escapeHTML;
    panel.innerHTML = `
      <div class="card-header">
        <div><h2 class="card-title">My Team &amp; Roster</h2>
        <p class="card-sub">${captain ? 'Share a code or add players by ID.' : 'Ask your captain for an invitation code.'}</p></div>
        <button class="btn btn-primary" id="newTeam">${captain ? 'Create team' : 'Join Team by Code'}</button>
      </div>
      ${teams.length ? '' : captain ? '<p>Create a team to start adding players.</p>' : '<p>You haven’t joined a team yet.</p>'}
      <div style="display:grid;gap:16px">
        ${teams.map(team => `
          <section class="card" data-team="${team._id}">
            <div class="card-header">
              <div><h3 class="card-title">${esc(team.name)}</h3>
              <p class="card-sub">${esc(team.sport)} · Squad size ${team.members.length}</p></div>
              ${captain ? `<div class="field-row">
                <button class="btn btn-ghost btn-sm" data-edit>Edit team</button>
                <button class="btn btn-danger btn-sm" data-delete>Delete team</button>
              </div>` : ''}
            </div>
            ${captain ? `<div class="kpi-card" style="margin-bottom:16px">
              <div class="kpi-label">Invitation code</div>
              <div class="field-row">
                <code class="kpi-value" style="letter-spacing:3px">${esc(team.inviteCode)}</code>
                <button class="btn btn-ghost btn-sm" data-copy>Copy Code</button>
              </div>
            </div>` : ''}
            ${team.members.map(member => `
              <div class="card-header">
                <div>${esc(member.name)} <span class="muted text-sm">${esc(member.playingPosition || '')}</span></div>
                ${captain ? `<button class="btn btn-ghost btn-sm" data-remove="${member._id}">Remove</button>` : ''}
              </div>`).join('') || '<p class="muted">No players yet.</p>'}
            ${captain ? `<form class="field-row">
              <label class="field">Player ID<input class="input" name="playerId" required maxlength="24" placeholder="24-character ID"></label>
              <button class="btn btn-primary" type="submit">Add player</button>
            </form>` : ''}
          </section>`).join('')}
      </div>`;

    async function change(button, path, method, body, message) {
      button.disabled = true;
      try {
        await teamRequest(path, method, body);
        if (!panel.isConnected) return;
        if (button.isConnected && !panel.contains(button)) helpers.closeModal();
        helpers.toast(message);
        helpers.rerender();
      } catch (err) {
        button.disabled = false;
        helpers.toast(err.message, 'danger');
      }
    }

    function edit(team) {
      helpers.openModal(`
        <div class="modal-header"><h3>${team ? 'Edit' : 'Create'} team</h3>
          <button class="btn btn-ghost btn-sm" id="closeModalBtn">Cancel</button></div>
        <form id="teamForm" style="display:grid;gap:14px">
          <label class="field">Team name<input class="input" name="name" required maxlength="80" value="${esc(team?.name || '')}"></label>
          <label class="field">Sport<input class="input" name="sport" required maxlength="50" value="${esc(team?.sport || '')}"></label>
          <button class="btn btn-primary" type="submit">Save team</button>
        </form>`);
      const form = document.getElementById('teamForm');
      form.onsubmit = event => {
        event.preventDefault();
        change(form.querySelector('button'), team ? '/' + team._id : '', team ? 'PUT' : 'POST',
          Object.fromEntries(new FormData(form)), team ? 'Team updated.' : 'Team created.');
      };
    }
    if (!captain) {
      panel.querySelector('#newTeam').onclick = () => {
        helpers.openModal(`
          <div class="modal-header">
            <h3>Join Team by Code</h3>
            <button class="btn btn-ghost btn-sm" id="closeModalBtn">Cancel</button>
          </div>
          <form id="joinTeamForm" style="display:grid;gap:14px">
            <label class="field">Invitation code
              <input class="input" name="inviteCode" required maxlength="6" pattern="[A-Za-z0-9]{6}"
                autocomplete="off" placeholder="6 letters or digits" style="text-transform:uppercase;letter-spacing:2px">
            </label>
            <button class="btn btn-primary" type="submit">Join team</button>
          </form>`);
        const form = document.getElementById('joinTeamForm');
        form.elements.inviteCode.focus();
        form.onsubmit = event => {
          event.preventDefault();
          change(form.querySelector('button'), '/join', 'POST',
            { inviteCode: form.elements.inviteCode.value.trim() }, 'You joined the team.');
        };
      };
      return;
    }
    panel.querySelector('#newTeam').onclick = () => edit();
    panel.querySelectorAll('[data-team]').forEach((card, index) => {
      const team = teams[index];
      const path = '/' + team._id;
      card.querySelector('[data-copy]').onclick = async () => {
        try {
          await navigator.clipboard.writeText(team.inviteCode);
          helpers.toast('Invitation code copied.');
        } catch {
          helpers.toast('Could not copy. Select the invitation code and copy it manually.', 'danger');
        }
      };
      card.querySelector('[data-edit]').onclick = () => edit(team);
      card.querySelector('[data-delete]').onclick = event => {
        if (window.confirm('Delete ' + team.name + ' and its roster? This cannot be undone.')) {
          change(event.currentTarget, path, 'DELETE', undefined, 'Team deleted.');
        }
      };
      card.querySelector('form').onsubmit = event => {
        event.preventDefault();
        const form = event.currentTarget;
        change(form.querySelector('button'), path + '/members', 'POST',
          { playerId: form.elements.playerId.value.trim() }, 'Player added.');
      };
      card.querySelectorAll('[data-remove]').forEach(button => {
        button.onclick = () => change(button, path + '/members/' + button.dataset.remove,
          'DELETE', undefined, 'Player removed.');
      });
    });
  }

  function renderDiscovery(container, helpers) {
    container.innerHTML = `
      <div class="card" style="margin-bottom:16px">
        <div class="field-row">
          <div class="field" style="flex:1">
            <label for="venueSearch">Search venues</label>
            <input class="input" id="venueSearch" type="search" maxlength="100" placeholder="Venue name">
          </div>
          <div class="field">
            <label for="venueRate">Max off-peak ₹/hr</label>
            <input class="input" id="venueRate" type="number" min="0" step="0.01" placeholder="Any price">
          </div>
          <div class="field">
            <label for="venueSort">Off-peak price</label>
            <select class="select" id="venueSort">
              <option value="">Default order</option>
              <option value="asc">Low to high</option>
              <option value="desc">High to low</option>
            </select>
          </div>
          <button class="btn btn-ghost" id="clearFilters">Clear filters</button>
        </div>
        <div class="field-row" style="margin-top:12px">
          ${['All', '7v7', '5v5', 'Box Cricket'].map(sport =>
            `<button class="btn btn-sm" style="border-radius:999px" data-sport="${sport}">${sport}</button>`
          ).join('')}
          <span class="text-sm muted" role="status" id="venueStatus"></span>
        </div>
      </div>
      <div id="venueResults"></div>`;
    const search = container.querySelector('#venueSearch');
    const rate = container.querySelector('#venueRate');
    const sort = container.querySelector('#venueSort');
    const results = container.querySelector('#venueResults');
    const status = container.querySelector('#venueStatus');
    const pills = container.querySelectorAll('[data-sport]');
    search.value = filters.search;
    rate.value = filters.maxRate;
    sort.value = filters.sort;

    function show(venues) {
      if (filters.sort) {
        const direction = filters.sort === 'asc' ? 1 : -1;
        venues.sort((a, b) => direction * (a.offPeakRate - b.offPeakRate));
      }
      status.textContent = venues.length ? `${venues.length} venue${venues.length === 1 ? '' : 's'}` : 'No matching venues. Try clearing filters.';
      if (!venues.length) {
        results.replaceChildren();
        return;
      }
      if (!venues.some(t => t.id === S.getState().selectedTurfId)) {
        selectedHours.clear();
        const focused = document.activeElement;
        const caret = search.selectionStart;
        S.setSelectedTurf(venues[0].id);
        if (focused === search || focused === rate) {
          const input = container.querySelector('#' + focused.id);
          input.focus();
          if (focused === search) input.setSelectionRange(caret, caret);
        }
        return;
      }
      renderSlotGrid(results, helpers, venues);
    }

    function update(delay = 0) {
      clearTimeout(filterTimer);
      request?.abort();
      for (const pill of pills) {
        const active = pill.dataset.sport === filters.sport;
        pill.classList.toggle('btn-primary', active);
        pill.classList.toggle('btn-ghost', !active);
        pill.setAttribute('aria-pressed', active);
      }
      filters.search = search.value;
      filters.maxRate = rate.value;
      filters.sort = sort.value;
      if (!rate.validity.valid) {
        status.textContent = 'Enter a non-negative hourly price with up to two decimal places.';
        results.replaceChildren();
        return;
      }
      const query = new URLSearchParams();
      if (filters.search.trim()) query.set('search', filters.search.trim());
      if (filters.sport !== 'All') query.set('sport', filters.sport);
      if (filters.maxRate) query.set('maxRate', filters.maxRate);
      const turfs = S.getState().turfs;
      if (!query.toString() || !S.isApiConnected()) {
        lastSearch = null;
        const sport = new RegExp('\\b' + filters.sport + '\\b', 'i');
        show(turfs.filter(t => !t.archived &&
          t.name.toLowerCase().includes(filters.search.trim().toLowerCase()) &&
          (filters.sport === 'All' || sport.test(t.size)) &&
          (!filters.maxRate || t.offPeakRate <= Number(filters.maxRate))));
        return;
      }
      // Slot clicks rerender the dashboard without changing the venue list.
      const key = query.toString();
      if (lastSearch?.turfs === turfs && lastSearch.key === key) {
        show(turfs.filter(t => lastSearch.ids.has(t.id)));
        return;
      }
      status.textContent = 'Searching…';
      results.replaceChildren();
      filterTimer = setTimeout(async () => {
        const controller = new AbortController();
        request = controller;
        try {
          const response = await fetch('/api/turfs?' + query, { signal: controller.signal });
          const data = await response.json();
          if (!response.ok) throw new Error(data.error || 'Venue search failed.');
          if (!results.isConnected || controller.signal.aborted) return;
          const ids = new Set(data.map(t => t.id));
          lastSearch = { turfs, key, ids };
          show(turfs.filter(t => ids.has(t.id)));
        } catch (err) {
          if (controller.signal.aborted || !results.isConnected) return;
          results.replaceChildren();
          status.textContent = err.message;
        }
      }, delay);
    }

    search.oninput = rate.oninput = () => update(250);
    sort.onchange = () => update();
    pills.forEach(pill => pill.onclick = () => {
      filters.sport = pill.dataset.sport;
      update();
    });
    container.querySelector('#clearFilters').onclick = () => {
      search.value = rate.value = sort.value = '';
      filters.sport = 'All';
      update();
    };
    update();
  }

  async function loadSlots(grid, helpers, venues, turfId, date) {
    try {
      const query = new URLSearchParams({ turfId, date });
      const response = await fetch('/api/slots?' + query);
      const slots = await response.json();
      if (!response.ok) throw new Error(slots.error || 'Could not load availability.');
      if (!grid.isConnected) return;
      const rows = slots.map(slot => ({
        ...slot,
        status: slot.split ? 'split_pending' : slot.rain ? 'rain_affected' : slot.status.toLowerCase(),
        label: slot.split ? 'Split Pending' : slot.rain ? 'Rain Affected' : slot.status
      }));
      renderSlotGrid(grid.closest('#venueResults'), helpers, venues, rows);
    } catch (err) {
      if (!grid.isConnected) return;
      grid.textContent = err.message;
      const retry = document.createElement('button');
      retry.className = 'btn btn-ghost btn-sm';
      retry.textContent = 'Retry';
      retry.onclick = () => {
        grid.textContent = 'Loading availability…';
        loadSlots(grid, helpers, venues, turfId, date);
      };
      grid.append(retry);
    }
  }

  function renderSlotGrid(container, helpers, venues, rows) {
    const state = S.getState();
    const turf = S.getTurf(state.selectedTurfId);
    if (!rows && !S.isApiConnected()) {
      rows = Array.from({ length: 18 }, (_, i) => ({
        hour: i + 6, ...S.getSlotState(turf.id, state.selectedDate, i + 6)
      }));
    }

    const kpis = `
      <div class="kpi-grid">
        <div class="kpi-card">
          <div class="kpi-label">Selected Turf</div>
          <div class="kpi-value" style="font-size:18px;">${S.escapeHTML(turf.name)}</div>
          <div class="kpi-meta">${S.escapeHTML(turf.surface)} • ${S.escapeHTML(turf.size)}</div>
        </div>
        <div class="kpi-card">
          <div class="kpi-label">Off-Peak Rate</div>
          <div class="kpi-value" style="color:var(--emerald);">${S.formatINR(turf.offPeakRate)}<span class="text-sm muted">/hr</span></div>
          <div class="kpi-meta">06:00–${String(turf.peakStart).padStart(2, '0')}:00 &amp; late night</div>
        </div>
        <div class="kpi-card">
          <div class="kpi-label">Peak Window (${String(turf.peakStart).padStart(2, '0')}:00–${String(turf.peakEnd + 1).padStart(2, '0')}:00)</div>
          <div class="kpi-value" style="color:var(--amber);">${S.formatINR(turf.peakRate)}<span class="text-sm muted">/hr</span></div>
          <div class="kpi-meta">High-demand floodlit hours</div>
        </div>
        <div class="kpi-card">
          <div class="kpi-label">Rain-Refund Protection</div>
          <div class="kpi-value" style="font-size:19px; color:var(--sky);">${state.rules.rainPolicy === 'wallet_100' ? '100% Wallet Credit' : '100% Source Refund'}</div>
          <div class="kpi-meta">Auto-triggered on rain disruption</div>
        </div>
      </div>
    `;

    const slotCards = rows ? rows
      .map((info) => {
        const { hour } = info;
        if (!info.bookable) selectedHours.delete(hour);
        const isSelected = selectedHours.has(hour) && info.bookable;
        const classes = ['slot-tile'];
        if (info.isPeak) classes.push('peak');
        if (!info.bookable) classes.push('disabled');
        if (info.status === 'rain_affected') classes.push('rain');
        if (info.status === 'tournament') classes.push('tournament');
        if (isSelected) classes.push('selected');

        let badgeClass = 'badge-offpeak';
        if (info.status === 'available' && info.isPeak) badgeClass = 'badge-peak';
        else if (info.status === 'booked') badgeClass = 'badge-booked';
        else if (info.status === 'split_pending' || info.status === 'in checkout') badgeClass = 'badge-split';
        else if (info.status === 'tournament') badgeClass = 'badge-tournament';
        else if (info.status === 'rain_affected' || info.status === 'maintenance') badgeClass = 'badge-rain';

        const subText = info.match
          ? `${info.match.teamA} vs ${info.match.teamB}`
          : info.booking
          ? `${info.booking.teamName}`
          : info.note || (info.isPeak ? 'Peak floodlights' : 'Standard turf');

        return `
          <button class="${classes.join(' ')}" data-hour="${hour}" ${info.bookable ? '' : 'disabled'}>
            <div style="display:flex; justify-content:space-between; align-items:center; gap:6px;">
              <span class="slot-time">${S.formatHour(hour)}</span>
              <span class="badge ${badgeClass}">${S.escapeHTML(info.label)}</span>
            </div>
            <div class="slot-price">${S.formatINR(info.price)}</div>
            <span class="badge ${info.isPeak ? 'badge-peak' : 'badge-offpeak'}">${info.isPeak ? 'Peak' : 'Off-Peak'}</span>
            <div class="slot-meta">${S.escapeHTML(subText)}</div>
          </button>
        `;
      })
      .join('') : 'Loading availability…';

    const selected = (rows || []).filter(row => row.bookable && selectedHours.has(row.hour));
    const selectedArray = selected.map(row => row.hour);

    const dock = selectedArray.length
      ? `
        <div class="booking-dock">
          <div>
            <strong>${selectedArray.length} hour${selectedArray.length > 1 ? 's' : ''} selected</strong>
            <div class="text-sm muted">
              ${selectedArray.map((h) => S.formatHour(h)).join(', ')}
            </div>
            <div id="slotQuote" role="status">Getting quote…</div>
          </div>
          <div style="display:flex; gap:8px; flex-wrap:wrap;">
            <button class="btn btn-ghost btn-sm" id="clearSlotsBtn">Clear</button>
            <button class="btn btn-primary" id="openBookModalBtn" disabled>Proceed to Booking</button>
          </div>
        </div>
      `
      : '';

    container.innerHTML = `
      ${kpis}
      <div class="card">
        <div class="card-header">
          <div>
            <h2 class="card-title">Hourly Turf Slot Grid</h2>
            <p class="card-sub">Select one or more open slots to book instantly or generate a team split-payment link.</p>
          </div>
          <div class="field-row">
            <div class="field">
              <label for="playerDateInput">Booking Date</label>
              <input class="input" type="date" id="playerDateInput" value="${S.escapeHTML(state.selectedDate)}" />
            </div>
            <div class="field">
              <label for="playerTurfSelect">Venue / Pitch</label>
              <select class="select" id="playerTurfSelect">
                ${venues
                  .map(
                    (t) =>
                      `<option value="${S.escapeHTML(t.id)}" ${t.id === turf.id ? 'selected' : ''}>${S.escapeHTML(t.name)} · ${S.formatINR(t.offPeakRate)}/hr</option>`
                  )
                  .join('')}
              </select>
            </div>
            <button type="button" class="btn btn-ghost btn-sm" id="venueInfoBtn">Venue Info</button>
          </div>
        </div>

        <div class="legend" style="margin-bottom:14px;">
          <span class="badge badge-offpeak">Off-Peak Open</span>
          <span class="badge badge-peak">Peak Pricing</span>
          <span class="badge badge-split">Split Pending</span>
          <span class="badge badge-split">In Checkout</span>
          <span class="badge badge-booked">Booked</span>
          <span class="badge badge-tournament">Tournament Reserved</span>
          <span class="badge badge-rain">Rain / Maintenance</span>
        </div>

        <div class="slot-grid">${slotCards}</div>
      </div>
      ${dock}
    `;

    container.querySelector('#venueInfoBtn').addEventListener('click', () => openVenueInfo(turf, helpers));
    if (!rows) {
      loadSlots(container.querySelector('.slot-grid'), helpers, venues, turf.id, state.selectedDate);
    } else if (rows.some(row => row.expiresAt)) {
      const grid = container.querySelector('.slot-grid');
      setTimeout(() => {
        if (grid.isConnected) helpers.rerender();
      }, 15000);
    }

    container.querySelector('#playerDateInput').addEventListener('change', (e) => {
      if (!e.target.value) {
        e.target.value = state.selectedDate;
        return;
      }
      selectedHours.clear();
      S.setSelectedDate(e.target.value);
    });

    container.querySelector('#playerTurfSelect').addEventListener('change', (e) => {
      selectedHours.clear();
      S.setSelectedTurf(e.target.value);
    });

    container.querySelectorAll('.slot-tile[data-hour]:not(:disabled)').forEach((btn) => {
      btn.addEventListener('click', () => {
        const hour = Number(btn.dataset.hour);
        if (selectedHours.has(hour)) selectedHours.delete(hour);
        else {
          if (selectedHours.size >= 4) return helpers.toast('Select at most 4 hours per day.', 'danger');
          if (selectedHours.size && !selectedHours.has(hour - 1) && !selectedHours.has(hour + 1)) {
            return helpers.toast('Select an adjacent hour or clear the selection.', 'danger');
          }
          selectedHours.add(hour);
        }
        renderSlotGrid(container, helpers, venues, rows);
      });
    });

    const clearBtn = container.querySelector('#clearSlotsBtn');
    if (clearBtn) {
      clearBtn.addEventListener('click', () => {
        selectedHours.clear();
        renderSlotGrid(container, helpers, venues, rows);
      });
    }

    const bookBtn = container.querySelector('#openBookModalBtn');
    if (bookBtn) {
      loadQuote(container, turf, selectedArray, bookBtn, helpers);
    }
  }

  async function openVenueInfo(turf, helpers) {
    helpers.openModal(`
      <div class="modal-header">
        <h3 style="margin:0">Venue Info</h3>
        <button class="btn btn-ghost btn-sm" id="closeModalBtn">Close</button>
      </div>
      <div id="venueDetails" role="status">Loading venue details…</div>
    `);
    const details = document.getElementById('venueDetails');
    document.getElementById('closeModalBtn').focus();
    try {
      let venue = turf;
      if (S.isApiConnected()) {
        const response = await fetch('/api/turfs/' + encodeURIComponent(turf.id));
        if (!response.ok) {
          throw new Error(response.status === 404 ? 'Venue not found.' : 'Could not load venue details.');
        }
        venue = await response.json();
      }
      if (!details.isConnected) return;
      const chip = (label, available) => {
        const value = available == null ? 'Not listed' : available ? 'Yes' : 'No';
        return `<span class="badge ${available ? 'badge-offpeak' : 'badge-booked'}">${label}: ${value}</span>`;
      };
      details.innerHTML = `
        <h2 class="card-title">${S.escapeHTML(venue.name)}</h2>
        <p class="card-sub">${S.escapeHTML(venue.sport || venue.size)}</p>
        <p>Dimensions · ${S.escapeHTML(venue.dimensions || 'Not listed')}</p>
        <p>Surface · ${S.escapeHTML(venue.surface)}</p>
        <p>Off-peak · <strong>${S.formatINR(venue.offPeakRate)}/hr</strong></p>
        <p>Peak · <strong>${S.formatINR(venue.peakRate)}/hr</strong></p>
        <h4>Amenities</h4>
        <div class="legend">
          ${chip('Parking', venue.parking)}
          ${chip('Floodlights', venue.floodlights)}
          ${(venue.amenities || []).map(item =>
            `<span class="badge badge-offpeak">${S.escapeHTML(item)}</span>`).join('')}
        </div>`;
    } catch (err) {
      if (details.isConnected) {
        details.textContent = err.message;
        const retry = document.createElement('button');
        retry.className = 'btn btn-ghost btn-sm';
        retry.textContent = 'Retry';
        retry.onclick = () => openVenueInfo(turf, helpers);
        details.append(' ', retry);
      }
    }
  }

  function priceBreakdown(quote) {
    const tax = quote.tax == null ? 'Tax not configured'
      : `Tax (${Number(quote.taxPercent)}%) ${S.formatINR(quote.tax)}`;
    return `<div class="field-row text-sm">
      <span>Base ${S.formatINR(quote.baseAmount)}</span>
      <span>Peak surcharge ${S.formatINR(quote.peakSurcharge)}</span>
      <span>${tax}</span>
      <strong style="color:var(--emerald)">Total payable ${S.formatINR(quote.totalPayable)}</strong>
    </div>`;
  }

  async function loadQuote(container, turf, hours, button, helpers) {
    const output = container.querySelector('#slotQuote');
    if (hours.some((hour, i) => hour !== hours[0] + i)) {
      output.textContent = 'Select consecutive hours without gaps.';
      return;
    }
    const date = S.getState().selectedDate;
    const slots = hours.map(hour => ({ turfId: turf.id, date, hour }));
    output.textContent = 'Checking availability…';
    try {
      const response = await fetch('/api/bookings/validate', {
        method: 'POST', headers: S.getAuthHeaders(), body: JSON.stringify({ slots })
      });
      const quote = await response.json();
      if (!output.isConnected) return;
      if (!response.ok) {
        output.textContent = response.status === 401 ? 'Sign in to book slots.' : quote.error;
        return;
      }
      if (!quote.valid || !Number.isFinite(quote.totalPayable)) throw new Error('Quote unavailable');
      output.innerHTML = priceBreakdown(quote);
      button.disabled = false;
      button.onclick = () => openBookingModal(turf, hours, quote, helpers);
    } catch {
      if (!output.isConnected) return;
      output.textContent = 'Unable to load the price quote. ';
      const retry = document.createElement('button');
      retry.className = 'btn btn-ghost btn-sm';
      retry.textContent = 'Retry';
      retry.onclick = () => loadQuote(container, turf, hours, button, helpers);
      output.append(retry);
    }
  }

  function openBookingModal(turf, hours, quote, helpers) {
    const totalAmount = quote.totalPayable;
    const state = S.getState();
    const captain = state.auth?.user?.role === 'captain';
    const slots = hours.map(hour => ({ turfId: turf.id, date: state.selectedDate, hour }));
    const headers = S.getAuthHeaders();
    let holdId, timer, deadline;
    let closed = false;
    let submitting = false;

    async function release() {
      clearInterval(timer);
      if (!holdId) return;
      const id = holdId;
      holdId = null;
      try {
        const result = await fetch('/api/slots/release', {
          method: 'POST', headers, body: JSON.stringify({ holdId: id }), keepalive: true
        });
        if (!result.ok && result.status !== 404) throw new Error();
      } catch {
        helpers.toast('Could not release the hold. It will expire automatically.', 'danger');
      } finally {
        helpers.rerender();
      }
    }

    function cancel() {
      closed = true;
      window.removeEventListener('pagehide', cancel);
      clearInterval(timer);
      if (!submitting) release();
    }

    helpers.openModal(`
      <div class="modal-header">
        <div>
          <h3 style="margin:0;">Confirm Turf Booking</h3>
          <div class="text-sm muted">${S.escapeHTML(turf.name)} • ${S.escapeHTML(state.selectedDate)}</div>
        </div>
        <button class="btn btn-ghost btn-sm" id="closeModalBtn">Close</button>
      </div>
      <div style="display:flex; flex-direction:column; gap:12px;">
        <div class="field">
          ${priceBreakdown(quote)}
          <label for="bkTeamName">Team</label>
          ${captain ? '<select class="select" id="bkTeamName" disabled><option>Loading teams…</option></select>'
            : `<input class="input" id="bkTeamName" value="${S.escapeHTML(state.playerProfile.team)}" />`}
        </div>
        <div class="field">
          <label>Payment Option</label>
          <select class="select" id="bkPaymentMode">
            <option value="full">Pay Full Amount (${S.formatINR(totalAmount)})</option>
            <option value="split">Split-Payment Link for Team</option>
          </select>
        </div>
        <div class="field" id="bkSharesWrap" style="display:none">
          <label>Split Across Teammates (including Captain)</label>
          <select class="select" id="bkShares">
            ${[2, 4, 5, 6, 7, 8, 10]
              .map(
                (n) =>
                  `<option value="${n}" ${n === 4 ? 'selected' : ''}>${n} players (${S.formatINR(Math.round(totalAmount / n))} each)</option>`
              )
              .join('')}
          </select>
        </div>
        <div class="card" style="background:var(--bg-elevated); padding:12px;">
          <div class="text-sm muted">Cancellation &amp; Rain Policy</div>
          <div class="text-sm" style="margin-top:4px;">
            100% refund &ge; ${state.rules.fullRefundHours}h before kickoff • ${state.rules.partialRefundPercent}% refund ${state.rules.partialRefundHours}h–${state.rules.fullRefundHours}h before • Auto 100% credit on rain disruption.
          </div>
        </div>
        <div id="holdClock" class="badge badge-peak" role="timer">Reserving selected slots…</div>
        <div id="bookingError" role="alert" class="text-sm"></div>
        <button class="btn btn-primary btn-full" id="confirmBookingSubmit" disabled>Confirm Full Payment (${S.formatINR(totalAmount)})</button>
      </div>
    `, cancel);
    window.addEventListener('pagehide', cancel);
    const clock = document.getElementById('holdClock');
    const submit = document.getElementById('confirmBookingSubmit');
    const teamField = document.getElementById('bkTeamName');
    if (captain) {
      teamRequest().then(teams => {
        if (closed) return;
        teamField.replaceChildren(...teams.map(team => new Option(team.name + ' · ' + team.sport, team._id)));
        if (!teams.length) teamField.add(new Option(state.playerProfile.team || state.playerProfile.name, ''));
        teamField.disabled = false;
        submit.disabled = !holdId || submitting || Date.now() >= deadline;
      }).catch(err => {
        if (!closed) document.getElementById('bookingError').textContent = 'Cannot load teams. ' + err.message;
      });
    }
    function tick() {
      const seconds = Math.max(0, Math.ceil((deadline - Date.now()) / 1000));
      if (!seconds) {
        clearInterval(timer);
        submit.disabled = true;
        clock.textContent = 'Hold expired. Close and select your slots again.';
        if (!submitting) helpers.rerender();
        return;
      }
      const pad = n => String(n).padStart(2, '0');
      clock.textContent = 'Held for ' + pad(Math.floor(seconds / 60)) + ':' + pad(seconds % 60);
    }

    async function reserve() {
      const started = Date.now();
      try {
        const response = await fetch('/api/slots/hold', {
          method: 'POST', headers, body: JSON.stringify({ slots })
        });
        const data = await response.json();
        if (!response.ok) throw new Error(response.status === 401 ? 'Sign in to reserve slots.' : data.error);
        holdId = data.holdId;
        if (closed) return release();
        deadline = started + Date.parse(data.expiresAt) - Date.parse(data.serverTime);
        submit.disabled = teamField.disabled;
        timer = setInterval(tick, 1000);
        tick();
      } catch (err) {
        if (closed) return;
        clock.textContent = err.message || 'Unable to reserve slots.';
        helpers.rerender();
      }
    }
    reserve();

    const modeSelect = document.getElementById('bkPaymentMode');
    const sharesWrap = document.getElementById('bkSharesWrap');
    modeSelect.addEventListener('change', () => {
      sharesWrap.style.display = modeSelect.value === 'split' ? 'flex' : 'none';
      submit.textContent = modeSelect.value === 'split' ? 'Create Split Link' : `Confirm Full Payment (${S.formatINR(totalAmount)})`;
    });

    submit.addEventListener('click', async () => {
      if (!holdId || submitting || closed || Date.now() >= deadline) return;
      submitting = true;
      submit.disabled = true;
      modeSelect.disabled = true;
      submit.textContent = modeSelect.value === 'full' ? 'Verifying payment…' : 'Creating split booking…';
      const teamId = captain && teamField.value ? teamField.value : undefined;
      const teamName = captain ? undefined : teamField.value.trim() || state.playerProfile.team;
      const paymentMode = modeSelect.value;
      const splitShares = Number(document.getElementById('bkShares').value);
      let created;
      try {
        created = await S.createBookings(slots, { holdId, teamName, teamId, paymentMode, splitShares });
      } catch (err) {
        submitting = false;
        document.getElementById('bookingError')?.replaceChildren(err.message);
        submit.textContent = 'Booking not confirmed';
        clock.textContent = 'Reopen checkout to try again.';
        await release();
        return;
      }
      holdId = null;
      selectedHours.clear();
      helpers.rerender();
      if (closed) return;
      helpers.closeModal();
      if (paymentMode === 'full') {
        helpers.openModal(`
          <div class="modal-header">
            <h3>Booking confirmed</h3>
            <button class="btn btn-ghost btn-sm" id="closeModalBtn">Close</button>
          </div>
          <p>Booking reference · <strong>${S.escapeHTML(created[0].bookingRef)}</strong></p>
          <p>${S.escapeHTML(turf.name)} · ${S.escapeHTML(state.selectedDate)}</p>
          <p>${hours.map(S.formatHour).join(', ')}</p>
          <strong>Paid ${S.formatINR(created.reduce((sum, booking) => sum + booking.amount, 0))}</strong>
        `);
        return;
      }
      helpers.toast(`Split-payment link created for ${created.length} slot(s)!`);
      if (paymentMode === 'split' && created[0]) {
        openSplitPayModal(created[0].id, helpers);
      }
    });
  }

  function renderBookings(container, helpers) {
    const state = S.getState();
    const myBookings = state.bookings.filter((b) => b.captainName === state.playerProfile.name);

    const rows = myBookings
      .map((b) => {
        const turf = S.getTurf(b.turfId);
        let statusBadge = '<span class="badge badge-offpeak">Confirmed</span>';
        if (b.status === 'split_pending') {
          statusBadge = `<span class="badge badge-split">Split ${b.splitPaidShares}/${b.splitTotalShares} Paid</span>`;
        } else if (b.status === 'cancelled') {
          statusBadge = `<span class="badge badge-booked">Cancelled (${S.formatINR(b.refundAmount)} refunded)</span>`;
        } else if (b.status === 'rain_refunded') {
          statusBadge = `<span class="badge badge-rain">Rain Refunded (${S.formatINR(b.refundAmount)})</span>`;
        }

        const pct = Math.round((b.splitPaidShares / b.splitTotalShares) * 100);
        const canAct = b.status === 'confirmed' || b.status === 'split_pending';

        return `
          <tr>
            <td>
              <strong>${S.escapeHTML(b.id)}</strong>
              <div class="text-sm muted">${S.escapeHTML(b.teamName)}</div>
            </td>
            <td>
              <div>${S.escapeHTML(turf.name)}</div>
              <div class="text-sm muted">${S.escapeHTML(b.date)} • ${S.formatHour(b.hour)}</div>
            </td>
            <td>
              <strong>${S.formatINR(b.amount)}</strong>
              <div><span class="badge ${b.isPeak ? 'badge-peak' : 'badge-offpeak'}">${b.isPeak ? 'Peak' : 'Off-Peak'}</span></div>
            </td>
            <td style="min-width:170px;">
              ${statusBadge}
              ${
                b.paymentMode === 'split' && canAct
                  ? `<div class="progress-track" style="margin-top:6px;"><div class="progress-fill" style="width:${pct}%"></div></div>`
                  : ''
              }
              ${b.refundNote ? `<div class="text-sm muted" style="margin-top:4px;">${S.escapeHTML(b.refundNote)}</div>` : ''}
            </td>
            <td>
              <div style="display:flex; gap:6px; flex-wrap:wrap;">
                ${
                  b.paymentMode === 'split' && canAct
                    ? `<button class="btn btn-ghost btn-sm" data-split-id="${b.id}">Split Link</button>`
                    : ''
                }
                ${
                  canAct
                    ? `<button class="btn btn-danger btn-sm" data-cancel-id="${b.id}">Cancel</button>`
                    : '<span class="text-sm muted">Closed</span>'
                }
              </div>
            </td>
          </tr>
        `;
      })
      .join('');

    const walletTxns = state.playerProfile.walletHistory
      .slice(0, 5)
      .map(
        (tx) => `
        <div class="event-item">
          <div>
            <strong>${S.escapeHTML(tx.label)}</strong>
            <div class="text-sm muted">${S.escapeHTML(tx.date)} • ${S.escapeHTML(tx.id)}</div>
          </div>
          <strong style="color:var(--emerald);">+${S.formatINR(tx.amount)}</strong>
        </div>
      `
      )
      .join('');

    container.innerHTML = `
      <div class="grid-2">
        <div class="card">
          <div class="card-header">
            <div>
              <h2 class="card-title">TurfArena Wallet &amp; Rain Credits</h2>
              <p class="card-sub">Instant refunds from rain disruptions and early cancellations land here.</p>
            </div>
            <div style="font-size:26px; font-weight:800; color:var(--emerald);">${S.formatINR(state.playerProfile.walletBalance)}</div>
          </div>
          <div class="event-feed">${walletTxns || '<div class="muted text-sm">No refund transactions yet.</div>'}</div>
        </div>
        <div class="card">
          <div class="card-header">
            <div>
              <h2 class="card-title">Active Cancellation &amp; Rain Rules</h2>
              <p class="card-sub">Configured live by Turf Owner</p>
            </div>
          </div>
          <div style="display:flex; flex-direction:column; gap:10px; font-size:13px;">
            <div class="event-item"><span>&ge; ${state.rules.fullRefundHours} hours before slot</span><strong style="color:var(--emerald);">100% Refund</strong></div>
            <div class="event-item"><span>${state.rules.partialRefundHours}–${state.rules.fullRefundHours} hours before slot</span><strong style="color:var(--amber);">${state.rules.partialRefundPercent}% Refund</strong></div>
            <div class="event-item"><span>&lt; ${state.rules.partialRefundHours} hours before slot</span><strong style="color:var(--rose);">0% Refund</strong></div>
            <div class="event-item"><span>Rain-Affected Slot</span><strong style="color:var(--sky);">${state.rules.rainPolicy === 'wallet_100' ? '100% Wallet Credit' : '100% Source Refund'}</strong></div>
          </div>
        </div>
      </div>

      <div class="card">
        <div class="card-header">
          <div>
            <h2 class="card-title">My Bookings &amp; Team Split-Payment Links</h2>
            <p class="card-sub">Share split links with teammates or simulate teammate payments in real time.</p>
          </div>
        </div>
        <div class="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Booking</th>
                <th>Turf &amp; Slot</th>
                <th>Amount</th>
                <th>Status</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>${rows || '<tr><td colspan="5" class="muted">No bookings found.</td></tr>'}</tbody>
          </table>
        </div>
      </div>
    `;

    container.querySelectorAll('[data-split-id]').forEach((btn) => {
      btn.addEventListener('click', () => openSplitPayModal(btn.dataset.splitId, helpers));
    });

    container.querySelectorAll('[data-cancel-id]').forEach((btn) => {
      btn.addEventListener('click', () => openCancelModal(btn.dataset.cancelId, helpers));
    });
  }

  function openSplitPayModal(bookingId, helpers) {
    const state = S.getState();
    const b = state.bookings.find((item) => item.id === bookingId);
    if (!b) return;
    const turf = S.getTurf(b.turfId);

    const teammateRows = b.teammates
      .map(
        (tm, idx) => `
        <div class="event-item">
          <div>
            <strong>${S.escapeHTML(tm.name)}</strong>
            <div class="text-sm muted">${S.formatINR(tm.amount)} share</div>
          </div>
          ${
            tm.paid
              ? '<span class="badge badge-offpeak">Paid</span>'
              : `<button class="btn btn-primary btn-sm" data-pay-share="${idx}">Simulate Pay</button>`
          }
        </div>
      `
      )
      .join('');

    const rawLink = b.splitToken ? `/pay/${b.splitToken}` : b.splitLink || '';
    const publicUrl = rawLink
      ? rawLink.startsWith('http')
        ? rawLink
        : `${window.location.origin}${rawLink.startsWith('/') ? '' : '/'}${rawLink}`
      : '';
    const shareMessage = publicUrl
      ? `Hey team! Please pay your share for our TurfArena booking (${b.id}) at ${turf.name} on ${b.date} at ${S.formatHour(b.hour)}.\nPay here: ${publicUrl}`
      : '';

    helpers.openModal(`
      <div class="modal-header">
        <div>
          <h3 style="margin:0;">Team Split-Payment Link</h3>
          <div class="text-sm muted">${S.escapeHTML(b.id)} • ${S.escapeHTML(turf.name)} (${S.formatHour(b.hour)})</div>
        </div>
        <button class="btn btn-ghost btn-sm" id="closeModalBtn">Close</button>
      </div>
      <div style="display:flex; flex-direction:column; gap:12px;">
        <div style="display:flex; gap:8px; flex-wrap:wrap;">
          <input class="input" style="flex:1; min-width:200px;" readonly value="${S.escapeHTML(publicUrl)}" id="splitUrlInput" aria-label="Public split-payment URL" />
          <button class="btn btn-ghost" id="copySplitLinkBtn" ${publicUrl ? '' : 'disabled'}>Copy Link</button>
          <button class="btn btn-primary" id="shareWhatsAppBtn" ${publicUrl ? '' : 'disabled'}>Share on WhatsApp</button>
        </div>
        <div id="splitLinkFeedback" class="text-sm" style="display:none;"></div>
        <div style="background:rgba(255,255,255,0.03); border:1px solid var(--border); border-radius:8px; padding:10px;">
          <div class="text-sm muted" style="margin-bottom:4px;">WhatsApp Share Message Preview</div>
          <div id="shareMessagePreview" class="text-sm" style="white-space:pre-wrap; word-break:break-word;">${S.escapeHTML(shareMessage || 'Payment link unavailable for this booking.')}</div>
        </div>
        <div>
          <div style="display:flex; justify-content:space-between; font-size:12.5px; margin-bottom:6px;">
            <span>Progress: <strong>${b.splitPaidShares}/${b.splitTotalShares}</strong> shares paid</span>
            <strong>${S.formatINR(b.amount)} total</strong>
          </div>
          <div class="progress-track">
            <div class="progress-fill" style="width:${Math.round((b.splitPaidShares / b.splitTotalShares) * 100)}%"></div>
          </div>
        </div>
        <div class="event-feed">${teammateRows}</div>
      </div>
    `);

    const feedbackEl = document.getElementById('splitLinkFeedback');
    function showSplitFeedback(msg, isError = false) {
      if (feedbackEl) {
        feedbackEl.textContent = msg;
        feedbackEl.style.display = 'block';
        feedbackEl.style.color = isError ? 'var(--danger, #f87171)' : 'var(--primary, #10b981)';
      }
      helpers.toast(msg);
    }

    document.getElementById('copySplitLinkBtn').addEventListener('click', async () => {
      if (!publicUrl) {
        showSplitFeedback('No payment link available to copy.', true);
        return;
      }
      try {
        if (navigator.clipboard && navigator.clipboard.writeText) {
          await navigator.clipboard.writeText(publicUrl);
        } else {
          const input = document.getElementById('splitUrlInput');
          input.select();
          document.execCommand('copy');
        }
        showSplitFeedback('Split-payment link copied to clipboard!');
      } catch (_err) {
        showSplitFeedback('Could not copy link. Please copy it manually.', true);
      }
    });

    document.getElementById('shareWhatsAppBtn').addEventListener('click', () => {
      if (!publicUrl) {
        showSplitFeedback('No payment link available to share.', true);
        return;
      }
      const waUrl = `https://wa.me/?text=${encodeURIComponent(shareMessage)}`;
      window.open(waUrl, '_blank', 'noopener,noreferrer');
      showSplitFeedback('Opening WhatsApp share...');
    });

    document.querySelectorAll('[data-pay-share]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const idx = Number(btn.dataset.payShare);
        const updated = S.paySplitShare(b.id, idx);
        helpers.toast(
          updated.status === 'confirmed'
            ? `All shares paid! Booking ${b.id} is now Confirmed.`
            : `Teammate payment received (${updated.splitPaidShares}/${updated.splitTotalShares}).`
        );
        openSplitPayModal(b.id, helpers);
      });
    });
  }

  function openCancelModal(bookingId, helpers) {
    const state = S.getState();
    const b = state.bookings.find((item) => item.id === bookingId);
    if (!b) return;
    const calc = S.calculateCancellationRefund(b);

    helpers.openModal(`
      <div class="modal-header">
        <div>
          <h3 style="margin:0;">Cancel Booking ${S.escapeHTML(b.id)}</h3>
          <div class="text-sm muted">${S.escapeHTML(b.date)} • ${S.formatHour(b.hour)}</div>
        </div>
        <button class="btn btn-ghost btn-sm" id="closeModalBtn">Close</button>
      </div>
      <div style="display:flex; flex-direction:column; gap:12px;">
        <div class="card" style="background:var(--bg-elevated); padding:14px;">
          <div class="text-sm muted">Calculated Refund Breakdown</div>
          <div style="font-size:24px; font-weight:800; color:var(--emerald); margin:6px 0;">${S.formatINR(calc.refundAmount)}</div>
          <div class="text-sm">${S.escapeHTML(calc.ruleApplied)} (~${calc.hoursLeft}h remaining)</div>
        </div>
        <div style="display:flex; gap:10px; justify-content:flex-end;">
          <button class="btn btn-ghost" id="keepBookingBtn">Keep Slot</button>
          <button class="btn btn-danger" id="confirmCancelBtn">Confirm Cancellation</button>
        </div>
      </div>
    `);

    document.getElementById('keepBookingBtn').addEventListener('click', helpers.closeModal);
    document.getElementById('confirmCancelBtn').addEventListener('click', () => {
      const res = S.cancelBooking(b.id);
      helpers.closeModal();
      helpers.toast(`Booking cancelled. ${S.formatINR(res.calc.refundAmount)} credited.`, 'warn');
    });
  }

  function renderTournaments(container) {
    const state = S.getState();
    const trn = state.tournament;
    const liveMatch =
      trn.matches.find((m) => m.status === 'live') ||
      trn.matches.find((m) => m.status === 'completed') ||
      trn.matches[0];

    const roundsMap = new Map();
    trn.matches.forEach((m) => {
      if (!roundsMap.has(m.round)) roundsMap.set(m.round, { label: m.roundLabel, matches: [] });
      roundsMap.get(m.round).matches.push(m);
    });

    const bracketHtml = Array.from(roundsMap.values())
      .map(
        (round) => `
        <div class="bracket-round">
          <div class="bracket-round-title">${S.escapeHTML(round.label)}</div>
          <div class="bracket-matches">
            ${round.matches
              .map(
                (m) => `
              <div class="match-box ${m.status === 'live' ? 'live' : ''}">
                <div class="match-head">
                  <span>Match #${m.matchNo} • ${S.formatHour(m.hour)}</span>
                  ${
                    m.status === 'live'
                      ? '<span class="badge badge-live">LIVE</span>'
                      : m.status === 'completed'
                      ? '<span class="badge badge-offpeak">FT</span>'
                      : '<span class="badge badge-booked">Upcoming</span>'
                  }
                </div>
                <div class="team-line ${m.winner === m.teamA ? 'winner' : ''}">
                  <span>${S.escapeHTML(m.teamA)}</span>
                  <span class="team-score">${m.scoreA}</span>
                </div>
                <div class="team-line ${m.winner === m.teamB ? 'winner' : ''}">
                  <span>${S.escapeHTML(m.teamB)}</span>
                  <span class="team-score">${m.scoreB}</span>
                </div>
              </div>
            `
              )
              .join('')}
          </div>
        </div>
      `
      )
      .join('');

    const scorecardHtml = liveMatch
      ? `
        <div class="card">
          <div class="card-header">
            <div>
              <h2 class="card-title">Live Match Scorecard — ${S.escapeHTML(liveMatch.roundLabel)}</h2>
              <p class="card-sub">${S.escapeHTML(trn.name)} • ${S.escapeHTML(S.getTurf(liveMatch.turfId).name)} (${S.formatHour(liveMatch.hour)})</p>
            </div>
            <span class="badge ${liveMatch.status === 'live' ? 'badge-live' : 'badge-offpeak'}">
              ${liveMatch.status === 'live' ? 'LIVE NOW' : liveMatch.status.toUpperCase()}
            </span>
          </div>
          <div class="scoreboard-hero">
            <div>
              <div class="muted text-sm">Home / Side A</div>
              <h3 style="margin:6px 0 0;">${S.escapeHTML(liveMatch.teamA)}</h3>
            </div>
            <div class="score-big">${liveMatch.scoreA} : ${liveMatch.scoreB}</div>
            <div>
              <div class="muted text-sm">Away / Side B</div>
              <h3 style="margin:6px 0 0;">${S.escapeHTML(liveMatch.teamB)}</h3>
            </div>
          </div>
          <div style="margin-top:14px;">
            <div class="section-caption" style="padding:0;">Match Commentary &amp; Events</div>
            <div class="event-feed">
              ${
                liveMatch.events.length
                  ? [...liveMatch.events]
                      .reverse()
                      .map(
                        (ev) => `
                    <div class="event-item">
                      <span><strong>${ev.minute}'</strong> • ${S.escapeHTML(ev.type)} — ${S.escapeHTML(ev.detail)}</span>
                      <span class="badge badge-tournament">${S.escapeHTML(ev.team)}</span>
                    </div>
                  `
                      )
                      .join('')
                  : '<div class="text-sm muted">No match events logged yet.</div>'
              }
            </div>
          </div>
        </div>
      `
      : '';

    container.innerHTML = `
      ${scorecardHtml}
      <div class="card">
        <div class="card-header">
          <div>
            <h2 class="card-title">${S.escapeHTML(trn.name)} — Knockout Bracket</h2>
            <p class="card-sub">${S.escapeHTML(trn.sport)} • ${trn.format}-Team Knockout • Updates automatically as Tournament Admin scores matches.</p>
          </div>
        </div>
        <div class="bracket-scroll">
          <div class="bracket-board">${bracketHtml}</div>
        </div>
      </div>
    `;
  }

  global.PlayerDashboard = { getTabs, render };
})(window);

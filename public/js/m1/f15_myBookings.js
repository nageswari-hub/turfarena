(function (global) {
  const { TurfRegistry, TurfStore: S } = global;
  if (!TurfRegistry?.registerTab) {
    console.error('Booking History requires TurfRegistry.registerTab.');
    return;
  }

  function badge(booking) {
    const { status, refundAmount } = booking;
    if (status === 'confirmed') return '<span class="badge badge-offpeak">Confirmed</span>';
    if (status === 'split_pending') return '<span class="badge badge-split">Split pending</span>';
    if (status === 'rain_refunded' || (status === 'cancelled' && refundAmount > 0)) {
      const label = refundAmount > 0 && refundAmount < booking.amount ? 'Partially refunded' : 'Refunded';
      return `<span class="badge badge-rain">${label}</span>`;
    }
    return '<span class="badge badge-booked">Cancelled</span>';
  }

  function render(container) {
    const token = S.getState().auth?.token;
    container.innerHTML = '<section class="card"></section>';
    const panel = container.firstElementChild;
    if (!token) {
      panel.textContent = 'Sign in to see your booking history.';
      return;
    }
    const labels = ['All', 'Confirmed', 'Split', 'Refunded'];
    panel.innerHTML = `
      <div class="card-header">
        <h2 class="card-title">Booking History</h2>
        <div class="field-row" role="group" aria-label="Booking status">
          ${labels.map(label => `<button class="btn btn-sm" style="border-radius:999px" data-filter="${label}">${label}</button>`).join('')}
        </div>
      </div>
      <p class="text-sm muted" role="status"></p>
      <div class="table-wrap"></div>
      <div class="field-row" style="margin-top:16px;justify-content:space-between">
        <button class="btn btn-ghost btn-sm" data-prev>Previous</button>
        <span class="text-sm muted" data-page></span>
        <button class="btn btn-ghost btn-sm" data-next>Next</button>
      </div>`;
    const pills = panel.querySelectorAll('[data-filter]');
    const message = panel.querySelector('[role="status"]');
    const results = panel.querySelector('.table-wrap');
    const previous = panel.querySelector('[data-prev]');
    const next = panel.querySelector('[data-next]');
    const counter = panel.querySelector('[data-page]');
    let status = 'All';
    let page = 1;
    let request;

    async function load() {
      request?.abort();
      const controller = new AbortController();
      request = controller;
      const current = () => panel.isConnected && !controller.signal.aborted && S.getState().auth?.token === token;
      if (!current()) return;
      for (const pill of pills) {
        const active = pill.dataset.filter === status;
        pill.classList.toggle('btn-primary', active);
        pill.classList.toggle('btn-ghost', !active);
        pill.setAttribute('aria-pressed', active);
      }
      previous.disabled = next.disabled = true;
      results.replaceChildren();
      counter.textContent = '';
      message.textContent = 'Loading bookings…';
      try {
        const query = new URLSearchParams({ status: status.toLowerCase(), page, limit: 10 });
        const response = await fetch('/api/m1/bookings/mine?' + query, {
          headers: S.getAuthHeaders(), signal: controller.signal
        });
        if (!response.headers.get('content-type')?.includes('application/json')) {
          throw new Error('Booking history service unavailable.');
        }
        const data = await response.json();
        if (!current()) return;
        if (!response.ok) throw new Error(data.error || 'Could not load bookings.');
        const { bookings, totalRecords, totalPages, currentPage } = data;
        if (currentPage > Math.max(1, totalPages)) {
          page = Math.max(1, totalPages);
          return load();
        }
        if (!bookings.length) {
          message.textContent = status === 'All' ? 'No bookings yet.' : 'No bookings match this filter.';
          return;
        }
        message.textContent = `${totalRecords} booking${totalRecords === 1 ? '' : 's'} · Newest first`;
        counter.textContent = `Page ${currentPage} of ${totalPages}`;
        previous.disabled = currentPage <= 1;
        next.disabled = currentPage >= totalPages;
        const esc = S.escapeHTML;
        results.innerHTML = `<table>
          <thead><tr><th>Booking reference</th><th>Turf</th><th>Date</th><th>Time</th><th>Amount</th><th>Status</th></tr></thead>
          <tbody>${bookings.map(b => `<tr>
            <td style="overflow-wrap:anywhere">${esc(b.bookingRef)}</td>
            <td>${esc(b.turfName)}</td><td>${esc(b.date)}</td>
            <td>${S.formatHour(b.hour)}</td><td>${S.formatINR(b.amount)}</td><td>${badge(b)}</td>
          </tr>`).join('')}</tbody></table>`;
      } catch (err) {
        if (!current()) return;
        message.textContent = err.message;
        const retry = document.createElement('button');
        retry.className = 'btn btn-ghost btn-sm';
        retry.textContent = 'Retry';
        retry.onclick = load;
        results.append(retry);
      }
    }

    for (const pill of pills) {
      pill.onclick = () => {
        status = pill.dataset.filter;
        page = 1;
        load();
      };
    }
    previous.onclick = () => { page--; load(); };
    next.onclick = () => { page++; load(); };
    load();
  }

  TurfRegistry.registerTab({ id: 'm1-f15-history', label: 'Booking History', render });
})(window);

(function (global) {
  const { TurfRegistry, TurfStore: S } = global;
  if (!TurfRegistry?.registerTab) {
    console.error('Booking Cancellation requires TurfRegistry.registerTab.');
    return;
  }

  async function request(path, body) {
    const response = await fetch(path, {
      method: body ? 'POST' : 'GET',
      headers: S.getAuthHeaders(),
      cache: 'no-store',
      body: JSON.stringify(body)
    });
    if (!response.headers.get('content-type')?.includes('application/json')) {
      throw new Error('Cancellation service unavailable.');
    }
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || 'Unable to process your request.');
    return data;
  }

  async function render(container, helpers) {
    const token = S.getState().auth?.token;
    container.innerHTML = `
      <section class="card">
        <h2 class="card-title">Booking Cancellation</h2>
        <p class="card-sub">Review your estimated wallet credit before releasing a slot.</p>
        <div data-list role="status" style="margin-top:16px">Loading bookings…</div>
      </section>`;
    const list = container.querySelector('[data-list]');
    if (!token) {
      list.textContent = 'Sign in to manage cancellations.';
      return;
    }
    const sameUser = () => S.getState().auth?.token === token;
    const esc = S.escapeHTML;
    const details = b => `<strong>${esc(b.turfName)}</strong>
      <p class="card-sub">${esc(b.date)} · ${S.formatHour(b.hour)}</p>
      <span class="text-sm muted" style="overflow-wrap:anywhere">${esc(b.bookingRef)}</span>`;

    async function refresh(data) {
      if (!sameUser()) return;
      const state = S.getState();
      const booking = state.bookings.find(b => b.id === data.bookingId);
      if (booking) Object.assign(booking, { status: data.status, refundAmount: data.refundAmount });
      state.playerProfile.walletBalance = data.walletBalance;
      helpers.toast(`Booking cancelled. Refund ${S.formatINR(data.refundAmount)} · Wallet ${S.formatINR(data.walletBalance)}`);
      if (helpers.rerender) helpers.rerender();
      else if (list.isConnected) render(container, helpers);
      try {
        const query = new URLSearchParams({ turfId: data.turfId, date: data.date });
        const slots = await request('/api/slots?' + query);
        if (sameUser() && !slots.some(slot => slot.hour === data.hour && slot.bookable)) {
          helpers.toast('The released hour is currently unavailable.', 'warn');
        }
      } catch {
        if (sameUser()) helpers.toast('Booking cancelled. Could not refresh slot availability.', 'warn');
      }
    }

    async function review(booking) {
      if (!sameUser()) return;
      const path = '/api/m1/bookings/' + encodeURIComponent(booking.id);
      helpers.openModal(`
        <div class="modal-header">
          <h3>Cancel this booking?</h3>
          <button class="btn btn-ghost btn-sm" id="closeModalBtn">Keep booking</button>
        </div>
        ${details(booking)}
        <div role="status" id="cancelReview">Calculating refund…</div>`);
      const panel = document.getElementById('cancelReview');
      try {
        const quote = await request(path + '/cancel-quote');
        if (!panel.isConnected || !sameUser()) return;
        panel.innerHTML = `
          <div class="kpi-card" style="margin:16px 0">
            <div class="kpi-label">Estimated wallet credit</div>
            <div class="kpi-value">${S.formatINR(quote.refundAmount)}</div>
            <p>${Number(quote.refundPercentage)}% of ${S.formatINR(quote.paidAmount)} paid</p>
            <div class="text-sm muted">${esc(quote.applicableRule)}</div>
          </div>
          <p>This releases the selected hour and cannot be undone.</p>
          <button class="btn btn-danger btn-full">Confirm cancellation</button>`;
        const confirm = panel.querySelector('button');
        confirm.onclick = async () => {
          if (confirm.disabled || !sameUser()) return;
          confirm.disabled = true;
          confirm.textContent = 'Cancelling…';
          let data;
          try {
            data = await request(path + '/cancel', { expectedRefund: quote.refundAmount });
          } catch (err) {
            if (panel.isConnected) panel.textContent = err.message;
            else if (sameUser()) helpers.toast(err.message, 'danger');
            return;
          }
          if (panel.isConnected) helpers.closeModal();
          await refresh(data);
        };
      } catch (err) {
        if (panel.isConnected) panel.textContent = err.message;
      }
    }

    try {
      const { bookings } = await request('/api/m1/cancel-eligible');
      if (!sameUser() || !list.isConnected) return;
      list.innerHTML = bookings.map((booking, index) => `
        <div class="card-header">
          <div>${details(booking)}</div>
          <button class="btn btn-danger btn-sm" data-cancel="${index}">Cancel Booking</button>
        </div>`).join('') || '<p>No eligible bookings to cancel.</p>';
      list.querySelectorAll('[data-cancel]').forEach(button => {
        button.onclick = () => review(bookings[button.dataset.cancel]);
      });
    } catch (err) {
      if (list.isConnected) list.textContent = err.message;
    }
  }

  TurfRegistry.registerTab({ id: 'm1-f18-cancel', label: 'Booking Cancellation', render });
})(window);

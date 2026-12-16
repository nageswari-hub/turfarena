(function (global) {
  const { TurfRegistry, TurfStore: S } = global;
  if (!TurfRegistry?.registerTab) {
    console.error('Rain Reschedule requires TurfRegistry.registerTab.');
    return;
  }

  async function request(path, body) {
    const response = await fetch('/api/' + path, {
      headers: S.getAuthHeaders(), cache: 'no-store',
      method: body ? 'POST' : 'GET', body: JSON.stringify(body)
    });
    if (!response.headers.get('content-type')?.includes('application/json')) {
      throw new Error('Rain rescheduling service unavailable.');
    }
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || 'Unable to reschedule.');
    return data;
  }

  async function render(container, helpers) {
    const token = S.getState().auth?.token;
    container.innerHTML = `
      <section class="card">
        <h2 class="card-title">Rain Reschedule</h2>
        <p class="card-sub">Move a rain-affected booking to another hour at the same venue.</p>
        <div data-rain-list role="status" style="margin-top:16px">Checking eligibility…</div>
      </section>`;
    const list = container.querySelector('[data-rain-list]');
    const esc = S.escapeHTML;
    const current = () => S.getState().auth?.token === token;
    if (!token) {
      list.textContent = 'Sign in to reschedule a booking.';
      return;
    }

    function choose(booking) {
      const today = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
      helpers.openModal(`
        <div class="modal-header">
          <h3>Free Reschedule</h3>
          <button class="btn btn-ghost btn-sm" id="closeModalBtn">Close</button>
        </div>
        <strong>${esc(booking.turfName)}</strong>
        <p>Original slot · ${esc(booking.date)} · ${S.formatHour(booking.hour)}</p>
        <div id="rainChoice">
          <label class="field">New date
            <input class="input" type="date" min="${today}" value="${today}" required>
          </label>
          <p class="text-sm muted" role="status"></p>
          <div class="slot-grid"></div>
          <p><strong>₹0 additional charge</strong></p>
          ${booking.refundAmount ? `<p>The previous rain credit of ${S.formatINR(booking.refundAmount)} will be deducted from your wallet when you confirm.</p>` : ''}
          <p data-summary></p>
          <button class="btn btn-primary btn-full" disabled>Confirm reschedule</button>
        </div>`);
      const panel = document.getElementById('rainChoice');
      const date = panel.querySelector('input');
      const grid = panel.querySelector('.slot-grid');
      const status = panel.querySelector('[role="status"]');
      const summary = panel.querySelector('[data-summary]');
      const confirm = panel.querySelector('button');
      let selected, revision = 0, pending = false;

      async function loadSlots() {
        const version = ++revision;
        selected = null;
        confirm.disabled = true;
        summary.textContent = '';
        grid.replaceChildren();
        if (!date.validity.valid) {
          status.textContent = 'Choose today or a later date.';
          return;
        }
        status.textContent = 'Checking available hours…';
        const day = date.value;
        try {
          const query = new URLSearchParams({ turfId: booking.turfId, date: day });
          const slots = await request('slots?' + query);
          if (!panel.isConnected || !current() || revision !== version) return;
          const available = slots.filter(slot => slot.bookable &&
            !(booking.date === day && booking.hour === slot.hour) &&
            Date.parse(day + 'T' + slot.startTime + ':00+05:30') > Date.now());
          status.textContent = available.length ? 'Select an available hour.' : 'No available hours. Try another date.';
          for (const slot of available) {
            const button = document.createElement('button');
            button.className = 'slot-tile';
            button.textContent = S.formatHour(slot.hour);
            button.setAttribute('aria-pressed', false);
            button.onclick = () => {
              if (pending) return;
              for (const tile of grid.children) {
                tile.classList.toggle('selected', tile === button);
                tile.setAttribute('aria-pressed', tile === button);
              }
              selected = { newDate: day, newHour: slot.hour, reverseAmount: booking.refundAmount };
              summary.textContent = 'Move to ' + day + ' · ' + S.formatHour(slot.hour) + '?';
              confirm.disabled = false;
            };
            grid.append(button);
          }
        } catch (err) {
          if (version === revision) status.textContent = err.message;
        }
      }

      date.onchange = loadSlots;
      confirm.onclick = async () => {
        if (pending || !selected || !current()) return;
        pending = confirm.disabled = date.disabled = true;
        status.textContent = 'Rescheduling…';
        let result;
        try {
          result = await request('m1/bookings/' + encodeURIComponent(booking.id) + '/reschedule', selected);
        } catch (err) {
          pending = date.disabled = false;
          if (panel.isConnected) {
            summary.textContent = '';
            status.textContent = err.message + ' Select another slot or date to retry.';
          }
          if (current()) helpers.toast(err.message, 'danger');
          return;
        }
        if (!current()) return;
        const state = S.getState();
        const original = state.bookings.find(b => b.id === booking.id);
        if (original) Object.assign(original, result.booking);
        if (Number.isFinite(result.walletBalance)) state.playerProfile.walletBalance = result.walletBalance;
        if (panel.isConnected) helpers.closeModal();
        helpers.toast(`Rescheduled for ${result.booking.date} · ${S.formatHour(result.booking.hour)} · ₹0 additional charge`);
        if (list.isConnected) render(container, helpers);
      };
      loadSlots();
    }

    try {
      const { bookings, refundBlocked } = await request('m1/rain-eligible');
      if (!current() || !list.isConnected) return;
      list.innerHTML = bookings.map((b, index) => `
        <div class="card-header">
          <div>
            <strong>${esc(b.turfName)}</strong>
            <p class="card-sub">${esc(b.date)} · ${S.formatHour(b.hour)} · ${esc(b.bookingRef)}</p>
            <span class="badge badge-rain">Rain affected</span> ₹0 additional charge
          </div>
          <button class="btn btn-primary" data-move="${index}">Free Reschedule</button>
        </div>`).join('') || '<p>No eligible rain-affected bookings.</p>';
      if (refundBlocked) list.insertAdjacentHTML('beforeend',
        '<p class="muted">Some refunded bookings need refund verification before they can be moved.</p>');
      list.querySelectorAll('[data-move]').forEach(button => {
        button.onclick = () => choose(bookings[button.dataset.move]);
      });
    } catch (err) {
      if (list.isConnected) list.textContent = err.message;
    }
  }

  TurfRegistry.registerTab({ id: 'm1-f21-rain', label: 'Rain Reschedule', render });
})(window);

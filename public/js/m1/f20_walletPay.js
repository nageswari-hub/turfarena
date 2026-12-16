(function (global) {
  const { TurfRegistry, TurfStore: S } = global;
  if (!TurfRegistry?.registerTab) {
    console.error('Pay with Wallet requires TurfRegistry.registerTab.');
    return;
  }

  async function request(path, body) {
    const response = await fetch('/api/' + path, {
      method: body ? 'POST' : 'GET', headers: S.getAuthHeaders(),
      cache: 'no-store', body: JSON.stringify(body)
    });
    if (response.status === 204) return;
    if (!response.headers.get('content-type')?.includes('application/json')) {
      throw new Error('Wallet checkout service unavailable.');
    }
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || 'Wallet request failed.');
    return data;
  }

  async function render(container) {
    const token = S.getState().auth?.token;
    container.innerHTML = '<section class="card">Loading wallet and venues…</section>';
    const panel = container.firstElementChild;
    const current = () => panel.isConnected && S.getState().auth?.token === token;
    if (!token) {
      panel.textContent = 'Sign in to pay with wallet credits.';
      return;
    }
    const esc = S.escapeHTML;
    const money = S.formatINR;
    let balance, turfs;
    try {
      const [wallet, venues] = await Promise.all([request('m1/wallet'), request('turfs')]);
      if (!current()) return;
      balance = wallet.walletBalance;
      if (!Number.isFinite(balance)) throw new Error('Personal wallet unavailable.');
      turfs = venues;
    } catch (err) {
      panel.textContent = err.message;
      return;
    }
    if (!turfs.length) {
      panel.textContent = 'No venues available.';
      return;
    }
    const today = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
    panel.innerHTML = `
      <div class="card-header">
        <h2 class="card-title">Pay with Wallet</h2>
        <div>Wallet balance <strong data-balance>${money(balance)}</strong></div>
      </div>
      <div class="field-row">
        <label class="field">Venue<select class="select" data-turf>
          ${turfs.map(t => `<option value="${esc(t.id)}">${esc(t.name)}</option>`).join('')}
        </select></label>
        <label class="field">Booking date<input class="input" type="date" min="${today}" value="${today}"></label>
      </div>
      <p class="card-sub">Select up to four consecutive hours. Prices are in INR.</p>
      <div class="slot-grid" style="margin:16px 0"></div>
      <div class="booking-dock">
        <div data-quote role="status"></div>
        <button class="btn btn-primary" data-pay disabled>Pay with Wallet</button>
      </div>
      <p data-result role="status"></p>`;
    const turf = panel.querySelector('[data-turf]');
    const date = panel.querySelector('input');
    const grid = panel.querySelector('.slot-grid');
    const summary = panel.querySelector('[data-quote]');
    const pay = panel.querySelector('[data-pay]');
    const message = panel.querySelector('[data-result]');
    let revision = 0;
    let selection;
    let paying = false;

    async function price() {
      const version = ++revision;
      selection = null;
      pay.disabled = true;
      const hours = Array.from(grid.querySelectorAll('[aria-pressed="true"]'), b => Number(b.dataset.hour));
      if (!hours.length || hours.length > 4 || hours.some((h, i) => h !== hours[0] + i)) {
        summary.textContent = 'Choose 1–4 consecutive hours.';
        return;
      }
      summary.textContent = 'Checking price…';
      const turfId = turf.value;
      const slots = hours.map(hour => ({ turfId, date: date.value, hour }));
      try {
        const query = new URLSearchParams({ turfId, hours: hours.join(',') });
        const { totalPayable } = await request('slots/quote?' + query);
        if (!current() || revision !== version) return;
        if (!Number.isFinite(totalPayable) || totalPayable <= 0) throw new Error('Price unavailable.');
        const remaining = (Math.round(balance * 100) - Math.round(totalPayable * 100)) / 100;
        summary.textContent = 'Booking price ' + money(totalPayable) + (remaining < 0
          ? ' · Insufficient balance. Short by ' + money(-remaining)
          : ' · Remaining balance ' + money(remaining));
        if (remaining < 0) return;
        selection = { slots, expectedTotal: totalPayable };
        pay.disabled = false;
      } catch (err) {
        if (revision === version) summary.textContent = err.message;
      }
    }

    async function loadSlots() {
      const version = ++revision;
      selection = null;
      pay.disabled = true;
      summary.textContent = '';
      grid.textContent = 'Loading available slots…';
      if (!date.value || !date.validity.valid) {
        grid.textContent = 'Choose a valid booking date.';
        return;
      }
      try {
        const query = new URLSearchParams({ turfId: turf.value, date: date.value });
        const rows = await request('slots?' + query);
        if (!current() || revision !== version) return;
        const available = rows.filter(row => row.bookable &&
          Date.parse(date.value + 'T' + row.startTime + ':00+05:30') > Date.now());
        grid.innerHTML = available.map(row => `
          <button class="slot-tile${row.isPeak ? ' peak' : ''}" data-hour="${row.hour}" aria-pressed="false">
            <span class="slot-time">${S.formatHour(row.hour)}</span>
            <div class="slot-price">${money(row.price)}</div>
          </button>`).join('') || 'No available slots for this date.';
        grid.querySelectorAll('[data-hour]').forEach(button => {
          button.onclick = () => {
            if (paying) return;
            button.setAttribute('aria-pressed', button.classList.toggle('selected'));
            price();
          };
        });
      } catch (err) {
        if (revision === version) grid.textContent = err.message;
      }
    }

    turf.onchange = date.onchange = loadSlots;
    pay.onclick = async () => {
      if (!selection || paying || !current()) return;
      const cart = selection;
      paying = pay.disabled = turf.disabled = date.disabled = true;
      pay.textContent = 'Processing…';
      message.textContent = '';
      let holdId;
      try {
        const hold = await request('slots/hold', { slots: cart.slots });
        holdId = hold.holdId;
        if (!current()) return;
        const receipt = await request('m1/bookings/wallet-pay', { ...cart, holdId });
        holdId = null;
        if (S.getState().auth?.token !== token) return;
        balance = receipt.walletBalance;
        const state = S.getState();
        state.playerProfile.walletBalance = balance;
        const ids = new Set(receipt.bookings.map(b => b.id));
        state.bookings = [...receipt.bookings, ...state.bookings.filter(b => !ids.has(b.id))];
        panel.querySelector('[data-balance]').textContent = money(balance);
        message.textContent = `Booking confirmed · ${receipt.bookingRef} · Paid ${money(receipt.totalPayable)}`;
      } catch (err) {
        message.textContent = err.message;
      } finally {
        if (holdId && S.getState().auth?.token === token) {
          try {
            await request('slots/release', { holdId });
          } catch {
            message.textContent += ' Check your bookings before retrying.';
          }
        }
        if (current()) {
          paying = turf.disabled = date.disabled = false;
          pay.textContent = 'Pay with Wallet';
          await loadSlots();
        }
      }
    };
    await loadSlots();
  }

  TurfRegistry.registerTab({ id: 'm1-f20-wallet-pay', label: 'Pay with Wallet', render });
})(window);

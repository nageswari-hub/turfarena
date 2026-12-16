(function (global) {
  const { TurfRegistry, TurfStore: S } = global;
  if (!TurfRegistry?.registerTab) {
    console.error('Recurring Weekly Slots requires TurfRegistry.registerTab.');
    return;
  }

  async function request(path, body) {
    const response = await fetch(path, {
      method: body ? 'POST' : 'GET',
      headers: S.getAuthHeaders(),
      body: JSON.stringify(body)
    });
    if (!response.headers.get('content-type')?.includes('application/json')) {
      throw new Error('Recurring booking service unavailable.');
    }
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || 'Booking request failed.');
    return data;
  }

  async function render(container) {
    const token = S.getState().auth?.token;
    container.innerHTML = '<section class="card">Loading venues…</section>';
    const panel = container.firstElementChild;
    const current = () => panel.isConnected && S.getState().auth?.token === token;
    if (!token) {
      panel.textContent = 'Sign in to request weekly bookings.';
      return;
    }
    const esc = S.escapeHTML;
    let turfs;
    try {
      turfs = await request('/api/turfs');
    } catch (err) {
      panel.textContent = err.message;
      return;
    }
    if (!current()) return;
    if (!turfs.length) {
      panel.textContent = 'No venues available.';
      return;
    }
    const today = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
    panel.innerHTML = `
      <h2 class="card-title">Recurring Weekly Slots</h2>
      <p class="card-sub">Select up to four consecutive hours. Each week is checked separately.</p>
      <form style="display:grid;gap:16px;margin-top:16px">
        <div class="field-row">
          <label class="field">Venue
            <select class="select" name="turfId">${turfs.map(t =>
              `<option value="${esc(t.id)}">${esc(t.name)}</option>`).join('')}</select>
          </label>
          <label class="field">First date
            <input class="input" type="date" name="startDate" required min="${today}" value="${today}">
          </label>
          <label class="field">Repeat for
            <select class="select" name="weeks">${[2, 3, 4].map(n =>
              `<option value="${n}">${n} weeks</option>`).join('')}</select>
          </label>
        </div>
        <div class="slot-grid">${Array.from({ length: 18 }, (_, i) =>
          `<label class="slot-tile"><input type="checkbox" name="hour" value="${i + 6}"> ${S.formatHour(i + 6)}</label>`
        ).join('')}</div>
        <div class="kpi-card" data-preview aria-live="polite">Select your hours to preview the series.</div>
        <button class="btn btn-primary" type="submit" disabled>Request weekly bookings</button>
      </form>
      <div role="status" style="margin-top:16px"></div>`;

    const form = panel.querySelector('form');
    const submit = form.querySelector('button');
    const preview = form.querySelector('[data-preview]');
    const result = panel.querySelector('[role="status"]');
    let version = 0;
    let selection;
    form.onchange = async () => {
      const revision = ++version;
      selection = null;
      submit.disabled = true;
      result.textContent = '';
      const values = new FormData(form);
      const turfId = values.get('turfId');
      const startDate = values.get('startDate');
      const repeatWeeks = Number(values.get('weeks'));
      const hours = values.getAll('hour').map(Number);
      if (!form.checkValidity() || !hours.length || hours.length > 4 ||
          hours.some((hour, i) => hour !== hours[0] + i)) {
        preview.textContent = 'Choose a valid start date and 1–4 consecutive hours.';
        return;
      }
      preview.textContent = 'Calculating estimate…';
      try {
        const query = new URLSearchParams({ turfId, hours: hours.join(',') });
        const quote = await request('/api/slots/quote?' + query);
        if (!current() || version !== revision) return;
        const dates = Array.from({ length: repeatWeeks }, (_, i) => {
          const day = new Date(startDate);
          day.setUTCDate(day.getUTCDate() + i * 7);
          return day.toISOString().split('T')[0];
        });
        const estimate = Math.round(quote.totalPayable * 100) * repeatWeeks / 100;
        preview.innerHTML = `<strong>${dates.join(' · ')}</strong>
          <p>${hours.map(h => S.formatHour(h)).join(', ')}</p>
          <div>${S.formatINR(quote.totalPayable)} per week · Estimated total <strong>${S.formatINR(estimate)}</strong></div>
          <p class="card-sub">Confirmation requires a checkout hold and verified payment for each week.</p>`;
        selection = { turfId, startDate, hours, repeatWeeks };
        submit.disabled = false;
      } catch (err) {
        if (revision === version) preview.textContent = err.message;
      }
    };
    form.onsubmit = async event => {
      event.preventDefault();
      if (!selection || submit.disabled || !current()) return;
      for (const field of form.elements) field.disabled = true;
      result.textContent = 'Checking each week…';
      try {
        const { bookings, skipped } = await request('/api/m1/bookings/recurring', selection);
        if (!current()) return;
        result.innerHTML = `
          <h3>Confirmed (${bookings.length})</h3>
          ${bookings.map(b => `<p>${esc(b.date)} · ${esc(b.bookingRef)} · ${S.formatINR(b.totalPayable)}</p>`).join('') || '<p>No bookings confirmed.</p>'}
          ${skipped.length ? `<h3>Skipped (${skipped.length})</h3>` : ''}
          ${skipped.map(s => `<p>${esc(s.date)} · ${esc(s.reason)}</p>`).join('')}`;
        if (bookings.length) selection = null;
      } catch (err) {
        result.textContent = err.message;
      } finally {
        for (const field of form.elements) field.disabled = false;
        submit.disabled = !selection;
      }
    };
  }

  TurfRegistry.registerTab({ id: 'm1-f14-recurring', label: 'Recurring Weekly Slots', render });
})(window);

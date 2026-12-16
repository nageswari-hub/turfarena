(function (global) {
  const { TurfRegistry, TurfStore: S } = global;
  if (!TurfRegistry?.registerTab) {
    console.error('Cancellation Refund Preview requires TurfRegistry.registerTab.');
    return;
  }

  async function request(path, signal) {
    const response = await fetch('/api/m1/' + path, {
      headers: S.getAuthHeaders(), cache: 'no-store', signal
    });
    if (!response.headers.get('content-type')?.includes('application/json')) {
      throw new Error('Refund preview service unavailable.');
    }
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || 'Could not load refund information.');
    return data;
  }

  async function render(container) {
    const token = S.getState().auth?.token;
    container.innerHTML = `
      <section class="card">
        <h2 class="card-title">Cancellation Refund Preview</h2>
        <p class="card-sub">Previewing a refund leaves your booking and wallet unchanged.</p>
        <div data-bookings style="margin-top:16px" role="status">Loading eligible bookings…</div>
      </section>`;
    const list = container.querySelector('[data-bookings]');
    if (!token) {
      list.textContent = 'Sign in to preview refunds.';
      return;
    }
    const current = () => list.isConnected && S.getState().auth?.token === token;
    const esc = S.escapeHTML;
    let timer, controller, open;

    async function preview(booking, output, refresh = false) {
      if (!current()) return;
      clearTimeout(timer);
      controller?.abort();
      controller = new AbortController();
      const { signal } = controller;
      if (open && open !== output) open.replaceChildren();
      open = output;
      if (!refresh) output.textContent = 'Calculating refund…';
      try {
        const quote = await request('bookings/' + encodeURIComponent(booking.id) + '/cancel-quote', signal);
        if (!current() || signal.aborted) return;
        const hours = quote.hoursRemaining < 0.01 ? 'Under 0.01' : quote.hoursRemaining.toFixed(2);
        const metrics = [
          ['Original paid amount', S.formatINR(quote.paidAmount)],
          ['Refund percentage', Number(quote.refundPercentage) + '%'],
          ['Estimated refund', S.formatINR(quote.refundAmount)],
          ['Hours remaining', hours]
        ];
        output.innerHTML = `
          <div class="kpi-grid">${metrics.map(([label, value]) => `
            <div class="kpi-card">
              <div class="kpi-label">${label}</div>
              <div class="kpi-value">${value}</div>
            </div>`).join('')}</div>
          <p class="text-sm muted">${esc(quote.applicableRule)}. Estimate updates as kickoff approaches.</p>`;
        const delay = Math.min(60000, Math.max(1000, quote.nextChangeMs + 100));
        timer = setTimeout(() => preview(booking, output, true), delay);
      } catch (err) {
        if (current() && !signal.aborted) output.textContent = err.message;
      }
    }

    try {
      const { bookings } = await request('cancel-eligible');
      if (!current()) return;
      if (!bookings.length) {
        list.textContent = 'No upcoming bookings with payments to preview.';
        return;
      }
      list.innerHTML = bookings.map((booking, index) => `
        <article>
          <div class="card-header">
            <div>
              <strong>${esc(booking.turfName)}</strong>
              <p class="card-sub">${esc(booking.date)} · ${S.formatHour(booking.hour)}</p>
              <span class="text-sm muted" style="overflow-wrap:anywhere">${esc(booking.bookingRef)}</span>
            </div>
            <button class="btn btn-primary btn-sm" data-preview="${index}">Preview Refund</button>
          </div>
          <div data-quote></div>
        </article>`).join('');
      list.querySelectorAll('[data-preview]').forEach(button => {
        const output = button.closest('article').querySelector('[data-quote]');
        button.onclick = () => preview(bookings[button.dataset.preview], output);
      });
    } catch (err) {
      if (!current()) return;
      list.textContent = err.message + ' ';
      const retry = document.createElement('button');
      retry.className = 'btn btn-ghost btn-sm';
      retry.textContent = 'Retry';
      retry.onclick = () => render(container);
      list.append(retry);
    }
  }

  TurfRegistry.registerTab({ id: 'm1-f17-refund', label: 'Cancellation Refund Preview', render });
})(window);

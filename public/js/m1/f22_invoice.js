(function (global) {
  const { TurfRegistry, TurfStore: S } = global;
  if (!TurfRegistry?.registerTab) {
    console.error('Booking Invoices requires TurfRegistry.registerTab.');
    return;
  }

  const rupees = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR' });
  const dates = new Intl.DateTimeFormat('en-IN', {
    dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Kolkata'
  });
  const money = value => value == null ? 'Not recorded' : rupees.format(value);

  async function request(path) {
    const response = await fetch('/api/m1/' + path, { headers: S.getAuthHeaders(), cache: 'no-store' });
    if (!response.headers.get('content-type')?.includes('application/json')) {
      throw new Error('Invoice service unavailable.');
    }
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || 'Could not load invoice.');
    return data;
  }

  function invoice(data) {
    const esc = S.escapeHTML;
    const line = (label, value) => `<div class="f22-line"><span>${label}</span><b>${value}</b></div>`;
    const tax = data.taxPercent == null ? 'Tax' : `Tax (${Number(data.taxPercent)}%)`;
    const paidOn = data.paymentDate ? dates.format(new Date(data.paymentDate)) + ' IST' : 'Not recorded';
    return `
      <style>
        #f22-paper { background:#fff;color:#15283b;border-radius:12px;padding:22px;
          font:14px/1.5 system-ui,sans-serif;overflow-wrap:anywhere;font-variant-numeric:tabular-nums }
        #f22-paper header,.f22-line {display:flex;justify-content:space-between;gap:12px;align-items:baseline}
        #f22-paper header {border-bottom:3px solid #087459;padding-bottom:12px;margin-bottom:14px}
        #f22-paper header strong {font-size:22px;color:#087459;letter-spacing:-.7px}
        #f22-paper h4 {font-size:11px;text-transform:uppercase;letter-spacing:1.4px;color:#496173;
          margin:18px 0 6px;border-top:1px solid #cad6de;padding-top:12px}
        #f22-paper .f22-line {padding:3px 0;break-inside:avoid}
        #f22-paper b {text-align:right;max-width:68%}
        #f22-paper small {display:block;margin-top:8px;color:#496173}
        #f22-paper .f22-total {font-size:18px;color:#08614e;border-top:2px solid #087459;margin-top:10px;padding-top:8px}
        @media print {
          @page { margin:16mm }
          html,body {display:block!important;height:auto!important;overflow:visible!important;background:white!important}
          body > :not(#modalBackdrop),#modalCard > :not(#f22-content),#f22-content > button {display:none!important}
          #modalBackdrop,#modalCard {position:static!important;display:block!important;overflow:visible!important;
            width:100%!important;max-width:none!important;height:auto!important;max-height:none!important;
            padding:0!important;margin:0!important;background:white!important;box-shadow:none!important;
            border:0!important;transform:none!important;backdrop-filter:none!important}
          #f22-paper {padding:0;font-size:11pt}
        }
      </style>
      <article id="f22-paper">
        <header><strong>TurfArena</strong><b>Booking receipt</b></header>
        ${line('Invoice reference', esc(data.invoiceRef))}
        ${line('Booking reference', esc(data.bookingRef))}
        ${line('Last recorded payment', paidOn)}
        ${line('Payment method', esc(data.paymentMethod))}
        <h4>Booking details</h4>
        ${line('Venue', esc(data.turfName))}
        ${line('Team', esc(data.teamName))}
        ${line('Slot', esc(data.date) + ' · ' + S.formatHour(data.hour))}
        ${line('Status', esc(data.status.replace(/_/g, ' ')))}
        <h4>Price breakdown · INR</h4>
        ${line('Base price', money(data.basePrice))}
        ${line('Peak surcharge', money(data.peakSurcharge))}
        ${line(tax, money(data.taxAmount))}
        ${line('GST designation', data.gst == null ? 'Not recorded' : money(data.gst))}
        ${line('Platform fees', money(data.platformFees))}
        ${line('Discounts', money(data.discounts))}
        ${line('Booking amount', money(data.bookingAmount))}
        ${data.shares.length ? `<h4>Split payments</h4>
          ${data.shares.map(s => line(esc(s.name), (s.paid ? 'Paid · ' : 'Unpaid · ') + money(s.amount))).join('')}` : ''}
        <h4>Settlement</h4>
        ${line('Total paid', money(data.totalPaid))}
        ${line('Refund', (data.refundAmount ? '−' : '') + money(data.refundAmount))}
        ${data.refundNote ? `<small>${esc(data.refundNote)}</small>` : ''}
        <div class="f22-total">${line('Net paid', money(data.netPaid))}</div>
        <small>Receipt for this hourly slot. Missing entries are not treated as zero. This receipt does not certify GST.</small>
      </article>
      <button class="btn btn-primary btn-full" style="margin-top:14px">Print / Save as PDF</button>`;
  }

  async function render(container, helpers) {
    const token = S.getState().auth?.token;
    container.innerHTML = `<section class="card">
      <h2 class="card-title">Booking Invoices</h2>
      <div data-invoices role="status" style="margin-top:16px">Loading receipts…</div>
    </section>`;
    const list = container.querySelector('[data-invoices]');
    const current = () => list.isConnected && token === S.getState().auth?.token;
    if (!token) {
      list.textContent = 'Sign in to view your receipts.';
      return;
    }
    const esc = S.escapeHTML;
    try {
      const { bookings } = await request('invoices');
      if (!current()) return;
      list.innerHTML = bookings.map((b, i) => `
        <div class="card-header">
          <div>
            <strong>${esc(b.turfName)}</strong>
            <p class="card-sub">${esc(b.date)} · ${S.formatHour(b.hour)}</p>
            <span class="text-sm muted" style="overflow-wrap:anywhere">${esc(b.bookingRef || b.id)}</span>
          </div>
          <button class="btn btn-primary btn-sm" data-invoice="${i}">View Invoice</button>
        </div>`).join('') || '<p>No bookings with recorded payments yet.</p>';
      list.querySelectorAll('[data-invoice]').forEach(button => {
        button.onclick = async () => {
          if (!current()) return;
          helpers.openModal(`
            <div class="modal-header">
              <h3>Booking invoice</h3>
              <button class="btn btn-ghost btn-sm" id="closeModalBtn">Close</button>
            </div>
            <div id="f22-content" role="status">Checking payment details…</div>`);
          const panel = document.getElementById('f22-content');
          try {
            const booking = bookings[button.dataset.invoice];
            const receipt = await request('bookings/' + encodeURIComponent(booking.id) + '/invoice');
            if (!panel.isConnected || !current()) return;
            panel.innerHTML = invoice(receipt);
            panel.querySelector('button').onclick = () => window.print();
          } catch (err) {
            if (panel.isConnected) panel.textContent = err.message;
          }
        };
      });
    } catch (err) {
      if (current()) list.textContent = err.message;
    }
  }

  TurfRegistry.registerTab({ id: 'm1-f22-invoices', label: 'Booking Invoices', render });
})(window);

(function (global) {
  const { TurfRegistry, TurfStore: S } = global;
  if (!TurfRegistry?.registerTab) {
    console.error('Wallet & Credits requires TurfRegistry.registerTab.');
    return;
  }

  const dateTime = new Intl.DateTimeFormat('en-IN', {
    dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Kolkata'
  });

  function render(container) {
    const token = S.getState().auth?.token;
    if (!token) {
      container.textContent = 'Sign in to view your wallet.';
      return;
    }
    container.innerHTML = `
      <section class="card">
        <div class="card-header">
          <div>
            <h2 class="card-title">Wallet &amp; Credits</h2>
            <p class="card-sub">Current balance</p>
            <div class="kpi-value" data-balance>—</div>
          </div>
          <div class="field-row" role="group" aria-label="Transaction type">
            ${['All', 'Credit', 'Debit'].map(label => `
              <button class="btn btn-sm" style="border-radius:999px" data-type="${label.toLowerCase()}">${label}</button>
            `).join('')}
          </div>
        </div>
        <p class="text-sm muted" role="status"></p>
        <div class="table-wrap"></div>
      </section>`;
    const balance = container.querySelector('[data-balance]');
    const message = container.querySelector('[role="status"]');
    const table = container.querySelector('.table-wrap');
    const buttons = container.querySelectorAll('[data-type]');
    let request;

    async function load(type) {
      request?.abort();
      request = new AbortController();
      const { signal } = request;
      const current = () => !signal.aborted && table.isConnected && S.getState().auth?.token === token;
      if (!current()) return;
      for (const button of buttons) {
        const active = button.dataset.type === type;
        button.setAttribute('aria-pressed', active);
        button.classList.toggle('btn-primary', active);
        button.classList.toggle('btn-ghost', !active);
      }
      message.textContent = 'Loading wallet…';
      table.replaceChildren();
      try {
        const response = await fetch('/api/m1/wallet?type=' + type, {
          headers: S.getAuthHeaders(), cache: 'no-store', signal
        });
        if (!response.headers.get('content-type')?.includes('application/json')) {
          throw new Error('Wallet service unavailable.');
        }
        const data = await response.json();
        if (!current()) return;
        if (!response.ok) throw new Error(data.error || 'Could not load your wallet.');
        balance.textContent = S.formatINR(data.walletBalance);
        if (!data.transactions.length) {
          message.textContent = type === 'all' ? 'No transactions recorded yet.' : `No ${type} transactions recorded.`;
          return;
        }
        message.textContent = 'Newest first · Times in IST';
        table.innerHTML = `<table>
          <thead><tr><th>Date &amp; time</th><th>Reason</th><th>Amount</th><th>Balance after</th></tr></thead>
          <tbody>${data.transactions.map(tx => {
            const credit = tx.type === 'credit';
            return `<tr>
              <td>${dateTime.format(new Date(tx.timestamp))}</td>
              <td>${S.escapeHTML(tx.reason)}
                ${tx.bookingId ? `<div class="text-sm muted">${S.escapeHTML(tx.bookingId)}</div>` : ''}</td>
              <td style="color:${credit ? 'var(--emerald, #34d399)' : '#f87171'}">
                <strong>${credit ? '+' : '−'}${S.formatINR(tx.amount)}</strong>
              </td>
              <td>${S.formatINR(tx.balanceAfter)}</td>
            </tr>`;
          }).join('')}</tbody>
        </table>`;
      } catch (err) {
        if (!current()) return;
        balance.textContent = '—';
        message.textContent = err.message;
        const retry = document.createElement('button');
        retry.className = 'btn btn-ghost btn-sm';
        retry.textContent = 'Retry';
        retry.onclick = () => load(type);
        table.append(retry);
      }
    }

    for (const button of buttons) button.onclick = () => load(button.dataset.type);
    load('all');
  }

  TurfRegistry.registerTab({ id: 'm1-f19-wallet', label: 'Wallet & Credits', render });
})(window);

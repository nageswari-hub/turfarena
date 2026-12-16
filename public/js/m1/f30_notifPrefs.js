(function (global) {
  const { TurfRegistry, TurfStore: S } = global;
  if (!TurfRegistry?.registerTab) {
    console.error('Notification Preferences requires TurfRegistry.registerTab.');
    return;
  }

  const categories = [
    ['split_payment', 'Split Payment', 'Payment requests and reminders from your team.'],
    ['rain_refund', 'Rain Refund', 'Refund updates for rain-affected bookings.'],
    ['match_kickoff', 'Match alerts', 'Kickoff reminders for your matches.']
  ];

  function render(container) {
    const token = S.getState().auth?.token;
    if (!token) {
      container.textContent = 'Sign in to manage notification preferences.';
      return;
    }
    container.innerHTML = `
      <section class="card">
        <div class="card-header">
          <h2 class="card-title">Notification Preferences</h2>
          <div class="field-row">
            <span class="badge badge-offpeak" data-count>Loading…</span>
            <button class="btn btn-ghost btn-sm" data-read disabled>Mark All Read</button>
          </div>
        </div>
        <form style="display:grid;gap:14px">
          ${categories.map(([key, title, description]) => `
            <label class="kpi-card" style="display:flex;align-items:center;justify-content:space-between;gap:16px;cursor:pointer">
              <span><strong>${title}</strong><br><span class="text-sm muted">${description}</span></span>
              <input type="checkbox" role="switch" name="${key}" disabled
                style="width:22px;height:22px;flex:none;accent-color:var(--emerald)">
            </label>`).join('')}
          <div class="field-row">
            <button class="btn btn-primary" type="submit" disabled>Save Preferences</button>
            <button class="btn btn-ghost" type="button" data-retry hidden>Retry</button>
          </div>
        </form>
        <p role="status" class="text-sm">Loading preferences…</p>
      </section>`;
    const form = container.querySelector('form');
    const count = container.querySelector('[data-count]');
    const mark = container.querySelector('[data-read]');
    const retry = form.querySelector('[data-retry]');
    const status = container.querySelector('[role="status"]');
    const current = () => form.isConnected && S.getState().auth?.token === token;
    let busy = false;
    let unread;

    async function update(method, body) {
      if (busy || !current()) return;
      busy = true;
      mark.disabled = true;
      retry.hidden = true;
      for (const field of form.elements) field.disabled = true;
      const readAll = method === 'PATCH';
      status.textContent = readAll ? 'Marking notifications as read…'
        : method === 'PUT' ? 'Saving preferences…' : 'Loading preferences…';
      try {
        const path = readAll ? 'notifications/read-all' : 'preferences';
        const response = await fetch('/api/m1/' + path, {
          method, headers: S.getAuthHeaders(), cache: 'no-store', body: JSON.stringify(body)
        });
        if (!response.headers.get('content-type')?.includes('application/json')) {
          throw new Error('Notification settings service unavailable.');
        }
        const data = await response.json();
        if (!current()) return;
        if (!response.ok) throw new Error(data.error || 'Could not update notification settings.');
        // Marking read must not discard unsaved toggle changes.
        if (!readAll) {
          for (const [key] of categories) form.elements[key].checked = data.preferences[key];
        }
        unread = data.unreadCount;
        count.textContent = unread + ' unread';
        status.textContent = readAll ? 'Notifications marked as read.'
          : method === 'PUT' ? 'Preferences saved.' : '';
      } catch (err) {
        if (!current()) return;
        status.textContent = err.message;
        if (unread === undefined) count.textContent = 'Unavailable';
        retry.hidden = false;
        retry.onclick = () => update(method, body);
      } finally {
        busy = false;
        mark.disabled = !unread;
        for (const field of form.elements) field.disabled = field !== retry && unread === undefined;
      }
    }

    form.onsubmit = event => {
      event.preventDefault();
      const preferences = Object.fromEntries(categories.map(([key]) => [key, form.elements[key].checked]));
      update('PUT', preferences);
    };
    form.onchange = () => { retry.hidden = true; status.textContent = 'Unsaved changes'; };
    mark.onclick = () => update('PATCH');
    update('GET');
  }

  TurfRegistry.registerTab({ id: 'm1-f30-preferences', label: 'Notification Preferences', render });
})(window);

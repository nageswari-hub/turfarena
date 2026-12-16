(function (global) {
  const { TurfRegistry, TurfStore: S } = global;
  if (!TurfRegistry?.registerTab) {
    console.error('Notifications requires TurfRegistry.registerTab.');
    return;
  }

  const categories = {
    split_payment: ['Split payment', 'badge-split'],
    rain_refund: ['Rain refund', 'badge-rain'],
    match_kickoff: ['Match kickoff', 'badge-tournament']
  };
  const timestamp = new Intl.DateTimeFormat('en-IN', {
    dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Kolkata'
  });

  function notificationCard(item) {
    const [label, badge] = categories[item.type] || ['Notification', 'badge-booked'];
    const card = document.createElement('article');
    card.className = 'kpi-card';
    card.style.overflowWrap = 'anywhere';
    card.innerHTML = `
      <div class="card-header">
        <div class="field-row">
          <span class="badge"></span>
          ${item.isRead ? '' : '<span class="badge badge-offpeak">Unread</span>'}
        </div>
        <time class="text-sm muted"></time>
      </div>
      <h3 class="card-title"></h3>
      <p style="white-space:pre-wrap;margin:6px 0 0"></p>`;
    const category = card.querySelector('.badge');
    category.classList.add(badge);
    category.textContent = label;
    const time = card.querySelector('time');
    time.dateTime = item.createdAt;
    time.textContent = timestamp.format(new Date(item.createdAt)) + ' IST';
    card.querySelector('h3').textContent = item.title;
    card.querySelector('p').textContent = item.message;
    if (!item.isRead) {
      card.style.borderLeft = '4px solid var(--emerald)';
      card.style.background = 'rgba(16,185,129,0.08)';
    }
    return card;
  }

  function render(container) {
    const token = S.getState().auth?.token;
    if (!token) {
      container.textContent = 'Sign in to view notifications.';
      return;
    }
    container.innerHTML = `
      <section class="card">
        <div class="card-header">
          <div class="field-row">
            <h2 class="card-title">Notifications</h2>
            <span class="badge badge-offpeak" data-unread hidden></span>
          </div>
          <button class="btn btn-ghost btn-sm">Refresh</button>
        </div>
        <p class="text-sm muted" role="status"></p>
        <div data-feed style="display:grid;gap:12px"></div>
      </section>`;
    const feed = container.querySelector('[data-feed]');
    const count = container.querySelector('[data-unread]');
    const status = container.querySelector('[role="status"]');
    const refresh = container.querySelector('button');
    const current = () => feed.isConnected && S.getState().auth?.token === token;

    async function load() {
      if (refresh.disabled || !current()) return;
      refresh.disabled = true;
      status.textContent = 'Loading notifications…';
      try {
        const response = await fetch('/api/m1/notifications', {
          headers: S.getAuthHeaders(), cache: 'no-store'
        });
        if (!response.headers.get('content-type')?.includes('application/json')) {
          throw new Error('Notification service unavailable.');
        }
        const data = await response.json();
        if (!current()) return;
        if (!response.ok) throw new Error(data.error || 'Could not load notifications.');
        feed.replaceChildren(...data.notifications.map(notificationCard));
        count.textContent = data.unreadCount + ' unread';
        count.hidden = false;
        status.textContent = data.notifications.length ? 'Newest first' : 'No notifications yet.';
      } catch (err) {
        if (current()) status.textContent = err.message + ' Try Refresh.';
      } finally {
        refresh.disabled = false;
      }
    }

    refresh.onclick = load;
    load();
  }

  TurfRegistry.registerTab({ id: 'm1-f29-notifications', label: 'Notifications', render });
})(window);

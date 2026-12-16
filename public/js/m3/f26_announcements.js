(function (global) {
  const S = global.TurfStore;
  const Registry = global.TurfRegistry;

  function renderAnnouncementsTab(container, helpers) {
    const state = S.getState();
    const trn = state.tournament || {};

    container.innerHTML = `
      <div class="card">
        <div class="card-header">
          <div>
            <h2 class="card-title">Tournament Announcements &amp; Captain Broadcast</h2>
            <p class="card-sub">${S.escapeHTML(trn.name || 'Tournament')} • Publish weather updates, schedule notices, and rule alerts.</p>
          </div>
          <button type="button" class="btn btn-ghost btn-sm" id="refreshAnnouncementsBtn">Refresh</button>
        </div>

        <form id="announcementForm" style="display:flex; flex-direction:column; gap:10px; margin-bottom:16px;">
          <div class="field-row">
            <div class="field" style="flex:2;">
              <label>Title</label>
              <input class="input" id="annTitleInput" placeholder="e.g. Pitch 2 Rain Delay" />
            </div>
            <div class="field" style="flex:1;">
              <label>Category</label>
              <select class="select" id="annCategorySelect">
                <option value="General announcement">General announcement</option>
                <option value="Weather update">Weather update</option>
                <option value="Match schedule notice">Match schedule notice</option>
                <option value="Tournament rule notice">Tournament rule notice</option>
                <option value="Important alert">Important alert</option>
              </select>
            </div>
          </div>
          <div class="field">
            <label>Message</label>
            <textarea class="input" rows="2" id="annMessageInput" placeholder="Broadcast details for captains and participants..."></textarea>
          </div>
          <div>
            <button type="submit" class="btn btn-primary btn-sm" id="publishAnnBtn">Publish Announcement</button>
          </div>
        </form>

        <div id="announcementsFeedWrap" class="text-sm muted">Loading announcements...</div>
      </div>
    `;

    const feedWrap = container.querySelector('#announcementsFeedWrap');

    async function loadAnnouncements() {
      feedWrap.innerHTML = '<div class="text-sm muted">Loading announcements...</div>';
      try {
        const headers = typeof S.getAuthHeaders === 'function' ? S.getAuthHeaders() : {};
        const query = trn.id ? `?tournamentId=${encodeURIComponent(trn.id)}` : '';
        const res = await fetch(`/api/m3/announcements${query}`, { headers });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Failed to load announcements.');

        const list = data.announcements || [];
        if (!list.length) {
          feedWrap.innerHTML = '<div class="text-sm muted" style="padding:8px 0;">No announcements published yet.</div>';
          return;
        }

        feedWrap.innerHTML = `
          <div style="display:flex; flex-direction:column; gap:8px;">
            ${list
              .map((a) => {
                const isAlert = a.category === 'Important alert' || a.category === 'Weather update';
                return `
                  <div class="card" style="background:var(--bg-elevated); padding:10px 12px; border-left:3px solid ${isAlert ? 'var(--danger, #ef4444)' : 'var(--accent, #10b981)'};">
                    <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:6px; margin-bottom:4px;">
                      <strong>${S.escapeHTML(a.title)}</strong>
                      <span class="badge ${isAlert ? 'badge-live' : 'badge-offpeak'}">${S.escapeHTML(a.category)}</span>
                    </div>
                    <div class="text-sm" style="margin-bottom:4px;">${S.escapeHTML(a.message)}</div>
                    <div class="text-sm muted">${a.createdAt ? new Date(a.createdAt).toLocaleString() : ''}</div>
                  </div>`;
              })
              .join('')}
          </div>
        `;
      } catch (err) {
        feedWrap.innerHTML = `<span class="badge badge-live">${S.escapeHTML(err.message || 'Error loading announcements.')}</span>`;
      }
    }

    container.querySelector('#announcementForm')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const title = container.querySelector('#annTitleInput')?.value?.trim();
      const message = container.querySelector('#annMessageInput')?.value?.trim();
      const category = container.querySelector('#annCategorySelect')?.value;
      if (!title || !message) {
        if (helpers?.toast) helpers.toast('Title and message are required.', 'error');
        return;
      }

      const btn = container.querySelector('#publishAnnBtn');
      if (btn) btn.disabled = true;
      try {
        const headers = {
          'Content-Type': 'application/json',
          ...(typeof S.getAuthHeaders === 'function' ? S.getAuthHeaders() : {})
        };
        const res = await fetch('/api/m3/announcements', {
          method: 'POST',
          headers,
          body: JSON.stringify({ title, message, category, tournamentId: trn.id })
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Failed to publish announcement.');

        container.querySelector('#annTitleInput').value = '';
        container.querySelector('#annMessageInput').value = '';
        if (helpers?.toast) helpers.toast('Announcement published!');
        loadAnnouncements();
      } catch (err) {
        if (helpers?.toast) helpers.toast(err.message || 'Failed to publish announcement.', 'error');
      } finally {
        if (btn) btn.disabled = false;
      }
    });

    container.querySelector('#refreshAnnouncementsBtn')?.addEventListener('click', loadAnnouncements);
    loadAnnouncements();
  }

  if (Registry && typeof Registry.registerTab === 'function') {
    Registry.registerTab('admin', {
      id: 'm3-f26-announcements',
      label: 'Announcements',
      render: renderAnnouncementsTab
    });
  }
})(window);

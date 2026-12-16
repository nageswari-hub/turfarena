(function (global) {
  const S = global.TurfStore;
  const Registry = global.TurfRegistry;

  function renderRainRescheduler(container, helpers) {
    const state = S.getState();
    const trn = state.tournament || {};
    const overrides = state.slotOverrides || {};
    const impacted = (trn.matches || []).filter((m) => {
      const ov = overrides[`${m.turfId}_${m.date}_${m.hour}`];
      return m.status !== 'completed' && (ov?.status === 'rain_affected' || ov?.status === 'closed');
    });

    container.innerHTML = `
      <div class="card">
        <div class="card-header">
          <div>
            <h2 class="card-title">Rain-Out Match Reschedule Console</h2>
            <p class="card-sub">${S.escapeHTML(trn.name || 'Tournament')} • Detect rain-impacted matches and shift them to available dry turf hours.</p>
          </div>
          <button type="button" class="btn btn-primary btn-sm" id="runRainRescheduleBtn">Auto-Reschedule Rained Matches</button>
        </div>

        ${
          impacted.length === 0
            ? '<div class="text-sm muted" style="padding:8px 0;">No rain-impacted matches detected in current local state. Click Auto-Reschedule to check server overrides.</div>'
            : `<div style="display:flex; flex-direction:column; gap:8px; margin-bottom:12px;">
                ${impacted
                  .map(
                    (m) => `
                  <div class="card" style="background:var(--bg-elevated); padding:10px 12px; display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px;">
                    <div>
                      <strong>${S.escapeHTML(m.teamA)} vs ${S.escapeHTML(m.teamB)}</strong>
                      <div class="text-sm muted">${S.escapeHTML(m.date)} • ${m.hour}:00</div>
                    </div>
                    <span class="badge badge-live">Rain Impacted</span>
                  </div>`
                  )
                  .join('')}
              </div>`
        }
        <div id="rainRescheduleResult" class="text-sm"></div>
      </div>
    `;

    const btn = container.querySelector('#runRainRescheduleBtn');
    const resultEl = container.querySelector('#rainRescheduleResult');

    btn?.addEventListener('click', async () => {
      btn.disabled = true;
      btn.textContent = 'Rescheduling...';
      try {
        const headers = {
          'Content-Type': 'application/json',
          ...(typeof S.getAuthHeaders === 'function' ? S.getAuthHeaders() : {})
        };
        const res = await fetch('/api/m3/matches/reschedule-rained', {
          method: 'POST',
          headers,
          body: JSON.stringify({})
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Failed to reschedule.');

        const reschedHtml = (data.rescheduled || [])
          .map(
            (r) =>
              `<div class="badge badge-offpeak" style="display:block; margin-bottom:4px;">${S.escapeHTML(r.teams)}: ${r.original.hour}:00 → ${r.updated.hour}:00</div>`
          )
          .join('');
        const unresHtml = (data.unresolved || [])
          .map(
            (u) =>
              `<div class="badge badge-live" style="display:block; margin-bottom:4px;">${S.escapeHTML(u.teams)}: ${S.escapeHTML(u.reason)}</div>`
          )
          .join('');

        resultEl.innerHTML =
          reschedHtml || unresHtml
            ? `${reschedHtml}${unresHtml}`
            : '<div class="muted">No rain-impacted matches required rescheduling.</div>';

        if (helpers?.toast) helpers.toast(`Rescheduled ${data.rescheduled?.length || 0} match(es).`);
      } catch (err) {
        resultEl.innerHTML = `<span class="badge badge-live">${S.escapeHTML(err.message || 'Reschedule failed.')}</span>`;
        if (helpers?.toast) helpers.toast(err.message || 'Reschedule failed.', 'error');
      } finally {
        btn.disabled = false;
        btn.textContent = 'Auto-Reschedule Rained Matches';
      }
    });
  }

  if (Registry && typeof Registry.registerTab === 'function') {
    Registry.registerTab('admin', {
      id: 'm3-f23-rain-reschedule',
      label: 'Rain Rescheduler',
      render: renderRainRescheduler
    });
  }
})(window);

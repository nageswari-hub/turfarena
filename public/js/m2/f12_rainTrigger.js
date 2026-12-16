(function (global) {
  const S = global.TurfStore;
  const Registry = global.TurfRegistry;

  let previewResult = null;

  function renderRainTriggerTab(container, helpers) {
    const state = S.getState();
    const turfs = state.turfs || [];
    const opHours = S.getOperatingHours();
    let turfId = state.selectedTurfId || turfs[0]?.id || 'turf-a';
    let date = state.selectedDate || S.todayISO(0);
    let startHour = 17;
    let endHour = 20;

    function draw() {
      const previewList = previewResult?.bookings?.length
        ? previewResult.bookings
            .map(
              (b) => `
              <li><strong>${S.escapeHTML(b.id)}</strong> (${S.escapeHTML(b.teamName)}) — ${S.formatHour(b.hour)} • Refund: <strong>${S.formatINR(b.refundAmount)}</strong></li>`
            )
            .join('')
        : '<li class="muted">No active bookings impacted in this window.</li>';

      container.innerHTML = `
        <div class="grid-2">
          <div class="card">
            <div class="card-header">
              <div>
                <h2 class="card-title">One-Click Rain Disruption Window</h2>
                <p class="card-sub">Preview impacted bookings before blocking slots and issuing bulk rain refunds.</p>
              </div>
            </div>
            <form id="rainTriggerForm" style="display:flex; flex-direction:column; gap:10px;">
              <div class="field">
                <label for="rtTurf">Pitch</label>
                <select class="select" id="rtTurf">
                  ${turfs.map((t) => `<option value="${S.escapeHTML(t.id)}" ${t.id === turfId ? 'selected' : ''}>${S.escapeHTML(t.name)}</option>`).join('')}
                </select>
              </div>
              <div class="field">
                <label for="rtDate">Date</label>
                <input class="input" type="date" id="rtDate" value="${S.escapeHTML(date)}" required />
              </div>
              <div style="display:grid; grid-template-columns:1fr 1fr; gap:10px;">
                <div class="field">
                  <label for="rtStart">From Hour</label>
                  <select class="select" id="rtStart">
                    ${opHours.map((h) => `<option value="${h}" ${h === startHour ? 'selected' : ''}>${S.formatHour(h)}</option>`).join('')}
                  </select>
                </div>
                <div class="field">
                  <label for="rtEnd">To Hour</label>
                  <select class="select" id="rtEnd">
                    ${opHours.map((h) => `<option value="${h}" ${h === endHour ? 'selected' : ''}>${S.formatHour(h)}</option>`).join('')}
                  </select>
                </div>
              </div>
              <div class="field">
                <label for="rtReason">Weather Note</label>
                <input class="input" type="text" id="rtReason" value="Heavy rain / waterlogged pitch" maxlength="140" />
              </div>
              <div id="rtError" class="text-sm" style="color:var(--rose); display:none;"></div>
              <div style="display:flex; gap:8px;">
                <button type="button" class="btn btn-ghost" id="rtPreviewBtn" style="flex:1;">Preview Impact</button>
                <button type="submit" class="btn btn-primary" id="rtTriggerBtn" style="flex:1;">Trigger Rain Refund</button>
              </div>
            </form>
          </div>

          <div class="card">
            <div class="card-header">
              <div>
                <h2 class="card-title">Impact Preview</h2>
                <p class="card-sub">Policy: <strong>${S.escapeHTML(previewResult?.policy || state.rules?.rainPolicy || 'wallet_100')}</strong></p>
              </div>
            </div>
            ${
              previewResult
                ? `<div style="display:flex; flex-direction:column; gap:10px;">
                    <div style="display:grid; grid-template-columns:1fr 1fr; gap:10px;">
                      <div style="padding:12px; border:1px solid var(--border); border-radius:10px;">
                        <div class="text-sm muted">Affected Bookings</div>
                        <div style="font-size:22px; font-weight:700; color:var(--amber);">${previewResult.impactedCount}</div>
                      </div>
                      <div style="padding:12px; border:1px solid var(--border); border-radius:10px;">
                        <div class="text-sm muted">Total Refund Liability</div>
                        <div style="font-size:22px; font-weight:700; color:var(--rose);">${S.formatINR(previewResult.totalRefundAmount)}</div>
                      </div>
                    </div>
                    <ul class="text-sm" style="padding-left:18px; margin:0;">${previewList}</ul>
                  </div>`
                : '<div class="text-sm muted">Click <strong>Preview Impact</strong> to see affected bookings before triggering refunds.</div>'
            }
          </div>
        </div>
      `;

      const errEl = container.querySelector('#rtError');
      const readInputs = () => {
        turfId = container.querySelector('#rtTurf').value;
        date = container.querySelector('#rtDate').value;
        startHour = Number(container.querySelector('#rtStart').value);
        endHour = Number(container.querySelector('#rtEnd').value);
        return { turfId, date, startHour, endHour, reason: container.querySelector('#rtReason').value.trim() };
      };

      const latest = S.getState();
      const apiOnline = S.isApiConnected && S.isApiConnected() && latest.auth?.token;

      container.querySelector('#rtPreviewBtn')?.addEventListener('click', async () => {
        errEl.style.display = 'none';
        const payload = readInputs();
        if (payload.endHour < payload.startHour) {
          errEl.textContent = 'To Hour must be on or after From Hour.';
          errEl.style.display = 'block';
          return;
        }
        try {
          if (apiOnline) {
            const res = await fetch('/api/m2/rain-window/preview', {
              method: 'POST',
              headers: S.getAuthHeaders(),
              body: JSON.stringify(payload)
            });
            const data = await res.json();
            if (!res.ok) throw new Error(data.error || 'Preview failed.');
            previewResult = data;
          } else {
            const impacted = (latest.bookings || []).filter(
              (b) =>
                b.turfId === payload.turfId &&
                b.date === payload.date &&
                Number(b.hour) >= payload.startHour &&
                Number(b.hour) <= payload.endHour &&
                (b.status === 'confirmed' || b.status === 'split_pending')
            );
            previewResult = {
              policy: latest.rules?.rainPolicy || 'wallet_100',
              impactedCount: impacted.length,
              totalRefundAmount: impacted.reduce(
                (s, b) => s + (b.teammates || []).filter((t) => t.paid).reduce((a, t) => a + Number(t.amount || 0), 0),
                0
              ),
              bookings: impacted.map((b) => ({
                id: b.id,
                hour: b.hour,
                teamName: b.teamName,
                refundAmount: (b.teammates || []).filter((t) => t.paid).reduce((a, t) => a + Number(t.amount || 0), 0)
              }))
            };
          }
          draw();
        } catch (err) {
          errEl.textContent = err.message;
          errEl.style.display = 'block';
        }
      });

      container.querySelector('#rainTriggerForm')?.addEventListener('submit', async (e) => {
        e.preventDefault();
        errEl.style.display = 'none';
        const payload = readInputs();
        if (payload.endHour < payload.startHour) {
          errEl.textContent = 'To Hour must be on or after From Hour.';
          errEl.style.display = 'block';
          return;
        }
        try {
          let refundedCount = 0;
          if (apiOnline) {
            const res = await fetch('/api/m2/rain-window/trigger', {
              method: 'POST',
              headers: S.getAuthHeaders(),
              body: JSON.stringify(payload)
            });
            const data = await res.json();
            if (!res.ok) throw new Error(data.error || 'Rain trigger failed.');
            refundedCount = data.refundedCount || 0;
          } else {
            refundedCount = S.declareRainWindow(payload.turfId, payload.date, payload.startHour, payload.endHour);
          }
          previewResult = null;
          helpers?.toast?.(`Rain disruption logged. ${refundedCount} booking(s) refunded.`, 'warn');
          draw();
        } catch (err) {
          errEl.textContent = err.message;
          errEl.style.display = 'block';
          helpers?.toast?.(err.message, 'error');
        }
      });
    }

    draw();
  }

  if (Registry && typeof Registry.registerTab === 'function') {
    Registry.registerTab('owner', {
      id: 'm2-f12-rain-trigger',
      label: 'Rain Trigger',
      render: renderRainTriggerTab
    });
  }
})(window);

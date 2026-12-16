(function (global) {
  const S = global.TurfStore;
  const Registry = global.TurfRegistry;

  function renderMaintenanceTab(container, helpers) {
    const state = S.getState();
    const turfs = state.turfs || [];
    let selectedTurfId = state.selectedTurfId || turfs[0]?.id || 'turf-a';
    let selectedDate = state.selectedDate || S.todayISO(0);
    let selectedHour = 14;

    function draw() {
      const latest = S.getState();
      const blocks = Object.entries(latest.slotOverrides || {})
        .filter(([, v]) => v.status === 'maintenance')
        .map(([key, v]) => {
          const parts = key.split('_');
          return { key, turfId: parts[0], date: parts[1], hour: Number(parts[2]), note: v.note || 'Maintenance block' };
        })
        .sort((a, b) => `${a.date}_${a.hour}`.localeCompare(`${b.date}_${b.hour}`));

      const blockRows = blocks.length
        ? blocks
            .map((b) => {
              const turfName = S.getTurf(b.turfId)?.name || b.turfId;
              return `
                <tr>
                  <td><strong>${S.escapeHTML(turfName)}</strong></td>
                  <td>${S.escapeHTML(b.date)} • ${S.formatHour(b.hour)}</td>
                  <td>${S.escapeHTML(b.note)}</td>
                  <td><button type="button" class="btn btn-ghost btn-sm" data-clear-maint="${S.escapeHTML(b.key)}">Reopen Slot</button></td>
                </tr>`;
            })
            .join('')
        : '<tr><td colspan="4" class="text-sm muted">No single-slot maintenance blocks active.</td></tr>';

      container.innerHTML = `
        <div class="grid-2">
          <div class="card">
            <div class="card-header">
              <div>
                <h2 class="card-title">Maintenance Block</h2>
                <p class="card-sub">Block a single pitch hour for turf brushing, lighting or repairs with a reason note.</p>
              </div>
            </div>
            <form id="maintBlockForm" style="display:flex; flex-direction:column; gap:10px;">
              <div class="field">
                <label for="maintTurf">Pitch</label>
                <select class="select" id="maintTurf">
                  ${turfs.map((t) => `<option value="${S.escapeHTML(t.id)}" ${t.id === selectedTurfId ? 'selected' : ''}>${S.escapeHTML(t.name)}</option>`).join('')}
                </select>
              </div>
              <div style="display:grid; grid-template-columns:1fr 1fr; gap:10px;">
                <div class="field">
                  <label for="maintDate">Date</label>
                  <input class="input" type="date" id="maintDate" value="${S.escapeHTML(selectedDate)}" required />
                </div>
                <div class="field">
                  <label for="maintHour">Hour</label>
                  <select class="select" id="maintHour">
                    ${S.getOperatingHours().map((h) => `<option value="${h}" ${h === selectedHour ? 'selected' : ''}>${S.formatHour(h)}</option>`).join('')}
                  </select>
                </div>
              </div>
              <div class="field">
                <label for="maintNote">Maintenance Reason Note</label>
                <input class="input" type="text" id="maintNote" maxlength="140" placeholder="e.g. Floodlight ballast replacement" required />
              </div>
              <label style="display:inline-flex; align-items:center; gap:8px; font-size:13px; cursor:pointer;">
                <input type="checkbox" id="maintForce" />
                <span>Force block even if slot has an active booking</span>
              </label>
              <div id="maintFormError" class="text-sm" style="color:var(--rose); display:none;"></div>
              <button type="submit" class="btn btn-primary" id="maintSubmitBtn">Block Slot for Maintenance</button>
            </form>
          </div>

          <div class="card">
            <div class="card-header">
              <div>
                <h2 class="card-title">Active Maintenance Blocks (${blocks.length})</h2>
                <p class="card-sub">Blocked hours show custom maintenance notes across slot grids.</p>
              </div>
            </div>
            <div style="overflow-x:auto;">
              <table style="width:100%; border-collapse:collapse; font-size:13px;">
                <thead>
                  <tr style="text-align:left; border-bottom:1px solid var(--border);">
                    <th style="padding:8px 6px;">Pitch</th>
                    <th style="padding:8px 6px;">Slot</th>
                    <th style="padding:8px 6px;">Reason Note</th>
                    <th style="padding:8px 6px;">Action</th>
                  </tr>
                </thead>
                <tbody>${blockRows}</tbody>
              </table>
            </div>
          </div>
        </div>
      `;

      const errEl = container.querySelector('#maintFormError');
      container.querySelector('#maintBlockForm')?.addEventListener('submit', async (e) => {
        e.preventDefault();
        errEl.style.display = 'none';
        selectedTurfId = container.querySelector('#maintTurf').value;
        selectedDate = container.querySelector('#maintDate').value;
        selectedHour = Number(container.querySelector('#maintHour').value);
        const note = container.querySelector('#maintNote').value.trim();
        const force = container.querySelector('#maintForce').checked;

        if (!note) {
          errEl.textContent = 'Enter a maintenance reason note.';
          errEl.style.display = 'block';
          return;
        }

        const apiOnline = S.isApiConnected && S.isApiConnected() && latest.auth?.token;
        try {
          if (apiOnline) {
            const res = await fetch('/api/m2/maintenance/slot', {
              method: 'POST',
              headers: S.getAuthHeaders(),
              body: JSON.stringify({ turfId: selectedTurfId, date: selectedDate, hour: selectedHour, note, force })
            });
            const data = await res.json();
            if (!res.ok) throw new Error(data.error || 'Failed to block slot.');
          }
          latest.slotOverrides[`${selectedTurfId}_${selectedDate}_${selectedHour}`] = { status: 'maintenance', note };
          helpers?.toast?.('Maintenance block saved with reason note.');
          draw();
        } catch (err) {
          errEl.textContent = err.message;
          errEl.style.display = 'block';
          helpers?.toast?.(err.message, 'error');
        }
      });

      container.querySelectorAll('[data-clear-maint]').forEach((btn) => {
        btn.addEventListener('click', async () => {
          const [turfId, date, hourStr] = btn.dataset.clearMaint.split('_');
          const hour = Number(hourStr);
          const apiOnline = S.isApiConnected && S.isApiConnected() && latest.auth?.token;
          try {
            if (apiOnline) {
              const res = await fetch('/api/m2/maintenance/slot', {
                method: 'POST',
                headers: S.getAuthHeaders(),
                body: JSON.stringify({ turfId, date, hour, mode: 'clear' })
              });
              const data = await res.json();
              if (!res.ok) throw new Error(data.error || 'Failed to reopen slot.');
            }
            delete latest.slotOverrides[btn.dataset.clearMaint];
            helpers?.toast?.('Maintenance block cleared.');
            draw();
          } catch (err) {
            helpers?.toast?.(err.message, 'error');
          }
        });
      });
    }

    draw();
  }

  if (Registry && typeof Registry.registerTab === 'function') {
    Registry.registerTab('owner', {
      id: 'm2-f06-maintenance',
      label: 'Maintenance Block',
      render: renderMaintenanceTab
    });
  }
})(window);

(function (global) {
  const S = global.TurfStore;
  const Registry = global.TurfRegistry;

  let localRule = {
    enabled: true,
    saturdayPct: 15,
    sundayPct: 20,
    holidayPct: 25,
    holidays: []
  };

  function getNextWeekdayISO(targetDay) {
    const d = new Date();
    const diff = (targetDay - d.getDay() + 7) % 7 || 7;
    d.setDate(d.getDate() + diff);
    return d.toISOString().slice(0, 10);
  }

  function computeLocalPreview(turf, date, hour, rule) {
    const base = S.getSlotPrice(turf, hour);
    let pct = 0;
    let label = 'Weekday (0%)';
    if (rule.enabled) {
      const holiday = (rule.holidays || []).find((h) => h.date === date);
      const day = new Date(`${date}T00:00:00Z`).getUTCDay();
      if (holiday) {
        pct = Number(rule.holidayPct || 0);
        label = `${holiday.label} (+${pct}%)`;
      } else if (day === 6) {
        pct = Number(rule.saturdayPct || 0);
        label = `Saturday (+${pct}%)`;
      } else if (day === 0) {
        pct = Number(rule.sundayPct || 0);
        label = `Sunday (+${pct}%)`;
      }
    }
    const surcharge = Math.round((base * pct) / 100);
    return { base, pct, surcharge, total: base + surcharge, label };
  }

  async function renderSurgePanel(container, helpers) {
    const state = S.getState();
    const turfs = state.turfs || [];
    let previewDate = getNextWeekdayISO(6);
    let previewTurfId = turfs[0]?.id || 'turf-a';
    let previewHour = 19;

    container.innerHTML = '<div class="card"><div class="text-sm muted">Loading surge pricing rules...</div></div>';

    try {
      if (S.isApiConnected && S.isApiConnected() && state.auth?.token) {
        const res = await fetch('/api/m2/surge-rules', { headers: S.getAuthHeaders() });
        if (res.ok) {
          const data = await res.json();
          if (data.rule) localRule = data.rule;
        }
      }
    } catch (e) {
      // Fall back to local rule state
    }

    function draw() {
      const activeTurf = turfs.find((t) => t.id === previewTurfId) || turfs[0];
      const quote = activeTurf ? computeLocalPreview(activeTurf, previewDate, previewHour, localRule) : null;

      const holidayRows = (localRule.holidays || []).length
        ? localRule.holidays
            .map(
              (h, idx) => `
              <div style="display:flex; justify-content:space-between; align-items:center; padding:8px 10px; border:1px solid var(--border); border-radius:8px; margin-bottom:6px;">
                <div>
                  <strong>${S.escapeHTML(h.date)}</strong>
                  <span class="text-sm muted" style="margin-left:8px;">${S.escapeHTML(h.label || 'Public Holiday')}</span>
                </div>
                <button type="button" class="btn btn-ghost btn-sm" data-remove-holiday="${idx}">Remove</button>
              </div>`
            )
            .join('')
        : '<div class="text-sm muted">No holiday dates configured yet.</div>';

      container.innerHTML = `
        <div class="grid-2">
          <div class="card">
            <div class="card-header">
              <div>
                <h2 class="card-title">Weekend &amp; Holiday Surge Rules</h2>
                <p class="card-sub">Automatically apply percentage surge on Saturday, Sunday &amp; custom holidays.</p>
              </div>
              <label style="display:inline-flex; align-items:center; gap:6px; font-size:13px; cursor:pointer;">
                <input type="checkbox" id="surgeEnabled" ${localRule.enabled ? 'checked' : ''} />
                <span>Enabled</span>
              </label>
            </div>

            <form id="surgeRuleForm" style="display:flex; flex-direction:column; gap:12px;">
              <div style="display:grid; grid-template-columns:repeat(3, 1fr); gap:10px;">
                <div class="field">
                  <label for="satPct">Saturday Surge %</label>
                  <input class="input" type="number" id="satPct" min="0" max="100" value="${Number(localRule.saturdayPct)}" required />
                </div>
                <div class="field">
                  <label for="sunPct">Sunday Surge %</label>
                  <input class="input" type="number" id="sunPct" min="0" max="100" value="${Number(localRule.sundayPct)}" required />
                </div>
                <div class="field">
                  <label for="holPct">Holiday Surge %</label>
                  <input class="input" type="number" id="holPct" min="0" max="100" value="${Number(localRule.holidayPct)}" required />
                </div>
              </div>

              <div style="border-top:1px solid var(--border); padding-top:10px;">
                <div class="text-sm" style="font-weight:600; margin-bottom:8px;">Add Holiday Date</div>
                <div style="display:flex; gap:8px; flex-wrap:wrap;">
                  <input class="input" type="date" id="holidayDateInput" style="flex:1; min-width:140px;" />
                  <input class="input" type="text" id="holidayLabelInput" placeholder="e.g. Republic Day" maxlength="60" style="flex:1; min-width:140px;" />
                  <button type="button" class="btn btn-ghost" id="addHolidayBtn">Add Date</button>
                </div>
              </div>

              <div>${holidayRows}</div>

              <div id="surgeFormError" class="text-sm" style="color:var(--rose); display:none;"></div>
              <button type="submit" class="btn btn-primary" id="saveSurgeBtn">Save Surge Rules</button>
            </form>
          </div>

          <div class="card">
            <div class="card-header">
              <div>
                <h2 class="card-title">Live Surge Quote Preview</h2>
                <p class="card-sub">Verify Saturday / Sunday / Holiday slot totals without altering base turf rates.</p>
              </div>
            </div>

            <div style="display:flex; flex-direction:column; gap:10px;">
              <div class="field">
                <label for="surgePreviewTurf">Pitch</label>
                <select class="select" id="surgePreviewTurf">
                  ${turfs.map((t) => `<option value="${S.escapeHTML(t.id)}" ${t.id === previewTurfId ? 'selected' : ''}>${S.escapeHTML(t.name)}</option>`).join('')}
                </select>
              </div>
              <div style="display:grid; grid-template-columns:1fr 1fr; gap:10px;">
                <div class="field">
                  <label for="surgePreviewDate">Date</label>
                  <input class="input" type="date" id="surgePreviewDate" value="${S.escapeHTML(previewDate)}" />
                </div>
                <div class="field">
                  <label for="surgePreviewHour">Slot Hour</label>
                  <select class="select" id="surgePreviewHour">
                    ${S.getOperatingHours().map((h) => `<option value="${h}" ${h === previewHour ? 'selected' : ''}>${S.formatHour(h)}</option>`).join('')}
                  </select>
                </div>
              </div>

              ${
                quote
                  ? `<div style="padding:14px; border:1px solid var(--border); border-radius:10px; background:rgba(15,23,42,0.4);">
                      <div class="text-sm muted">Rule Applied: <strong>${S.escapeHTML(quote.label)}</strong></div>
                      <div style="display:flex; justify-content:space-between; margin-top:8px;">
                        <span>Base Slot Price</span>
                        <strong>${S.formatINR(quote.base)}</strong>
                      </div>
                      <div style="display:flex; justify-content:space-between; margin-top:4px;">
                        <span>Surge Surcharge (+${quote.pct}%)</span>
                        <strong style="color:var(--amber);">+${S.formatINR(quote.surcharge)}</strong>
                      </div>
                      <div style="display:flex; justify-content:space-between; margin-top:8px; padding-top:8px; border-top:1px solid var(--border); font-size:16px;">
                        <span>Final Quoted Rate</span>
                        <strong style="color:var(--emerald);">${S.formatINR(quote.total)}</strong>
                      </div>
                    </div>`
                  : ''
              }
            </div>
          </div>
        </div>
      `;

      const errEl = container.querySelector('#surgeFormError');
      const syncInputs = () => {
        localRule.enabled = container.querySelector('#surgeEnabled').checked;
        localRule.saturdayPct = Number(container.querySelector('#satPct').value || 0);
        localRule.sundayPct = Number(container.querySelector('#sunPct').value || 0);
        localRule.holidayPct = Number(container.querySelector('#holPct').value || 0);
      };

      ['#surgeEnabled', '#satPct', '#sunPct', '#holPct'].forEach((sel) => {
        container.querySelector(sel)?.addEventListener('change', () => {
          syncInputs();
          draw();
        });
      });

      container.querySelector('#addHolidayBtn')?.addEventListener('click', () => {
        syncInputs();
        const dateVal = container.querySelector('#holidayDateInput').value;
        const labelVal = container.querySelector('#holidayLabelInput').value.trim() || 'Public Holiday';
        if (!dateVal) {
          errEl.textContent = 'Select a holiday date first.';
          errEl.style.display = 'block';
          return;
        }
        if (!localRule.holidays.some((h) => h.date === dateVal)) {
          localRule.holidays.push({ date: dateVal, label: labelVal });
          localRule.holidays.sort((a, b) => a.date.localeCompare(b.date));
        }
        draw();
      });

      container.querySelectorAll('[data-remove-holiday]').forEach((btn) => {
        btn.addEventListener('click', () => {
          syncInputs();
          localRule.holidays.splice(Number(btn.dataset.removeHoliday), 1);
          draw();
        });
      });

      container.querySelector('#surgePreviewTurf')?.addEventListener('change', (e) => {
        previewTurfId = e.target.value;
        draw();
      });
      container.querySelector('#surgePreviewDate')?.addEventListener('change', (e) => {
        previewDate = e.target.value;
        draw();
      });
      container.querySelector('#surgePreviewHour')?.addEventListener('change', (e) => {
        previewHour = Number(e.target.value);
        draw();
      });

      container.querySelector('#surgeRuleForm')?.addEventListener('submit', async (e) => {
        e.preventDefault();
        syncInputs();
        errEl.style.display = 'none';

        if ([localRule.saturdayPct, localRule.sundayPct, localRule.holidayPct].some((v) => !Number.isFinite(v) || v < 0 || v > 100)) {
          errEl.textContent = 'Surge percentages must be between 0 and 100.';
          errEl.style.display = 'block';
          return;
        }

        const btn = container.querySelector('#saveSurgeBtn');
        btn.disabled = true;
        try {
          if (S.isApiConnected && S.isApiConnected() && state.auth?.token) {
            const res = await fetch('/api/m2/surge-rules', {
              method: 'PUT',
              headers: S.getAuthHeaders(),
              body: JSON.stringify(localRule)
            });
            const data = await res.json();
            if (!res.ok) throw new Error(data.error || 'Failed to save surge rules.');
            if (data.rule) localRule = data.rule;
          }
          helpers?.toast?.('Weekend & holiday surge rules saved.');
          draw();
        } catch (err) {
          errEl.textContent = err.message;
          errEl.style.display = 'block';
          helpers?.toast?.(err.message, 'error');
        } finally {
          btn.disabled = false;
        }
      });
    }

    draw();
  }

  if (Registry && typeof Registry.registerTab === 'function') {
    Registry.registerTab('owner', {
      id: 'm2-f04-surge',
      label: 'Surge Pricing',
      render: renderSurgePanel
    });
  }
})(window);

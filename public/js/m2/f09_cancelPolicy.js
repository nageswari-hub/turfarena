(function (global) {
  const S = global.TurfStore;
  const Registry = global.TurfRegistry;

  function renderCancelPolicyTab(container, helpers) {
    const state = S.getState();
    let draft = {
      fullRefundHours: Number(state.rules?.fullRefundHours ?? 24),
      partialRefundHours: Number(state.rules?.partialRefundHours ?? 6),
      partialRefundPercent: Number(state.rules?.partialRefundPercent ?? 50)
    };

    function draw() {
      const maxSpan = Math.max(draft.fullRefundHours + 12, 36);
      const fullWidthPct = Math.max(10, Math.round(((maxSpan - draft.fullRefundHours) / maxSpan) * 100));
      const partialWidthPct = Math.max(5, Math.round((Math.max(0, draft.fullRefundHours - draft.partialRefundHours) / maxSpan) * 100));
      const noRefundWidthPct = Math.max(5, 100 - fullWidthPct - partialWidthPct);
      const invalidCutoff = draft.fullRefundHours <= draft.partialRefundHours;

      container.innerHTML = `
        <div class="card">
          <div class="card-header">
            <div>
              <h2 class="card-title">Cancellation Tier Policy Timeline</h2>
              <p class="card-sub">Configure refund cutoffs before kickoff; invalid overlap cutoffs are blocked inline.</p>
            </div>
          </div>

          <div style="margin-bottom:18px; padding:14px; border:1px solid var(--border); border-radius:10px;">
            <div class="text-sm" style="font-weight:600; margin-bottom:10px;">Refund Zone Visual Bar (Time Until Kickoff →)</div>
            <div style="display:flex; height:32px; border-radius:8px; overflow:hidden; font-size:12px; font-weight:700;">
              <div style="width:${fullWidthPct}%; background:rgba(16,185,129,0.35); color:#a7f3d0; display:flex; align-items:center; justify-content:center;">
                100% Refund (&ge;${draft.fullRefundHours}h)
              </div>
              <div style="width:${partialWidthPct}%; background:rgba(245,158,11,0.35); color:#fde68a; display:flex; align-items:center; justify-content:center;">
                ${draft.partialRefundPercent}% (${draft.partialRefundHours}–${draft.fullRefundHours}h)
              </div>
              <div style="width:${noRefundWidthPct}%; background:rgba(244,63,94,0.35); color:#fecdd3; display:flex; align-items:center; justify-content:center;">
                0% (&lt;${draft.partialRefundHours}h)
              </div>
            </div>
            <div style="display:flex; justify-content:space-between; margin-top:6px;" class="text-sm muted">
              <span>Early Cancel (${maxSpan}h+ out)</span>
              <span>Full Cutoff (${draft.fullRefundHours}h)</span>
              <span>Partial Cutoff (${draft.partialRefundHours}h)</span>
              <span>Kickoff (0h)</span>
            </div>
          </div>

          <form id="cancelPolicyForm" style="display:flex; flex-direction:column; gap:12px;">
            <div style="display:grid; grid-template-columns:repeat(3, 1fr); gap:12px;">
              <div class="field">
                <label for="cpFullHours">100% Refund Cutoff (hours before kickoff)</label>
                <input class="input" type="number" id="cpFullHours" min="1" max="168" value="${draft.fullRefundHours}" required />
              </div>
              <div class="field">
                <label for="cpPartialHours">Partial Refund Cutoff (hours before kickoff)</label>
                <input class="input" type="number" id="cpPartialHours" min="0" max="168" value="${draft.partialRefundHours}" required />
              </div>
              <div class="field">
                <label for="cpPartialPct">Partial Refund % (0–100)</label>
                <input class="input" type="number" id="cpPartialPct" min="0" max="100" value="${draft.partialRefundPercent}" required />
              </div>
            </div>

            <div id="cpError" class="text-sm" style="color:var(--rose); display:${invalidCutoff ? 'block' : 'none'};">
              ${invalidCutoff ? 'Full refund hours must be strictly greater than partial refund hours.' : ''}
            </div>

            <div>
              <button type="submit" class="btn btn-primary" id="saveCancelPolicyBtn">Save Cancellation Tiers</button>
            </div>
          </form>
        </div>
      `;

      const errEl = container.querySelector('#cpError');
      ['#cpFullHours', '#cpPartialHours', '#cpPartialPct'].forEach((sel) => {
        container.querySelector(sel)?.addEventListener('change', () => {
          draft.fullRefundHours = Number(container.querySelector('#cpFullHours').value || 0);
          draft.partialRefundHours = Number(container.querySelector('#cpPartialHours').value || 0);
          draft.partialRefundPercent = Number(container.querySelector('#cpPartialPct').value || 0);
          draw();
        });
      });

      container.querySelector('#cancelPolicyForm')?.addEventListener('submit', async (e) => {
        e.preventDefault();
        errEl.style.display = 'none';
        draft.fullRefundHours = Number(container.querySelector('#cpFullHours').value);
        draft.partialRefundHours = Number(container.querySelector('#cpPartialHours').value);
        draft.partialRefundPercent = Number(container.querySelector('#cpPartialPct').value);

        if (draft.fullRefundHours <= draft.partialRefundHours) {
          errEl.textContent = 'Full refund hours must be strictly greater than partial refund hours.';
          errEl.style.display = 'block';
          return;
        }

        const latest = S.getState();
        const apiOnline = S.isApiConnected && S.isApiConnected() && latest.auth?.token;
        try {
          if (apiOnline) {
            const res = await fetch('/api/m2/cancel-policy', {
              method: 'PUT',
              headers: S.getAuthHeaders(),
              body: JSON.stringify(draft)
            });
            const data = await res.json();
            if (!res.ok) throw new Error(data.error || 'Failed to update cancellation policy.');
            if (data.rules) Object.assign(latest.rules, data.rules);
          } else {
            Object.assign(latest.rules, draft);
          }
          helpers?.toast?.('Cancellation tier policy saved.');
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
      id: 'm2-f09-cancel-policy',
      label: 'Cancel Policy Timeline',
      render: renderCancelPolicyTab
    });
  }
})(window);

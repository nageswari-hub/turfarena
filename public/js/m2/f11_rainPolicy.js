(function (global) {
  const S = global.TurfStore;
  const Registry = global.TurfRegistry;

  const POLICY_CARDS = [
    {
      id: 'wallet_100',
      title: '100% Instant Wallet Credit',
      badge: 'Fastest Rebooking',
      summary: 'Affected teams receive 100% paid amount immediately in their TurfArena wallet for future slots.'
    },
    {
      id: 'original_100',
      title: '100% Source Bank / UPI Refund',
      badge: 'Full Cash Return',
      summary: 'Refunds 100% back to original UPI/card payers via payment gateway (3–5 business days).'
    },
    {
      id: 'reschedule_bonus',
      title: 'Free Reschedule + 20% Bonus Credit',
      badge: 'Retention Mode',
      summary: 'Captains reschedule impacted hours at zero fee and earn an extra 20% rain-credit bonus.'
    }
  ];

  function renderRainPolicyTab(container, helpers) {
    const state = S.getState();
    let selectedMode = state.rules?.rainPolicy || 'wallet_100';
    let autoRefund = state.rules?.rainAutoRefund !== false;

    const apiOnline = S.isApiConnected && S.isApiConnected() && state.auth?.token;

    async function load() {
      if (apiOnline) {
        try {
          const res = await fetch('/api/m2/rain-policy', { headers: S.getAuthHeaders() });
          if (res.ok) {
            const data = await res.json();
            if (data.rainPolicy) selectedMode = data.rainPolicy;
            autoRefund = data.rainAutoRefund !== false;
          }
        } catch (e) {
          // Keep store rule state
        }
      }
      draw();
    }

    function draw() {
      container.innerHTML = `
        <div class="card">
          <div class="card-header">
            <div>
              <h2 class="card-title">Rain-Refund Policy Mode Cards</h2>
              <p class="card-sub">Choose how teams are compensated whenever a weather disruption window is triggered.</p>
            </div>
            <label style="display:inline-flex; align-items:center; gap:8px; font-size:13px; cursor:pointer;">
              <input type="checkbox" id="rainAutoToggle" ${autoRefund ? 'checked' : ''} />
              <span>Auto-trigger payouts on rain block</span>
            </label>
          </div>

          <div style="display:grid; grid-template-columns:repeat(auto-fit, minmax(220px, 1fr)); gap:12px; margin-bottom:16px;">
            ${POLICY_CARDS.map((card) => {
              const active = selectedMode === card.id;
              return `
                <button type="button" data-rain-mode="${card.id}" style="text-align:left; padding:14px; border-radius:10px; border:2px solid ${
                  active ? 'var(--emerald)' : 'var(--border)'
                }; background:${active ? 'rgba(16,185,129,0.12)' : 'rgba(15,23,42,0.35)'}; color:inherit; cursor:pointer;">
                  <div style="display:flex; justify-content:space-between; align-items:center; gap:8px; margin-bottom:6px;">
                    <span class="badge ${active ? 'badge-offpeak' : 'badge-split'}">${S.escapeHTML(card.badge)}</span>
                    <span class="text-sm" style="font-weight:700; color:${active ? 'var(--emerald)' : 'var(--text-muted)'};">${
                      active ? 'Selected' : 'Select'
                    }</span>
                  </div>
                  <div style="font-weight:700; margin-bottom:6px;">${S.escapeHTML(card.title)}</div>
                  <div class="text-sm muted">${S.escapeHTML(card.summary)}</div>
                </button>`;
            }).join('')}
          </div>

          <button type="button" class="btn btn-primary" id="saveRainPolicyBtn">Save Rain Policy Mode</button>
        </div>
      `;

      container.querySelectorAll('[data-rain-mode]').forEach((btn) => {
        btn.addEventListener('click', () => {
          selectedMode = btn.dataset.rainMode;
          draw();
        });
      });

      container.querySelector('#rainAutoToggle')?.addEventListener('change', (e) => {
        autoRefund = e.target.checked;
      });

      container.querySelector('#saveRainPolicyBtn')?.addEventListener('click', async () => {
        const latest = S.getState();
        try {
          if (apiOnline) {
            const res = await fetch('/api/m2/rain-policy', {
              method: 'PUT',
              headers: S.getAuthHeaders(),
              body: JSON.stringify({ rainPolicy: selectedMode, rainAutoRefund: autoRefund })
            });
            const data = await res.json();
            if (!res.ok) throw new Error(data.error || 'Failed to save rain policy.');
          }
          if (latest.rules) {
            latest.rules.rainPolicy = selectedMode;
            latest.rules.rainAutoRefund = autoRefund;
          }
          helpers?.toast?.(`Rain policy updated to "${selectedMode}".`);
          draw();
        } catch (err) {
          helpers?.toast?.(err.message, 'error');
        }
      });
    }

    load();
  }

  if (Registry && typeof Registry.registerTab === 'function') {
    Registry.registerTab('owner', {
      id: 'm2-f11-rain-policy',
      label: 'Rain Policy Modes',
      render: renderRainPolicyTab
    });
  }
})(window);

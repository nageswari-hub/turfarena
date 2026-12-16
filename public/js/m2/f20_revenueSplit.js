(function (global) {
  const S = global.TurfStore;
  const Registry = global.TurfRegistry;

  const COLORS = {
    peak: 'var(--amber, #f59e0b)',
    offPeak: 'var(--emerald, #10b981)',
    walkIn: 'var(--sky, #38bdf8)'
  };

  function computeLocalSplit() {
    const active = (S.getState().bookings || []).filter(
      (b) => b.status !== 'cancelled' && b.status !== 'rain_refunded'
    );
    let peak = 0;
    let offPeak = 0;
    let walkIn = 0;
    let peakCount = 0;
    let offPeakCount = 0;
    let walkInCount = 0;

    active.forEach((b) => {
      const amt = Number(b.amount || 0);
      const isWi = b.bookingRef === 'cash_walkin' || String(b.id || '').startsWith('BK-WI-') || String(b.paymentRef || '').startsWith('CASH-');
      if (isWi) {
        walkIn += amt;
        walkInCount += 1;
      } else if (b.isPeak) {
        peak += amt;
        peakCount += 1;
      } else {
        offPeak += amt;
        offPeakCount += 1;
      }
    });

    const total = peak + offPeak + walkIn;
    const pct = (v) => (total ? Math.round((v / total) * 100) : 0);
    return {
      totalActiveRevenue: total,
      bookingCount: active.length,
      categories: [
        { key: 'peak', label: 'Peak Hours (Online)', amount: peak, count: peakCount, pct: pct(peak) },
        { key: 'offPeak', label: 'Off-Peak Hours (Online)', amount: offPeak, count: offPeakCount, pct: pct(offPeak) },
        { key: 'walkIn', label: 'Walk-In / Cash Counter', amount: walkIn, count: walkInCount, pct: pct(walkIn) }
      ]
    };
  }

  function renderRevenueSplitTab(container) {
    const state = S.getState();
    const apiOnline = S.isApiConnected && S.isApiConnected() && state.auth?.token;

    async function load() {
      let data = computeLocalSplit();
      if (apiOnline) {
        try {
          const res = await fetch('/api/m2/analytics/revenue-split', { headers: S.getAuthHeaders() });
          if (res.ok) data = await res.json();
        } catch (e) {
          // Keep local split
        }
      }
      draw(data);
    }

    function draw(data) {
      const total = Number(data.totalActiveRevenue || 0);
      const cats = data.categories || [];
      const segments = total > 0
        ? cats
            .filter((c) => c.amount > 0)
            .map((c) => {
              const w = ((c.amount / total) * 100).toFixed(2);
              return `<div title="${S.escapeHTML(c.label)}: ${S.formatINR(c.amount)}" style="width:${w}%; background:${COLORS[c.key] || 'var(--emerald)'}; height:100%;"></div>`;
            })
            .join('')
        : '<div style="width:100%; background:rgba(148,163,184,0.2); height:100%;"></div>';

      const legendCards = cats
        .map(
          (c) => `
          <div style="padding:12px; border:1px solid var(--border); border-radius:10px;">
            <div style="display:flex; align-items:center; gap:8px; margin-bottom:6px;">
              <span style="width:10px; height:10px; border-radius:999px; background:${COLORS[c.key]}; display:inline-block;"></span>
              <span class="text-sm" style="font-weight:600;">${S.escapeHTML(c.label)}</span>
            </div>
            <div style="font-size:20px; font-weight:700;">${S.formatINR(c.amount)}</div>
            <div class="text-sm muted">${c.pct}% share • ${c.count} booking(s)</div>
          </div>`
        )
        .join('');

      container.innerHTML = `
        <div class="card">
          <div class="card-header">
            <div>
              <h2 class="card-title">Peak vs Off-Peak vs Walk-In Revenue Split</h2>
              <p class="card-sub">Total Active Revenue: <strong>${S.formatINR(total)}</strong> across ${data.bookingCount} booking(s).</p>
            </div>
            <button type="button" class="btn btn-ghost btn-sm" id="refreshRevSplitBtn">Refresh</button>
          </div>

          <div style="height:26px; width:100%; border-radius:999px; overflow:hidden; display:flex; margin-bottom:16px; border:1px solid var(--border);">
            ${segments}
          </div>

          <div style="display:grid; grid-template-columns:repeat(auto-fit, minmax(200px, 1fr)); gap:12px;">
            ${legendCards}
          </div>
        </div>
      `;

      container.querySelector('#refreshRevSplitBtn')?.addEventListener('click', load);
    }

    load();
  }

  if (Registry && typeof Registry.registerTab === 'function') {
    Registry.registerTab('owner', {
      id: 'm2-f20-revenue-split',
      label: 'Revenue Split',
      render: renderRevenueSplitTab
    });
  }
})(window);

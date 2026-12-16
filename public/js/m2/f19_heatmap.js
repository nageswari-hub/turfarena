(function (global) {
  const S = global.TurfStore;
  const Registry = global.TurfRegistry;

  const WEEKDAYS = [
    { day: 1, label: 'Mon' },
    { day: 2, label: 'Tue' },
    { day: 3, label: 'Wed' },
    { day: 4, label: 'Thu' },
    { day: 5, label: 'Fri' },
    { day: 6, label: 'Sat' },
    { day: 0, label: 'Sun' }
  ];

  const BLOCKS = [
    { id: '06-09', label: '06–09h', start: 6, end: 8 },
    { id: '09-12', label: '09–12h', start: 9, end: 11 },
    { id: '12-15', label: '12–15h', start: 12, end: 14 },
    { id: '15-18', label: '15–18h', start: 15, end: 17 },
    { id: '18-21', label: '18–21h', start: 18, end: 20 },
    { id: '21-24', label: '21–24h', start: 21, end: 23 }
  ];

  function buildLocalHeatmap() {
    const state = S.getState();
    const weeks = 4;
    const turfCount = Math.max(1, (state.turfs || []).length);
    const totalPerCell = turfCount * 3 * weeks;
    const active = (state.bookings || []).filter(
      (b) => b.status !== 'cancelled' && b.status !== 'rain_refunded'
    );

    const counts = new Map();
    active.forEach((b) => {
      const d = new Date(`${b.date}T00:00:00Z`).getUTCDay();
      const bIdx = BLOCKS.findIndex((blk) => Number(b.hour) >= blk.start && Number(b.hour) <= blk.end);
      if (bIdx >= 0) {
        const key = `${d}_${bIdx}`;
        counts.set(key, (counts.get(key) || 0) + 1);
      }
    });

    return {
      weeks,
      blocks: BLOCKS,
      matrix: WEEKDAYS.map((w) => ({
        day: w.day,
        label: w.label,
        cells: BLOCKS.map((blk, bIdx) => {
          const bookedCount = counts.get(`${w.day}_${bIdx}`) || 0;
          return {
            blockId: blk.id,
            blockLabel: blk.label,
            bookedCount,
            totalCount: totalPerCell,
            pct: Math.min(100, Math.round((bookedCount / totalPerCell) * 100))
          };
        })
      }))
    };
  }

  function cellStyle(pct) {
    if (pct >= 60) return 'background:rgba(16,185,129,0.38); color:#a7f3d0;';
    if (pct >= 25) return 'background:rgba(245,158,11,0.32); color:#fde68a;';
    if (pct > 0) return 'background:rgba(56,189,248,0.22); color:#bae6fd;';
    return 'background:rgba(148,163,184,0.12); color:var(--text-muted);';
  }

  function renderHeatmapTab(container) {
    const state = S.getState();
    const apiOnline = S.isApiConnected && S.isApiConnected() && state.auth?.token;

    async function load() {
      let data = buildLocalHeatmap();
      if (apiOnline) {
        try {
          const res = await fetch('/api/m2/analytics/heatmap?weeks=4', { headers: S.getAuthHeaders() });
          if (res.ok) data = await res.json();
        } catch (e) {
          // Keep local matrix
        }
      }
      draw(data);
    }

    function draw(data) {
      const headerCols = (data.blocks || BLOCKS)
        .map((b) => `<div style="font-size:12px; font-weight:600; text-align:center;">${S.escapeHTML(b.label)}</div>`)
        .join('');

      const rows = (data.matrix || [])
        .map((row) => {
          const cells = row.cells
            .map((c) => {
              const tip = `${row.label} ${c.blockLabel}: ${c.bookedCount}/${c.totalCount} slots (${c.pct}%)`;
              return `<div class="heat-cell" title="${S.escapeHTML(tip)}" style="${cellStyle(c.pct)} padding:10px 6px; border-radius:8px; text-align:center; font-size:12px; font-weight:600; cursor:default;">
                ${c.pct}%<div style="font-size:10px; opacity:0.85;">${c.bookedCount}/${c.totalCount}</div>
              </div>`;
            })
            .join('');
          return `
            <div style="font-weight:700; font-size:13px; display:flex; align-items:center;">${S.escapeHTML(row.label)}</div>
            ${cells}
          `;
        })
        .join('');

      container.innerHTML = `
        <div class="card">
          <div class="card-header">
            <div>
              <h2 class="card-title">Hourly &amp; Day-of-Week Occupancy Heatmap</h2>
              <p class="card-sub">7-day &times; 3-hour slot utilization matrix (${data.weeks || 4}-week window). Hover cells for exact slot counts.</p>
            </div>
            <button type="button" class="btn btn-ghost btn-sm" id="refreshHeatmapBtn">Refresh</button>
          </div>
          <div style="overflow-x:auto;">
            <div style="display:grid; grid-template-columns:64px repeat(6, minmax(76px, 1fr)); gap:8px; align-items:stretch;">
              <div></div>
              ${headerCols}
              ${rows}
            </div>
          </div>
        </div>
      `;

      container.querySelector('#refreshHeatmapBtn')?.addEventListener('click', load);
    }

    load();
  }

  if (Registry && typeof Registry.registerTab === 'function') {
    Registry.registerTab('owner', {
      id: 'm2-f19-heatmap',
      label: 'Occupancy Heatmap',
      render: renderHeatmapTab
    });
  }
})(window);

(function (global) {
  const S = global.TurfStore;
  const Registry = global.TurfRegistry;

  let activeDays = 1;

  function computeLocalOccupancy(days) {
    const state = S.getState();
    const end = new Date();
    const start = new Date(end.getTime() - (days - 1) * 86400000);
    const startDate = start.toISOString().slice(0, 10);
    const endDate = end.toISOString().slice(0, 10);
    const hoursPerDay = Math.max(1, S.getOperatingHours().length);
    const capPerPitch = days * hoursPerDay;

    const active = (state.bookings || []).filter(
      (b) =>
        b.date >= startDate &&
        b.date <= endDate &&
        b.status !== 'cancelled' &&
        b.status !== 'rain_refunded'
    );

    const pitches = (state.turfs || []).map((t) => {
      const list = active.filter((b) => b.turfId === t.id);
      const bookedSlots = list.length;
      const revenue = list.reduce((s, b) => s + Number(b.amount || 0), 0);
      const occupancyPct = capPerPitch ? Math.min(100, Math.round((bookedSlots / capPerPitch) * 100)) : 0;
      return { turfId: t.id, name: t.name, bookedSlots, totalCapacity: capPerPitch, occupancyPct, revenue };
    });

    const totalBooked = pitches.reduce((s, p) => s + p.bookedSlots, 0);
    const totalCapacity = pitches.reduce((s, p) => s + p.totalCapacity, 0);
    const totalRevenue = pitches.reduce((s, p) => s + p.revenue, 0);

    return {
      days,
      startDate,
      endDate,
      overallOccupancyPct: totalCapacity ? Math.min(100, Math.round((totalBooked / totalCapacity) * 100)) : 0,
      totalBooked,
      totalCapacity,
      totalRevenue,
      pitches
    };
  }

  function renderOccupancyTab(container) {
    const state = S.getState();
    const apiOnline = S.isApiConnected && S.isApiConnected() && state.auth?.token;

    async function load() {
      let report = computeLocalOccupancy(activeDays);
      if (apiOnline) {
        try {
          const res = await fetch(`/api/m2/analytics/occupancy?days=${activeDays}`, {
            headers: S.getAuthHeaders()
          });
          if (res.ok) report = await res.json();
        } catch (e) {
          // Keep local calculation
        }
      }
      draw(report);
    }

    function draw(report) {
      const bars = (report.pitches || []).length
        ? report.pitches
            .map(
              (p) => `
              <div class="bar-row" style="margin-bottom:12px;">
                <div class="bar-meta">
                  <span><strong>${S.escapeHTML(p.name)}</strong></span>
                  <span>${p.bookedSlots}/${p.totalCapacity} slots (${p.occupancyPct}%) • <strong>${S.formatINR(p.revenue)}</strong></span>
                </div>
                <div class="progress-track">
                  <div class="progress-fill" style="width:${p.occupancyPct}%"></div>
                </div>
              </div>`
            )
            .join('')
        : '<div class="text-sm muted">No pitches found for this date window.</div>';

      container.innerHTML = `
        <div class="card">
          <div class="card-header">
            <div>
              <h2 class="card-title">Pitch-Wise Occupancy KPI</h2>
              <p class="card-sub">Window: ${S.escapeHTML(report.startDate)} to ${S.escapeHTML(report.endDate)} (${report.totalBooked}/${report.totalCapacity} slots • ${S.formatINR(report.totalRevenue)})</p>
            </div>
            <div style="display:flex; gap:6px;">
              <button type="button" class="btn btn-sm ${activeDays === 1 ? 'btn-primary' : 'btn-ghost'}" data-occ-days="1">Today (1D)</button>
              <button type="button" class="btn btn-sm ${activeDays === 7 ? 'btn-primary' : 'btn-ghost'}" data-occ-days="7">7D</button>
              <button type="button" class="btn btn-sm ${activeDays === 30 ? 'btn-primary' : 'btn-ghost'}" data-occ-days="30">30D</button>
            </div>
          </div>

          <div class="kpi-grid" style="margin-bottom:16px;">
            <div class="kpi-card">
              <div class="kpi-label">Overall Utilization</div>
              <div class="kpi-value" style="color:var(--amber);">${report.overallOccupancyPct}%</div>
              <div class="kpi-meta">${report.totalBooked} of ${report.totalCapacity} available slots</div>
            </div>
            <div class="kpi-card">
              <div class="kpi-label">Window Revenue</div>
              <div class="kpi-value" style="color:var(--emerald);">${S.formatINR(report.totalRevenue)}</div>
              <div class="kpi-meta">Last ${report.days} day(s)</div>
            </div>
          </div>

          ${bars}
        </div>
      `;

      container.querySelectorAll('[data-occ-days]').forEach((btn) => {
        btn.addEventListener('click', () => {
          activeDays = Number(btn.dataset.occDays);
          load();
        });
      });
    }

    load();
  }

  if (Registry && typeof Registry.registerTab === 'function') {
    Registry.registerTab('owner', {
      id: 'm2-f18-occupancy',
      label: 'Occupancy KPI',
      render: renderOccupancyTab
    });
  }
})(window);

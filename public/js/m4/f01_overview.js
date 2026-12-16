(function () {
  async function renderOverview(container) {
    container.innerHTML = '<div class="card"><div class="text-sm muted">Loading Super-Admin overview...</div></div>';
    try {
      const res = await fetch('/api/m4/overview', {
        headers: window.TurfStore ? window.TurfStore.getAuthHeaders() : {}
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Failed to load overview');
      }

      container.innerHTML = `
        <div class="grid" style="display:grid; grid-template-columns:repeat(auto-fit,minmax(180px,1fr)); gap:12px;">
          <div class="card"><div class="text-sm muted">Total Turfs</div><div style="font-size:22px; font-weight:700;">${data.totalTurfs}</div></div>
          <div class="card"><div class="text-sm muted">Total Users</div><div style="font-size:22px; font-weight:700;">${data.totalUsers}</div></div>
          <div class="card"><div class="text-sm muted">Total Bookings</div><div style="font-size:22px; font-weight:700;">${data.totalBookings}</div></div>
          <div class="card"><div class="text-sm muted">Confirmed</div><div style="font-size:22px; font-weight:700;">${data.confirmedBookings}</div></div>
          <div class="card"><div class="text-sm muted">Split Pending</div><div style="font-size:22px; font-weight:700;">${data.splitPendingBookings}</div></div>
          <div class="card"><div class="text-sm muted">Tournaments</div><div style="font-size:22px; font-weight:700;">${data.totalTournaments}</div></div>
        </div>
      `;
    } catch (err) {
      container.innerHTML = `<div class="card"><div class="text-sm" style="color:var(--danger,#f87171);">${err.message}</div></div>`;
    }
  }

  if (window.TurfRegistry && typeof window.TurfRegistry.registerTab === 'function') {
    window.TurfRegistry.registerTab({
      id: 'm4-overview',
      role: 'admin',
      title: 'Super-Admin Overview',
      render: renderOverview
    });
  }
})();

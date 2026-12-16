(function (global) {
  const S = global.TurfStore;
  const Registry = global.TurfRegistry;

  let localCoupons = [
    { _id: 'demo-early15', code: 'EARLYBIRD15', discountPct: 15, validUntil: S.todayISO(30), offPeakOnly: true, active: true, usageCount: 4 }
  ];

  async function renderCouponsTab(container, helpers) {
    const state = S.getState();
    const today = S.todayISO(0);
    const apiOnline = S.isApiConnected && S.isApiConnected() && state.auth?.token;

    container.innerHTML = '<div class="card"><div class="text-sm muted">Loading promo coupons...</div></div>';

    async function load() {
      if (apiOnline) {
        try {
          const res = await fetch('/api/m2/coupons', { headers: S.getAuthHeaders() });
          if (res.ok) {
            const data = await res.json();
            if (Array.isArray(data.coupons)) localCoupons = data.coupons;
          }
        } catch (e) {
          // Keep fallback list
        }
      }
      draw();
    }

    function draw() {
      const rows = localCoupons.length
        ? localCoupons
            .map((c) => {
              const expired = String(c.validUntil || '') < today;
              const statusBadge = expired
                ? '<span class="badge badge-booked">Expired</span>'
                : c.active
                ? '<span class="badge badge-offpeak">Active</span>'
                : '<span class="badge badge-split">Paused</span>';
              return `
                <tr>
                  <td><strong>${S.escapeHTML(c.code)}</strong></td>
                  <td><strong>${Number(c.discountPct)}% OFF</strong></td>
                  <td>${c.offPeakOnly ? 'Off-Peak Only' : 'All Slots'}</td>
                  <td>${S.escapeHTML(c.validUntil)}</td>
                  <td>${statusBadge}</td>
                  <td style="display:flex; gap:6px;">
                    <button type="button" class="btn btn-ghost btn-sm" data-toggle-coupon="${S.escapeHTML(c._id)}">${c.active ? 'Pause' : 'Activate'}</button>
                    <button type="button" class="btn btn-ghost btn-sm" data-delete-coupon="${S.escapeHTML(c._id)}">Delete</button>
                  </td>
                </tr>`;
            })
            .join('')
        : '<tr><td colspan="6" class="text-sm muted">No promo coupons created yet.</td></tr>';

      container.innerHTML = `
        <div class="grid-2">
          <div class="card">
            <div class="card-header">
              <div>
                <h2 class="card-title">Create Promo / Early-Bird Code</h2>
                <p class="card-sub">Offer percentage discounts with expiry date and off-peak eligibility.</p>
              </div>
            </div>
            <form id="couponCreateForm" style="display:flex; flex-direction:column; gap:10px;">
              <div class="field">
                <label for="cpCode">Coupon Code</label>
                <input class="input" type="text" id="cpCode" placeholder="e.g. MORNING20" maxlength="24" style="text-transform:uppercase;" required />
              </div>
              <div style="display:grid; grid-template-columns:1fr 1fr; gap:10px;">
                <div class="field">
                  <label for="cpPct">Discount % (1–90)</label>
                  <input class="input" type="number" id="cpPct" min="1" max="90" value="15" required />
                </div>
                <div class="field">
                  <label for="cpExpiry">Valid Until</label>
                  <input class="input" type="date" id="cpExpiry" min="${S.escapeHTML(today)}" value="${S.escapeHTML(S.todayISO(14))}" required />
                </div>
              </div>
              <label style="display:inline-flex; align-items:center; gap:8px; font-size:13px; cursor:pointer;">
                <input type="checkbox" id="cpOffPeak" checked />
                <span>Restrict to Off-Peak hours (Early-Bird)</span>
              </label>
              <div id="couponFormError" class="text-sm" style="color:var(--rose); display:none;"></div>
              <button type="submit" class="btn btn-primary" id="createCouponBtn">Create Coupon</button>
            </form>
          </div>

          <div class="card">
            <div class="card-header">
              <div>
                <h2 class="card-title">Active &amp; Scheduled Coupons (${localCoupons.length})</h2>
                <p class="card-sub">Toggle or retire owner discount codes at any time.</p>
              </div>
            </div>
            <div style="overflow-x:auto;">
              <table style="width:100%; border-collapse:collapse; font-size:13px;">
                <thead>
                  <tr style="text-align:left; border-bottom:1px solid var(--border);">
                    <th style="padding:8px 6px;">Code</th>
                    <th style="padding:8px 6px;">Discount</th>
                    <th style="padding:8px 6px;">Scope</th>
                    <th style="padding:8px 6px;">Expires</th>
                    <th style="padding:8px 6px;">Status</th>
                    <th style="padding:8px 6px;">Actions</th>
                  </tr>
                </thead>
                <tbody>${rows}</tbody>
              </table>
            </div>
          </div>
        </div>
      `;

      const errEl = container.querySelector('#couponFormError');
      container.querySelector('#couponCreateForm')?.addEventListener('submit', async (e) => {
        e.preventDefault();
        errEl.style.display = 'none';
        const payload = {
          code: container.querySelector('#cpCode').value.trim().toUpperCase(),
          discountPct: Number(container.querySelector('#cpPct').value),
          validUntil: container.querySelector('#cpExpiry').value,
          offPeakOnly: container.querySelector('#cpOffPeak').checked
        };

        try {
          if (apiOnline) {
            const res = await fetch('/api/m2/coupons', {
              method: 'POST',
              headers: S.getAuthHeaders(),
              body: JSON.stringify(payload)
            });
            const data = await res.json();
            if (!res.ok) throw new Error(data.error || 'Failed to create coupon.');
            localCoupons.unshift(data.coupon);
          } else {
            if (!/^[A-Z0-9_-]{3,24}$/.test(payload.code)) throw new Error('Invalid code format.');
            if (localCoupons.some((c) => c.code === payload.code)) throw new Error('Coupon code already exists.');
            localCoupons.unshift({ _id: `local-${Date.now()}`, ...payload, active: true, usageCount: 0 });
          }
          helpers?.toast?.(`Coupon ${payload.code} created.`);
          draw();
        } catch (err) {
          errEl.textContent = err.message;
          errEl.style.display = 'block';
        }
      });

      container.querySelectorAll('[data-toggle-coupon]').forEach((btn) => {
        btn.addEventListener('click', async () => {
          const id = btn.dataset.toggleCoupon;
          const target = localCoupons.find((c) => String(c._id) === id);
          if (!target) return;
          const nextActive = !target.active;
          try {
            if (apiOnline) {
              const res = await fetch(`/api/m2/coupons/${encodeURIComponent(id)}`, {
                method: 'PATCH',
                headers: S.getAuthHeaders(),
                body: JSON.stringify({ active: nextActive })
              });
              const data = await res.json();
              if (!res.ok) throw new Error(data.error || 'Failed to update coupon.');
              Object.assign(target, data.coupon);
            } else {
              target.active = nextActive;
            }
            helpers?.toast?.(`Coupon ${target.code} ${nextActive ? 'activated' : 'paused'}.`);
            draw();
          } catch (err) {
            helpers?.toast?.(err.message, 'error');
          }
        });
      });

      container.querySelectorAll('[data-delete-coupon]').forEach((btn) => {
        btn.addEventListener('click', async () => {
          const id = btn.dataset.deleteCoupon;
          try {
            if (apiOnline) {
              const res = await fetch(`/api/m2/coupons/${encodeURIComponent(id)}`, {
                method: 'DELETE',
                headers: S.getAuthHeaders()
              });
              const data = await res.json();
              if (!res.ok) throw new Error(data.error || 'Failed to delete coupon.');
            }
            localCoupons = localCoupons.filter((c) => String(c._id) !== id);
            helpers?.toast?.('Coupon removed.');
            draw();
          } catch (err) {
            helpers?.toast?.(err.message, 'error');
          }
        });
      });
    }

    load();
  }

  if (Registry && typeof Registry.registerTab === 'function') {
    Registry.registerTab('owner', {
      id: 'm2-f05-coupons',
      label: 'Promo Coupons',
      render: renderCouponsTab
    });
  }
})(window);

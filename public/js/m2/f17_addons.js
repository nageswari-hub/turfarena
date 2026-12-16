(function (global) {
  const S = global.TurfStore;
  const Registry = global.TurfRegistry;

  let localAddons = [
    { _id: 'demo-bibs', name: 'Match Bibs Set (14 pcs)', pricePerSlot: 150, stockQty: 8, turfId: 'all', active: true },
    { _id: 'demo-ball', name: 'FIFA Match Football', pricePerSlot: 100, stockQty: 12, turfId: 'all', active: true }
  ];

  function renderAddonsTab(container, helpers) {
    const state = S.getState();
    const turfs = state.turfs || [];
    const apiOnline = S.isApiConnected && S.isApiConnected() && state.auth?.token;

    container.innerHTML = '<div class="card"><div class="text-sm muted">Loading equipment inventory...</div></div>';

    async function load() {
      if (apiOnline) {
        try {
          const res = await fetch('/api/m2/addons', { headers: S.getAuthHeaders() });
          if (res.ok) {
            const data = await res.json();
            if (Array.isArray(data.addons)) localAddons = data.addons;
          }
        } catch (e) {
          // Keep fallback stock list
        }
      }
      draw();
    }

    function draw() {
      const rows = localAddons.length
        ? localAddons
            .map((a) => {
              const pitchLabel = a.turfId === 'all' ? 'All Pitches' : (S.getTurf(a.turfId)?.name?.split('—')[0]?.trim() || a.turfId);
              return `
                <tr>
                  <td><strong>${S.escapeHTML(a.name)}</strong><div class="text-sm muted">${S.escapeHTML(pitchLabel)}</div></td>
                  <td><strong>${S.formatINR(a.pricePerSlot)}</strong> / slot</td>
                  <td>
                    <div style="display:inline-flex; align-items:center; gap:6px;">
                      <button type="button" class="btn btn-ghost btn-sm" data-stock-delta="-1" data-addon-id="${S.escapeHTML(a._id)}">-</button>
                      <strong>${Number(a.stockQty)}</strong>
                      <button type="button" class="btn btn-ghost btn-sm" data-stock-delta="1" data-addon-id="${S.escapeHTML(a._id)}">+</button>
                    </div>
                  </td>
                  <td>
                    <button type="button" class="btn btn-ghost btn-sm" data-delete-addon="${S.escapeHTML(a._id)}">Remove</button>
                  </td>
                </tr>`;
            })
            .join('')
        : '<tr><td colspan="4" class="text-sm muted">No rental equipment added yet.</td></tr>';

      container.innerHTML = `
        <div class="grid-2">
          <div class="card">
            <div class="card-header">
              <div>
                <h2 class="card-title">Add Equipment Add-On</h2>
                <p class="card-sub">Manage bibs, match balls, stumps, and rental gear inventory.</p>
              </div>
            </div>
            <form id="addonCreateForm" style="display:flex; flex-direction:column; gap:10px;">
              <div class="field">
                <label for="adName">Gear Name</label>
                <input class="input" type="text" id="adName" placeholder="e.g. Box Cricket Bat + Stumps Kit" maxlength="80" required />
              </div>
              <div style="display:grid; grid-template-columns:1fr 1fr; gap:10px;">
                <div class="field">
                  <label for="adPrice">Price / Slot (₹)</label>
                  <input class="input" type="number" id="adPrice" min="0" value="150" required />
                </div>
                <div class="field">
                  <label for="adStock">Stock Qty</label>
                  <input class="input" type="number" id="adStock" min="0" value="5" required />
                </div>
              </div>
              <div class="field">
                <label for="adTurf">Assigned Pitch</label>
                <select class="select" id="adTurf">
                  <option value="all">All Pitches</option>
                  ${turfs.map((t) => `<option value="${S.escapeHTML(t.id)}">${S.escapeHTML(t.name)}</option>`).join('')}
                </select>
              </div>
              <div id="adError" class="text-sm" style="color:var(--rose); display:none;"></div>
              <button type="submit" class="btn btn-primary">Save Add-On</button>
            </form>
          </div>

          <div class="card">
            <div class="card-header">
              <div>
                <h2 class="card-title">Equipment Stock (${localAddons.length})</h2>
                <p class="card-sub">Adjust available rental units in real time.</p>
              </div>
            </div>
            <div style="overflow-x:auto;">
              <table style="width:100%; border-collapse:collapse; font-size:13px;">
                <thead>
                  <tr style="text-align:left; border-bottom:1px solid var(--border);">
                    <th style="padding:8px 6px;">Item</th>
                    <th style="padding:8px 6px;">Rate</th>
                    <th style="padding:8px 6px;">Stock</th>
                    <th style="padding:8px 6px;">Action</th>
                  </tr>
                </thead>
                <tbody>${rows}</tbody>
              </table>
            </div>
          </div>
        </div>
      `;

      const errEl = container.querySelector('#adError');
      container.querySelector('#addonCreateForm')?.addEventListener('submit', async (e) => {
        e.preventDefault();
        errEl.style.display = 'none';
        const payload = {
          name: container.querySelector('#adName').value.trim(),
          pricePerSlot: Number(container.querySelector('#adPrice').value),
          stockQty: Number(container.querySelector('#adStock').value),
          turfId: container.querySelector('#adTurf').value
        };

        try {
          if (apiOnline) {
            const res = await fetch('/api/m2/addons', {
              method: 'POST',
              headers: S.getAuthHeaders(),
              body: JSON.stringify(payload)
            });
            const data = await res.json();
            if (!res.ok) throw new Error(data.error || 'Failed to save add-on.');
            localAddons.unshift(data.addon);
          } else {
            localAddons.unshift({ _id: `local-${Date.now()}`, ...payload, active: true });
          }
          helpers?.toast?.(`${payload.name} added to inventory.`);
          draw();
        } catch (err) {
          errEl.textContent = err.message;
          errEl.style.display = 'block';
        }
      });

      container.querySelectorAll('[data-stock-delta]').forEach((btn) => {
        btn.addEventListener('click', async () => {
          const id = btn.dataset.addonId;
          const delta = Number(btn.dataset.stockDelta);
          const item = localAddons.find((a) => String(a._id) === id);
          if (!item) return;
          const nextQty = Math.max(0, Number(item.stockQty || 0) + delta);
          try {
            if (apiOnline) {
              const res = await fetch(`/api/m2/addons/${encodeURIComponent(id)}`, {
                method: 'PATCH',
                headers: S.getAuthHeaders(),
                body: JSON.stringify({ stockQty: nextQty })
              });
              const data = await res.json();
              if (!res.ok) throw new Error(data.error || 'Failed to update stock.');
              Object.assign(item, data.addon);
            } else {
              item.stockQty = nextQty;
            }
            draw();
          } catch (err) {
            helpers?.toast?.(err.message, 'error');
          }
        });
      });

      container.querySelectorAll('[data-delete-addon]').forEach((btn) => {
        btn.addEventListener('click', async () => {
          const id = btn.dataset.deleteAddon;
          try {
            if (apiOnline) {
              const res = await fetch(`/api/m2/addons/${encodeURIComponent(id)}`, {
                method: 'DELETE',
                headers: S.getAuthHeaders()
              });
              const data = await res.json();
              if (!res.ok) throw new Error(data.error || 'Failed to delete add-on.');
            }
            localAddons = localAddons.filter((a) => String(a._id) !== id);
            helpers?.toast?.('Equipment item removed.');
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
      id: 'm2-f17-addons',
      label: 'Equipment Add-Ons',
      render: renderAddonsTab
    });
  }
})(window);

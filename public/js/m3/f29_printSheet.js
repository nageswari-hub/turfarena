(function (global) {
  const S = global.TurfStore;
  const Registry = global.TurfRegistry;

  function ensurePrintStyles() {
    if (document.getElementById('m3-f29-print-css')) return;
    const style = document.createElement('style');
    style.id = 'm3-f29-print-css';
    style.textContent = `
      @media print {
        @page { size: A4; margin: 12mm; }
        body * { visibility: hidden; }
        #m3PrintSheetArea, #m3PrintSheetArea * { visibility: visible; }
        #m3PrintSheetArea { position: absolute; left: 0; top: 0; width: 100%; background: #fff; color: #000; }
        .no-print { display: none !important; }
        .print-section { break-inside: avoid; page-break-inside: avoid; margin-bottom: 12px; }
      }
    `;
    document.head.appendChild(style);
  }

  async function renderPrintSheetTab(container, helpers) {
    ensurePrintStyles();

    container.innerHTML = `
      <div class="card">
        <div class="card-header no-print">
          <div>
            <h2 class="card-title">Printable Match Sheet &amp; Bracket PDF</h2>
            <p class="card-sub">Generate a clean A4 print-friendly tournament summary and bracket sheet.</p>
          </div>
          <div style="display:flex; gap:8px;">
            <button type="button" class="btn btn-primary btn-sm" id="printSheetBtn">Print / Save as PDF</button>
            <button type="button" class="btn btn-ghost btn-sm" id="refreshPrintSheetBtn">Refresh</button>
          </div>
        </div>
        <div id="m3PrintSheetArea" class="text-sm muted">Loading printable summary...</div>
      </div>
    `;

    const area = container.querySelector('#m3PrintSheetArea');

    async function loadSummary() {
      area.innerHTML = '<div class="text-sm muted">Loading printable summary...</div>';
      try {
        const headers = typeof S.getAuthHeaders === 'function' ? S.getAuthHeaders() : {};
        const res = await fetch('/api/m3/tournaments/active/print-summary', { headers });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Failed to load print summary.');

        const trn = data.tournament || {};
        const teams = data.teams || [];
        const matches = data.matches || [];

        area.innerHTML = `
          <div class="print-section" style="margin-bottom:16px;">
            <h2 style="margin:0 0 4px;">${S.escapeHTML(trn.name || 'Tournament')}</h2>
            <div class="text-sm muted">Sport: ${S.escapeHTML(trn.sport || '')} • Format: ${trn.format || 8}-Team • Date: ${S.escapeHTML(trn.date || '')} • Status: ${S.escapeHTML(String(trn.status || 'active').toUpperCase())}</div>
            ${trn.champion ? `<div style="margin-top:6px; font-weight:700;">🏆 Champion: ${S.escapeHTML(trn.champion)}</div>` : ''}
          </div>

          <div class="print-section" style="margin-bottom:16px;">
            <h3 style="margin:0 0 6px;">Participating Teams (${teams.length})</h3>
            <div style="display:flex; flex-wrap:wrap; gap:6px;">
              ${teams.map((t) => `<span class="badge badge-offpeak">${t.seedRank ? `#${t.seedRank} ` : ''}${S.escapeHTML(t.teamName)}</span>`).join('')}
            </div>
          </div>

          <div class="print-section">
            <h3 style="margin:0 0 6px;">Match Fixtures &amp; Results (${matches.length})</h3>
            ${
              matches.length === 0
                ? '<div class="text-sm muted">No matches scheduled yet.</div>'
                : `<table style="width:100%; border-collapse:collapse; font-size:12px;">
                    <thead>
                      <tr style="text-align:left; border-bottom:1px solid var(--border);">
                        <th style="padding:6px;">Round</th>
                        <th style="padding:6px;">Match</th>
                        <th style="padding:6px;">Schedule</th>
                        <th style="padding:6px;">Score</th>
                        <th style="padding:6px;">Status / Winner</th>
                      </tr>
                    </thead>
                    <tbody>
                      ${matches
                        .map(
                          (m) => `
                        <tr style="border-bottom:1px solid var(--border);">
                          <td style="padding:6px;">${S.escapeHTML(m.roundLabel || '')}</td>
                          <td style="padding:6px;">${S.escapeHTML(m.teamA)} vs ${S.escapeHTML(m.teamB)}</td>
                          <td style="padding:6px;">${S.escapeHTML(m.date)} ${m.hour}:00</td>
                          <td style="padding:6px;">${m.scoreA} : ${m.scoreB}</td>
                          <td style="padding:6px;">${S.escapeHTML(m.winner || m.status)}</td>
                        </tr>`
                        )
                        .join('')}
                    </tbody>
                  </table>`
            }
          </div>
        `;
      } catch (err) {
        area.innerHTML = `<span class="badge badge-live">${S.escapeHTML(err.message || 'Failed to load print summary.')}</span>`;
        if (helpers?.toast) helpers.toast(err.message || 'Failed to load print summary.', 'error');
      }
    }

    container.querySelector('#printSheetBtn')?.addEventListener('click', () => global.print());
    container.querySelector('#refreshPrintSheetBtn')?.addEventListener('click', loadSummary);
    loadSummary();
  }

  if (Registry && typeof Registry.registerTab === 'function') {
    Registry.registerTab('admin', {
      id: 'm3-f29-print-sheet',
      label: 'Print Fixture & Bracket',
      render: renderPrintSheetTab
    });
  }
})(window);

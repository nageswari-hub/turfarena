(function (global) {
  const { TurfRegistry, TurfStore: S } = global;
  if (!TurfRegistry?.registerTab) {
    console.error('Team Invitations requires TurfRegistry.registerTab.');
    return;
  }

  const STATUS_BADGE = {
    PENDING: 'badge-split',
    ACCEPTED: 'badge-offpeak',
    DECLINED: 'badge-rain',
    CANCELLED: 'badge-booked'
  };

  async function apiRequest(url, options = {}) {
    const response = await fetch(url, {
      ...options,
      headers: S.getAuthHeaders(),
      cache: 'no-store'
    });
    if (!response.headers.get('content-type')?.includes('application/json')) {
      throw new Error('Team Invitations service unavailable.');
    }
    const data = await response.json();
    if (!response.ok) {
      throw new Error(data.error || 'Team invitation request failed.');
    }
    return data;
  }

  function render(container, helpers = {}) {
    const auth = S.getState().auth;
    const token = auth?.token;
    const isCaptain = auth?.user?.role === 'captain';

    if (!token) {
      container.innerHTML = '<section class="card"><h2 class="card-title">Team Invitations</h2><p class="text-sm muted">Sign in to view and manage team invitations.</p></section>';
      return;
    }

    container.innerHTML = `
      <section class="card" style="display:grid;gap:16px;">
        <div class="card-header">
          <div>
            <h2 class="card-title">Team Invitations</h2>
            <p class="card-sub">${isCaptain ? 'Search players, send invitations, and manage outgoing invites.' : 'Accept or decline invitations from team captains.'}</p>
          </div>
          <button type="button" class="btn btn-ghost btn-sm" data-refresh>Refresh</button>
        </div>

        <p role="status" class="text-sm muted" data-status>Loading invitations…</p>
        <div class="field-row" data-error-wrap hidden>
          <button type="button" class="btn btn-ghost btn-sm" data-retry>Retry</button>
        </div>

        ${isCaptain ? `
          <div class="kpi-card" style="display:grid;gap:10px;">
            <h3 class="card-title" style="margin:0;">Invite Player</h3>
            <div class="field-row" style="gap:10px;flex-wrap:wrap;align-items:end;">
              <label class="field" style="min-width:180px;">
                <span class="text-sm">Team</span>
                <select class="select" data-team-select></select>
              </label>
              <form data-player-search-form class="field-row" style="flex:1;gap:8px;flex-wrap:wrap;align-items:end;">
                <label class="field" style="flex:1;min-width:180px;">
                  <span class="text-sm">Search Players</span>
                  <input class="input" type="search" name="search" placeholder="Name, sport, or position…" maxlength="100" />
                </label>
                <button type="submit" class="btn btn-primary btn-sm">Search</button>
              </form>
            </div>
            <div data-player-results style="display:grid;gap:8px;"></div>
          </div>
        ` : ''}

        <div>
          <h3 class="card-title" style="margin-bottom:8px;">Incoming Invitations</h3>
          <div data-incoming style="display:grid;gap:10px;"></div>
        </div>

        ${isCaptain ? `
          <div>
            <h3 class="card-title" style="margin-bottom:8px;">Outgoing Invitations</h3>
            <div data-outgoing style="display:grid;gap:10px;"></div>
          </div>
        ` : ''}
      </section>`;

    const statusEl = container.querySelector('[data-status]');
    const errorWrap = container.querySelector('[data-error-wrap]');
    const retryBtn = container.querySelector('[data-retry]');
    const refreshBtn = container.querySelector('[data-refresh]');
    const incomingEl = container.querySelector('[data-incoming]');
    const outgoingEl = container.querySelector('[data-outgoing]');
    const teamSelect = container.querySelector('[data-team-select]');
    const playerSearchForm = container.querySelector('[data-player-search-form]');
    const playerResultsEl = container.querySelector('[data-player-results]');
    const current = () => incomingEl.isConnected && S.getState().auth?.token === token;

    let stateData = { incoming: [], outgoing: [], teams: [] };
    let players = [];

    function drawTeams() {
      if (!teamSelect) return;
      const esc = S.escapeHTML;
      const previous = teamSelect.value;
      if (!stateData.teams.length) {
        teamSelect.innerHTML = '<option value="">No teams found</option>';
        teamSelect.disabled = true;
        return;
      }
      teamSelect.disabled = false;
      teamSelect.innerHTML = stateData.teams
        .map(t => `<option value="${esc(t.id)}">${esc(t.name)} (${esc(t.sport)})</option>`)
        .join('');
      if (previous && stateData.teams.some(t => t.id === previous)) {
        teamSelect.value = previous;
      }
    }

    function drawPlayerResults() {
      if (!playerResultsEl) return;
      const esc = S.escapeHTML;
      if (!stateData.teams.length) {
        playerResultsEl.innerHTML = '<p class="text-sm muted">Create a team in My Team &amp; Roster before sending invitations.</p>';
        return;
      }
      if (!players.length) {
        playerResultsEl.innerHTML = '<p class="text-sm muted">No matching players found. Search above to invite a player.</p>';
        return;
      }
      const selectedTeamId = teamSelect?.value;
      const selectedTeam = stateData.teams.find(t => t.id === selectedTeamId);
      const memberSet = new Set(selectedTeam?.memberIds || []);
      const pendingSet = new Set(
        stateData.outgoing
          .filter(inv => inv.teamId === selectedTeamId && inv.status === 'PENDING')
          .map(inv => inv.receiverId)
      );

      playerResultsEl.innerHTML = players.map(p => {
        const isMember = memberSet.has(p.id);
        const isPending = pendingSet.has(p.id);
        const meta = [p.preferredSport, p.playingPosition].filter(Boolean).join(' · ') || 'Registered player';
        return `
          <div class="card-header" style="padding:8px 10px;border:1px solid var(--border);border-radius:var(--radius-sm);gap:8px;flex-wrap:wrap;">
            <div>
              <strong>${esc(p.name)}</strong>
              <span class="text-sm muted"> — ${esc(meta)}</span>
            </div>
            <button type="button" class="btn btn-primary btn-sm"
              data-send-invite="${esc(p.id)}"
              ${isMember || isPending || !selectedTeamId ? 'disabled' : ''}>
              ${isMember ? 'Already Member' : isPending ? 'Pending' : 'Send Invitation'}
            </button>
          </div>`;
      }).join('');
    }

    function drawInvitations() {
      const esc = S.escapeHTML;

      if (!stateData.incoming.length) {
        incomingEl.innerHTML = '<p class="text-sm muted">No incoming invitations.</p>';
      } else {
        incomingEl.innerHTML = stateData.incoming.map(inv => {
          const badgeClass = STATUS_BADGE[inv.status] || 'badge-booked';
          const isPending = inv.status === 'PENDING';
          return `
            <article class="kpi-card" style="display:grid;gap:8px;">
              <div class="card-header" style="gap:8px;flex-wrap:wrap;">
                <div>
                  <strong>${esc(inv.teamName || 'Team')}</strong>
                  <div class="text-sm muted">${esc(inv.sport)} · Invited by ${esc(inv.senderName || 'Captain')}</div>
                </div>
                <span class="badge ${badgeClass}">${esc(inv.status)}</span>
              </div>
              ${isPending ? `
                <div class="field-row" style="gap:8px;flex-wrap:wrap;">
                  <button type="button" class="btn btn-primary btn-sm" data-respond="${esc(inv.id)}" data-action="ACCEPTED">Accept</button>
                  <button type="button" class="btn btn-ghost btn-sm" data-respond="${esc(inv.id)}" data-action="DECLINED">Decline</button>
                </div>
              ` : ''}
            </article>`;
        }).join('');
      }

      if (outgoingEl) {
        if (!stateData.outgoing.length) {
          outgoingEl.innerHTML = '<p class="text-sm muted">No outgoing invitations sent yet.</p>';
        } else {
          outgoingEl.innerHTML = stateData.outgoing.map(inv => {
            const badgeClass = STATUS_BADGE[inv.status] || 'badge-booked';
            const isPending = inv.status === 'PENDING';
            return `
              <article class="kpi-card" style="display:grid;gap:8px;">
                <div class="card-header" style="gap:8px;flex-wrap:wrap;">
                  <div>
                    <strong>${esc(inv.receiverName || 'Player')}</strong>
                    <div class="text-sm muted">${esc(inv.teamName || 'Team')}${inv.receiverPosition ? ' · ' + esc(inv.receiverPosition) : ''}</div>
                  </div>
                  <span class="badge ${badgeClass}">${esc(inv.status)}</span>
                </div>
                ${isPending ? `
                  <div class="field-row" style="gap:8px;">
                    <button type="button" class="btn btn-ghost btn-sm" data-cancel="${esc(inv.id)}">Cancel</button>
                  </div>
                ` : ''}
              </article>`;
          }).join('');
        }
      }
    }

    async function loadInvitations() {
      if (!current()) return;
      errorWrap.hidden = true;
      refreshBtn.disabled = true;
      statusEl.textContent = 'Loading invitations…';

      try {
        const requests = [apiRequest('/api/m1/team-invitations')];
        if (isCaptain) {
          const term = playerSearchForm?.elements.search.value.trim() || '';
          const q = term ? `?search=${encodeURIComponent(term)}` : '';
          requests.push(apiRequest('/api/m1/team-invitations/players' + q));
        }

        const [invData, playerData] = await Promise.all(requests);
        if (!current()) return;

        stateData = {
          incoming: invData.incoming || [],
          outgoing: invData.outgoing || [],
          teams: invData.teams || []
        };
        if (playerData) players = playerData.players || [];

        drawTeams();
        drawPlayerResults();
        drawInvitations();
        statusEl.textContent = 'Invitations up to date.';
      } catch (err) {
        if (!current()) return;
        statusEl.textContent = err.message || 'Could not load invitations.';
        errorWrap.hidden = false;
      } finally {
        if (current()) refreshBtn.disabled = false;
      }
    }

    async function searchPlayers(term) {
      if (!current() || !isCaptain) return;
      statusEl.textContent = term ? `Searching players for "${term}"…` : 'Loading players…';
      try {
        const q = term ? `?search=${encodeURIComponent(term)}` : '';
        const data = await apiRequest('/api/m1/team-invitations/players' + q);
        if (!current()) return;
        players = data.players || [];
        drawPlayerResults();
        statusEl.textContent = `Found ${players.length} player${players.length === 1 ? '' : 's'}.`;
      } catch (err) {
        if (!current()) return;
        statusEl.textContent = err.message || 'Player search failed.';
      }
    }

    async function sendInvitation(receiverId, button) {
      if (!current()) return;
      const teamId = teamSelect?.value;
      if (!teamId) {
        statusEl.textContent = 'Select a team first.';
        return;
      }
      button.disabled = true;
      statusEl.textContent = 'Sending invitation…';
      try {
        await apiRequest('/api/m1/team-invitations', {
          method: 'POST',
          body: JSON.stringify({ teamId, receiverId })
        });
        if (!current()) return;
        if (typeof helpers.toast === 'function') helpers.toast('Invitation sent.');
        await loadInvitations();
      } catch (err) {
        if (!current()) return;
        button.disabled = false;
        statusEl.textContent = err.message || 'Could not send invitation.';
      }
    }

    async function respondInvitation(id, action, button) {
      if (!current()) return;
      button.disabled = true;
      statusEl.textContent = action === 'ACCEPTED' ? 'Accepting invitation…' : 'Declining invitation…';
      try {
        await apiRequest(`/api/m1/team-invitations/${encodeURIComponent(id)}/respond`, {
          method: 'PATCH',
          body: JSON.stringify({ status: action })
        });
        if (!current()) return;
        if (typeof helpers.toast === 'function') {
          helpers.toast(action === 'ACCEPTED' ? 'Invitation accepted!' : 'Invitation declined.');
        }
        await loadInvitations();
      } catch (err) {
        if (!current()) return;
        button.disabled = false;
        statusEl.textContent = err.message || 'Could not update invitation.';
      }
    }

    async function cancelInvitation(id, button) {
      if (!current()) return;
      button.disabled = true;
      statusEl.textContent = 'Cancelling invitation…';
      try {
        await apiRequest(`/api/m1/team-invitations/${encodeURIComponent(id)}/cancel`, {
          method: 'PATCH',
          body: JSON.stringify({})
        });
        if (!current()) return;
        if (typeof helpers.toast === 'function') helpers.toast('Invitation cancelled.');
        await loadInvitations();
      } catch (err) {
        if (!current()) return;
        button.disabled = false;
        statusEl.textContent = err.message || 'Could not cancel invitation.';
      }
    }

    container.addEventListener('click', event => {
      const sendBtn = event.target.closest('[data-send-invite]');
      if (sendBtn) {
        sendInvitation(sendBtn.dataset.sendInvite, sendBtn);
        return;
      }
      const respondBtn = event.target.closest('[data-respond]');
      if (respondBtn) {
        respondInvitation(respondBtn.dataset.respond, respondBtn.dataset.action, respondBtn);
        return;
      }
      const cancelBtn = event.target.closest('[data-cancel]');
      if (cancelBtn) {
        cancelInvitation(cancelBtn.dataset.cancel, cancelBtn);
      }
    });

    if (playerSearchForm) {
      playerSearchForm.addEventListener('submit', event => {
        event.preventDefault();
        searchPlayers(playerSearchForm.elements.search.value.trim());
      });
    }
    if (teamSelect) {
      teamSelect.addEventListener('change', drawPlayerResults);
    }

    refreshBtn.addEventListener('click', loadInvitations);
    retryBtn.addEventListener('click', loadInvitations);
    loadInvitations();
  }

  TurfRegistry.registerTab({ id: 'm1-f35-team-invitations', label: 'Team Invitations', render });
})(window);

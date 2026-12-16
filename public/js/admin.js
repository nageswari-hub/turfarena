(function (global) {
  const S = global.TurfStore;
  let activeMatchId = null;

  function getTabs(state) {
    const liveCount = state.tournament.matches.filter((m) => m.status === 'live').length;
    const pendingCount = (state.tournament.registeredTeams || []).filter((t) => t.status === 'pending').length;
    return [
      { id: 'scorecard', label: 'Live Match Scorecard Console', badge: liveCount ? 'LIVE' : '', badgeType: liveCount ? 'live' : '' },
      { id: 'approvals', label: 'Team Approvals', badge: pendingCount ? String(pendingCount) : '', badgeType: pendingCount ? 'live' : '' },
      { id: 'bracket', label: 'Tournament Bracket Generator', badge: `${state.tournament.format} Teams` }
    ];
  }

  function render(tab, container, helpers) {
    if (tab === 'bracket') {
      renderBracketGenerator(container, helpers);
    } else if (tab === 'approvals') {
      renderTeamApprovals(container, helpers);
    } else {
      renderScorecardConsole(container, helpers);
    }
  }

  function renderScorecardConsole(container, helpers) {
    const state = S.getState();
    const trn = state.tournament;
    if (!activeMatchId || !trn.matches.some((m) => m.id === activeMatchId)) {
      const preferred =
        trn.matches.find((m) => m.status === 'live') ||
        trn.matches.find((m) => m.status === 'scheduled') ||
        trn.matches[0];
      activeMatchId = preferred ? preferred.id : null;
    }

    const match = trn.matches.find((m) => m.id === activeMatchId);

    const matchSelector = trn.matches
      .map(
        (m) => `
        <option value="${m.id}" ${m.id === activeMatchId ? 'selected' : ''}>
          Match #${m.matchNo} (${m.roundLabel}): ${m.teamA} vs ${m.teamB} [${m.status.toUpperCase()}]
        </option>
      `
      )
      .join('');

    const isReady = match && !match.teamA.startsWith('TBD') && !match.teamB.startsWith('TBD');
    const isCompleted = match && match.status === 'completed';

    container.innerHTML = `
      <div class="card">
        <div class="card-header">
          <div>
            <h2 class="card-title">Live Match Scorecard Console</h2>
            <p class="card-sub">${S.escapeHTML(trn.name)} • Updates reflect live in the Player / Captain Tournament Hub.</p>
          </div>
          <div class="field" style="min-width:290px;">
            <label>Select Fixture</label>
            <select class="select" id="adminMatchSelect">${matchSelector}</select>
          </div>
        </div>

        ${
          match
            ? `
          <div class="scoreboard-hero" style="margin-bottom:16px;">
            <div>
              <div class="muted text-sm">Side A</div>
              <h2 style="margin:6px 0 10px;">${S.escapeHTML(match.teamA)}</h2>
              <div style="display:flex; justify-content:center; gap:8px;">
                <button class="btn btn-ghost btn-sm" data-score="A:-1" ${!isReady || isCompleted ? 'disabled' : ''}>-1</button>
                <button class="btn btn-primary btn-sm" data-score="A:1" ${!isReady || isCompleted ? 'disabled' : ''}>+1 Goal/Pt</button>
              </div>
            </div>

            <div>
              <span class="badge ${match.status === 'live' ? 'badge-live' : match.status === 'completed' ? 'badge-offpeak' : 'badge-booked'}" style="margin-bottom:8px;">
                ${match.status.toUpperCase()}
              </span>
              <div class="score-big">${match.scoreA} : ${match.scoreB}</div>
              <div class="text-sm muted" style="margin-top:8px;">
                ${S.escapeHTML(S.getTurf(match.turfId).name.split('—')[0].trim())} • ${S.formatHour(match.hour)}
              </div>
            </div>

            <div>
              <div class="muted text-sm">Side B</div>
              <h2 style="margin:6px 0 10px;">${S.escapeHTML(match.teamB)}</h2>
              <div style="display:flex; justify-content:center; gap:8px;">
                <button class="btn btn-ghost btn-sm" data-score="B:-1" ${!isReady || isCompleted ? 'disabled' : ''}>-1</button>
                <button class="btn btn-primary btn-sm" data-score="B:1" ${!isReady || isCompleted ? 'disabled' : ''}>+1 Goal/Pt</button>
              </div>
            </div>
          </div>

          <div style="display:flex; justify-content:space-between; flex-wrap:wrap; gap:10px; margin-bottom:16px;">
            <div style="display:flex; gap:8px; flex-wrap:wrap;">
              <button class="btn btn-danger btn-sm" id="setLiveBtn" ${!isReady || isCompleted || match.status === 'live' ? 'disabled' : ''}>Go Live</button>
              <button class="btn btn-violet btn-sm" id="finalizeMatchBtn" ${!isReady || isCompleted ? 'disabled' : ''}>Finalize Match &amp; Advance Winner</button>
            </div>
            ${
              match.winner
                ? `<div class="badge badge-offpeak" style="font-size:12px;">Winner: ${S.escapeHTML(match.winner)}</div>`
                : ''
            }
          </div>

          <div class="grid-2">
            <div class="card" style="background:var(--bg-elevated);">
              <h3 class="card-title" style="margin-bottom:10px;">Log Match Event</h3>
              <form id="eventForm" style="display:flex; flex-direction:column; gap:10px;">
                <div class="field-row">
                  <div class="field" style="flex:1; min-width:90px;">
                    <label>Minute</label>
                    <input class="input" type="number" min="1" max="120" id="evMin" value="25" />
                  </div>
                  <div class="field" style="flex:2;">
                    <label>Event Type</label>
                    <select class="select" id="evType">
                      <option value="Goal">Goal (+1 score)</option>
                      <option value="Penalty Goal">Penalty Goal (+1 score)</option>
                      <option value="Yellow Card">Yellow Card</option>
                      <option value="Red Card">Red Card</option>
                      <option value="MVP Highlight">MVP Highlight</option>
                    </select>
                  </div>
                </div>
                <div class="field">
                  <label>Team</label>
                  <select class="select" id="evTeam">
                    <option value="${S.escapeHTML(match.teamA)}">${S.escapeHTML(match.teamA)}</option>
                    <option value="${S.escapeHTML(match.teamB)}">${S.escapeHTML(match.teamB)}</option>
                  </select>
                </div>
                <div class="field">
                  <label>Player / Detail</label>
                  <input class="input" id="evDetail" placeholder="e.g., Arjun Kapoor (Top corner)" />
                </div>
                <button type="submit" class="btn btn-primary" ${!isReady || isCompleted ? 'disabled' : ''}>Add Event to Scorecard</button>
              </form>
            </div>

            <div class="card" style="background:var(--bg-elevated);">
              <h3 class="card-title" style="margin-bottom:10px;">Live Event Timeline</h3>
              <div class="event-feed">
                ${
                  match.events.length
                    ? [...match.events]
                        .reverse()
                        .map(
                          (ev) => `
                      <div class="event-item">
                        <span><strong>${ev.minute}'</strong> ${S.escapeHTML(ev.type)} — ${S.escapeHTML(ev.detail)}</span>
                        <span class="badge badge-tournament">${S.escapeHTML(ev.team)}</span>
                      </div>
                    `
                        )
                        .join('')
                    : '<div class="text-sm muted">No events logged for this match yet.</div>'
                }
              </div>
            </div>
          </div>
        `
            : '<div class="muted">Generate a tournament bracket first.</div>'
        }
      </div>
    `;

    container.querySelector('#adminMatchSelect').addEventListener('change', (e) => {
      activeMatchId = e.target.value;
      helpers.rerender();
    });

    container.querySelectorAll('[data-score]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const [side, deltaStr] = btn.dataset.score.split(':');
        S.updateMatchScore(match.id, side, Number(deltaStr));
      });
    });

    const liveBtn = container.querySelector('#setLiveBtn');
    if (liveBtn) {
      liveBtn.addEventListener('click', () => {
        S.setMatchStatus(match.id, 'live');
        helpers.toast(`Match #${match.matchNo} is now LIVE!`);
      });
    }

    const finBtn = container.querySelector('#finalizeMatchBtn');
    if (finBtn) {
      finBtn.addEventListener('click', () => {
        const res = S.finalizeMatch(match.id);
        if (res && res.tie) {
          openTiebreakModal(match, helpers);
        } else if (res) {
          helpers.toast(`${res.match.winner} wins Match #${match.matchNo} and advances!`);
        }
      });
    }

    const evForm = container.querySelector('#eventForm');
    if (evForm) {
      evForm.addEventListener('submit', (e) => {
        e.preventDefault();
        S.addMatchEvent(match.id, {
          minute: container.querySelector('#evMin').value,
          type: container.querySelector('#evType').value,
          team: container.querySelector('#evTeam').value,
          detail: container.querySelector('#evDetail').value.trim() || 'Key play'
        });
        helpers.toast('Match event added to live scorecard!');
      });
    }
  }

  function openTiebreakModal(match, helpers) {
    helpers.openModal(`
      <div class="modal-header">
        <div>
          <h3 style="margin:0;">Tie-Breaker / Penalty Shootout</h3>
          <div class="text-sm muted">Scores are level (${match.scoreA} - ${match.scoreB}). Select shootout winner:</div>
        </div>
        <button class="btn btn-ghost btn-sm" id="closeModalBtn">Close</button>
      </div>
      <div style="display:flex; gap:10px;">
        <button class="btn btn-primary" style="flex:1;" id="tieWinA">${S.escapeHTML(match.teamA)} Wins</button>
        <button class="btn btn-primary" style="flex:1;" id="tieWinB">${S.escapeHTML(match.teamB)} Wins</button>
      </div>
    `);

    document.getElementById('tieWinA').addEventListener('click', () => {
      S.finalizeMatch(match.id, match.teamA);
      helpers.closeModal();
      helpers.toast(`${match.teamA} advances via shootout!`);
    });
    document.getElementById('tieWinB').addEventListener('click', () => {
      S.finalizeMatch(match.id, match.teamB);
      helpers.closeModal();
      helpers.toast(`${match.teamB} advances via shootout!`);
    });
  }

  function renderTeamApprovals(container, helpers) {
    const state = S.getState();
    const trn = state.tournament;
    const teams = trn.registeredTeams || [];
    const pendingCount = teams.filter((t) => t.status === 'pending').length;
    const approvedCount = teams.filter((t) => t.status === 'approved').length;
    const rejectedCount = teams.filter((t) => t.status === 'rejected').length;

    container.innerHTML = `
      <div class="card">
        <div class="card-header">
          <div>
            <h2 class="card-title">Pending Team Approvals</h2>
            <p class="card-sub">${S.escapeHTML(trn.name)} • Review registrations, verify entry payments, and approve eligible teams.</p>
          </div>
          <div style="display:flex; gap:8px; flex-wrap:wrap;">
            <span class="badge badge-booked">Pending: ${pendingCount}</span>
            <span class="badge badge-offpeak">Approved: ${approvedCount}</span>
            <span class="badge badge-live">Rejected: ${rejectedCount}</span>
          </div>
        </div>

        ${
          teams.length === 0
            ? '<div class="muted text-sm" style="padding:16px 0;">No team registrations in the approval queue yet.</div>'
            : `<div style="display:flex; flex-direction:column; gap:10px;">
                ${teams
                  .map((t) => {
                    const teamId = t._id || t.id;
                    const regDate = t.createdAt ? new Date(t.createdAt).toLocaleDateString() : 'N/A';
                    const statusBadge =
                      t.status === 'approved'
                        ? 'badge-offpeak'
                        : t.status === 'rejected'
                          ? 'badge-live'
                          : 'badge-booked';
                    return `
                      <div class="card" style="background:var(--bg-elevated); padding:12px 14px; display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:12px;">
                        <div>
                          <div style="font-weight:700; font-size:15px;">${S.escapeHTML(t.teamName)}</div>
                          <div class="text-sm muted">Captain: ${S.escapeHTML(t.captain)} • Registered: ${S.escapeHTML(regDate)}</div>
                          <div style="display:flex; gap:6px; margin-top:6px; flex-wrap:wrap;">
                            <span class="badge ${t.paidEntry ? 'badge-offpeak' : 'badge-booked'}">${t.paidEntry ? 'Entry Paid' : 'Payment Unverified'}</span>
                            <span class="badge ${statusBadge}">${S.escapeHTML(t.status.toUpperCase())}</span>
                          </div>
                        </div>
                        <div style="display:flex; gap:8px; flex-wrap:wrap;">
                          <button class="btn btn-ghost btn-sm" data-team-detail="${S.escapeHTML(teamId)}">View Details</button>
                          <button class="btn btn-ghost btn-sm" data-team-paid="${S.escapeHTML(teamId)}" data-paid="${t.paidEntry ? '1' : '0'}">${t.paidEntry ? 'Mark Unpaid' : 'Verify Payment'}</button>
                          <button class="btn btn-primary btn-sm" data-team-approve="${S.escapeHTML(teamId)}" ${t.status === 'approved' ? 'disabled' : ''}>Approve</button>
                          <button class="btn btn-danger btn-sm" data-team-reject="${S.escapeHTML(teamId)}" ${t.status === 'rejected' ? 'disabled' : ''}>Reject</button>
                        </div>
                      </div>
                    `;
                  })
                  .join('')}
              </div>`
        }
      </div>
    `;

    container.querySelectorAll('[data-team-approve]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        try {
          await S.updateTeamApproval(trn.id, btn.dataset.teamApprove, 'approved');
          helpers.toast('Team approved and eligible for bracket!');
        } catch (err) {
          helpers.toast(err?.message || 'Failed to approve team.', 'error');
        }
      });
    });

    container.querySelectorAll('[data-team-reject]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        if (!window.confirm('Are you sure you want to reject this team registration?')) return;
        try {
          await S.updateTeamApproval(trn.id, btn.dataset.teamReject, 'rejected');
          helpers.toast('Team registration rejected.');
        } catch (err) {
          helpers.toast(err?.message || 'Failed to reject team.', 'error');
        }
      });
    });

    container.querySelectorAll('[data-team-paid]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const nextPaid = btn.dataset.paid !== '1';
        try {
          await S.updateTeamApproval(trn.id, btn.dataset.teamPaid, undefined, nextPaid);
          helpers.toast(nextPaid ? 'Entry payment verified.' : 'Entry payment marked unpaid.');
        } catch (err) {
          helpers.toast(err?.message || 'Failed to update payment status.', 'error');
        }
      });
    });

    container.querySelectorAll('[data-team-detail]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const team = teams.find((t) => (t._id || t.id) === btn.dataset.teamDetail);
        if (!team) return;
        helpers.openModal(`
          <div class="modal-head">
            <h3 class="card-title">${S.escapeHTML(team.teamName)}</h3>
            <button class="btn btn-ghost btn-sm" data-close-modal>Close</button>
          </div>
          <div style="display:flex; flex-direction:column; gap:8px; margin-top:12px;">
            <div><strong>Captain:</strong> ${S.escapeHTML(team.captain)}</div>
            <div><strong>Approval Status:</strong> ${S.escapeHTML(team.status.toUpperCase())}</div>
            <div><strong>Entry Payment:</strong> ${team.paidEntry ? 'Paid & Verified' : 'Unverified / Unpaid'}</div>
            <div><strong>Registered At:</strong> ${team.createdAt ? new Date(team.createdAt).toLocaleString() : 'N/A'}</div>
            <div><strong>Last Updated:</strong> ${team.updatedAt ? new Date(team.updatedAt).toLocaleString() : 'N/A'}</div>
          </div>
        `);
      });
    });
  }

  function renderBracketGenerator(container, helpers) {
    const state = S.getState();
    const trn = state.tournament;

    const roundsMap = new Map();
    trn.matches.forEach((m) => {
      if (!roundsMap.has(m.round)) roundsMap.set(m.round, { label: m.roundLabel, matches: [] });
      roundsMap.get(m.round).matches.push(m);
    });

    const bracketHtml = Array.from(roundsMap.values())
      .map(
        (round) => `
        <div class="bracket-round">
          <div class="bracket-round-title">${S.escapeHTML(round.label)}</div>
          <div class="bracket-matches">
            ${round.matches
              .map(
                (m) => `
              <div class="match-box ${m.status === 'live' ? 'live' : ''}">
                <div class="match-head">
                  <span>Match #${m.matchNo} • ${S.formatHour(m.hour)}</span>
                  <button class="btn btn-ghost btn-sm" style="padding:2px 7px; font-size:11px;" data-jump-match="${m.id}">Score</button>
                </div>
                <div class="team-line ${m.winner === m.teamA ? 'winner' : ''}">
                  <span>${S.escapeHTML(m.teamA)}</span>
                  <span class="team-score">${m.scoreA}</span>
                </div>
                <div class="team-line ${m.winner === m.teamB ? 'winner' : ''}">
                  <span>${S.escapeHTML(m.teamB)}</span>
                  <span class="team-score">${m.scoreB}</span>
                </div>
              </div>
            `
              )
              .join('')}
          </div>
        </div>
      `
      )
      .join('');

    container.innerHTML = `
      <div class="card">
        <div class="card-header">
          <div>
            <h2 class="card-title">Tournament Bracket Generator</h2>
            <p class="card-sub">Auto-generate a 4-team or 8-team knockout bracket and reserve turf slots automatically.</p>
          </div>
        </div>
        <form id="bracketGenForm" style="display:flex; flex-direction:column; gap:12px;">
          <div class="field-row">
            <div class="field" style="flex:2;">
              <label>Tournament Name</label>
              <input class="input" id="trnNameInput" value="${S.escapeHTML(trn.name)}" />
            </div>
            <div class="field" style="flex:1;">
              <label>Sport / Format</label>
              <input class="input" id="trnSportInput" value="${S.escapeHTML(trn.sport)}" />
            </div>
            <div class="field">
              <label>Bracket Size</label>
              <select class="select" id="trnFormatSelect">
                <option value="8" ${trn.format === 8 ? 'selected' : ''}>8-Team Knockout</option>
                <option value="4" ${trn.format === 4 ? 'selected' : ''}>4-Team Knockout</option>
              </select>
            </div>
          </div>

          <div class="field-row">
            <div class="field" style="flex:1;">
              <label>Host Turf (auto-reserves slots)</label>
              <select class="select" id="trnTurfSelect">
                ${state.turfs
                  .map(
                    (t) =>
                      `<option value="${t.id}" ${t.id === trn.turfId ? 'selected' : ''}>${S.escapeHTML(t.name)}</option>`
                  )
                  .join('')}
              </select>
            </div>
            <div class="field">
              <label>Tournament Date</label>
              <input class="input" type="date" id="trnDateInput" value="${S.escapeHTML(trn.date)}" />
            </div>
            <label style="display:flex; align-items:center; gap:8px; font-size:13px; padding-bottom:8px; cursor:pointer;">
              <input type="checkbox" id="trnShuffleInput" checked />
              Randomize Seeding
            </label>
          </div>

          <div class="field">
            <label>Teams (one per line)</label>
            <textarea class="input" rows="4" id="trnTeamsInput">${S.escapeHTML(trn.teams.join('\n'))}</textarea>
          </div>

          <div>
            <button type="submit" class="btn btn-violet">Generate New Bracket &amp; Reserve Turf Slots</button>
          </div>
        </form>
      </div>

      <div class="card">
        <div class="card-header">
          <div>
            <h2 class="card-title">Generated Bracket Preview</h2>
            <p class="card-sub">Click "Score" on any fixture to jump directly to its Live Scorecard Console.</p>
          </div>
        </div>
        <div class="bracket-scroll">
          <div class="bracket-board">${bracketHtml}</div>
        </div>
      </div>
    `;

    container.querySelector('#bracketGenForm').addEventListener('submit', (e) => {
      e.preventDefault();
      const rawTeams = container.querySelector('#trnTeamsInput').value.split(/[\n,]+/);
      const created = S.generateBracket({
        name: container.querySelector('#trnNameInput').value.trim(),
        sport: container.querySelector('#trnSportInput').value.trim(),
        format: Number(container.querySelector('#trnFormatSelect').value),
        turfId: container.querySelector('#trnTurfSelect').value,
        date: container.querySelector('#trnDateInput').value,
        teams: rawTeams,
        shuffle: container.querySelector('#trnShuffleInput').checked
      });
      activeMatchId = created.matches[0] ? created.matches[0].id : null;
      helpers.toast(`Generated ${created.format}-team bracket for ${created.name}!`);
    });

    container.querySelectorAll('[data-jump-match]').forEach((btn) => {
      btn.addEventListener('click', () => {
        activeMatchId = btn.dataset.jumpMatch;
        helpers.switchTab('scorecard');
      });
    });
  }

  global.AdminDashboard = { getTabs, render };
})(window);

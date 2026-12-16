(function (global) {
  const S = global.TurfStore;
  let activeMatchId = null;

  function getTabs(state) {
    const liveCount = state.tournament.matches.filter((m) => m.status === 'live').length;
    const pendingCount = (state.tournament.registeredTeams || []).filter((t) => t.status === 'pending').length;
    const approvedCount = (state.tournament.registeredTeams || []).filter((t) => t.status === 'approved').length;
    return [
      { id: 'scorecard', label: 'Live Match Scorecard Console', badge: liveCount ? 'LIVE' : '', badgeType: liveCount ? 'live' : '' },
      { id: 'approvals', label: 'Team Approvals', badge: pendingCount ? String(pendingCount) : '', badgeType: pendingCount ? 'live' : '' },
      { id: 'seeding', label: 'Team Seeding', badge: `${approvedCount}` },
      { id: 'bracket', label: 'Tournament Bracket Generator', badge: `${state.tournament.format} Teams` }
    ];
  }

  function render(tab, container, helpers) {
    if (tab === 'bracket') {
      renderBracketGenerator(container, helpers);
    } else if (tab === 'approvals') {
      renderTeamApprovals(container, helpers);
    } else if (tab === 'seeding') {
      renderTeamSeeding(container, helpers);
    } else {
      renderScorecardConsole(container, helpers);
    }
  }

  function renderScorecardConsole(container, helpers) {
    const state = S.getState();
    const trn = state.tournament;
    const isCricket =
      trn.rulebook?.scoringType === 'runs' ||
      (!trn.rulebook?.scoringType && String(trn.sport || '').toLowerCase().includes('cricket'));
    const scoringType = isCricket ? 'runs' : 'goals';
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
              <div style="display:flex; justify-content:center; gap:8px; flex-wrap:wrap;">
                <button class="btn btn-ghost btn-sm" data-score="A:-1" ${!isReady || isCompleted ? 'disabled' : ''}>-1</button>
                ${
                  scoringType === 'runs'
                    ? `<button class="btn btn-primary btn-sm" data-score="A:1" ${!isReady || isCompleted ? 'disabled' : ''}>+1 Run</button>
                       <button class="btn btn-primary btn-sm" data-score="A:4" ${!isReady || isCompleted ? 'disabled' : ''}>+4 Runs</button>
                       <button class="btn btn-primary btn-sm" data-score="A:6" ${!isReady || isCompleted ? 'disabled' : ''}>+6 Runs</button>`
                    : `<button class="btn btn-primary btn-sm" data-score="A:1" ${!isReady || isCompleted ? 'disabled' : ''}>+1 Goal</button>`
                }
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
              <div style="display:flex; justify-content:center; gap:8px; flex-wrap:wrap;">
                <button class="btn btn-ghost btn-sm" data-score="B:-1" ${!isReady || isCompleted ? 'disabled' : ''}>-1</button>
                ${
                  scoringType === 'runs'
                    ? `<button class="btn btn-primary btn-sm" data-score="B:1" ${!isReady || isCompleted ? 'disabled' : ''}>+1 Run</button>
                       <button class="btn btn-primary btn-sm" data-score="B:4" ${!isReady || isCompleted ? 'disabled' : ''}>+4 Runs</button>
                       <button class="btn btn-primary btn-sm" data-score="B:6" ${!isReady || isCompleted ? 'disabled' : ''}>+6 Runs</button>`
                    : `<button class="btn btn-primary btn-sm" data-score="B:1" ${!isReady || isCompleted ? 'disabled' : ''}>+1 Goal</button>`
                }
              </div>
            </div>
          </div>

          <div style="display:flex; justify-content:space-between; flex-wrap:wrap; gap:10px; margin-bottom:16px;">
            <div style="display:flex; gap:8px; flex-wrap:wrap;">
              <button class="btn btn-danger btn-sm" id="setLiveBtn" ${!isReady || isCompleted || match.status === 'live' ? 'disabled' : ''}>Go Live</button>
              <button class="btn btn-ghost btn-sm" id="undoScoreBtn" ${!isReady || isCompleted || !(match.scoreHistory || []).some((h) => !h.undone) ? 'disabled' : ''}>Undo Last Score</button>
              <button class="btn btn-violet btn-sm" id="finalizeMatchBtn" ${!isReady || isCompleted ? 'disabled' : ''}>Finalize Match &amp; Advance Winner</button>
            </div>
            ${
              match.winner
                ? `<div class="badge badge-offpeak" style="font-size:12px;">Winner: ${S.escapeHTML(match.winner)}</div>`
                : ''
            }
          </div>

          <div class="card" style="background:var(--bg-elevated); margin-bottom:16px; padding:12px;">
            <div style="font-weight:700; margin-bottom:8px;">Officials Assignment</div>
            <div class="field-row" style="align-items:flex-end; margin-bottom:10px;">
              <div class="field" style="flex:2;">
                <label>Official (Email or ID)</label>
                <input class="input" id="officialIdInput" placeholder="referee@turfarena.local" />
              </div>
              <div class="field" style="flex:1;">
                <label>Role</label>
                <select class="select" id="officialRoleSelect">
                  <option value="Referee">Referee</option>
                  <option value="Assistant Referee">Assistant Referee</option>
                  <option value="Umpire">Umpire</option>
                  <option value="Scorer">Scorer</option>
                </select>
              </div>
              <button type="button" class="btn btn-primary btn-sm" id="assignOfficialBtn">Assign Official</button>
            </div>
            ${
              (match.officials || []).length
                ? `<div style="display:flex; flex-direction:column; gap:6px;">
                    ${match.officials
                      .map(
                        (o) => `
                      <div class="text-sm" style="display:flex; justify-content:space-between; align-items:center; padding:6px 10px; background:var(--bg-card); border-radius:6px;">
                        <span><strong>${S.escapeHTML(o.name)}</strong> • ${S.escapeHTML(o.role)} <span class="badge badge-offpeak">${S.escapeHTML(o.status)}</span></span>
                        <button type="button" class="btn btn-ghost btn-sm" data-remove-official="${S.escapeHTML(o.officialId)}">Remove</button>
                      </div>
                    `
                      )
                      .join('')}
                  </div>`
                : '<div class="text-sm muted">No officials assigned to this match yet.</div>'
            }
          </div>

          <div class="card" style="background:var(--bg-elevated); margin-bottom:16px; padding:12px;">
            <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px; margin-bottom:8px;">
              <div style="font-weight:700;">Match Lifecycle State Machine</div>
              <span class="badge ${match.status === 'completed' ? 'badge-offpeak' : match.status === 'scheduled' ? 'badge-booked' : 'badge-live'}">${S.escapeHTML(match.status.replace('_', ' ').toUpperCase())}</span>
            </div>
            <div style="display:flex; gap:8px; flex-wrap:wrap; margin-bottom:8px;">
              ${match.status === 'scheduled' ? '<button type="button" class="btn btn-primary btn-sm" data-lifecycle-next="first_half" ' + (!isReady ? 'disabled' : '') + '>Kick Off (First Half)</button>' : ''}
              ${match.status === 'first_half' || match.status === 'live' ? '<button type="button" class="btn btn-ghost btn-sm" data-lifecycle-next="half_time">Half-Time</button>' : ''}
              ${match.status === 'half_time' ? '<button type="button" class="btn btn-primary btn-sm" data-lifecycle-next="second_half">Resume Second Half</button>' : ''}
              ${match.status === 'second_half' ? '<button type="button" class="btn btn-violet btn-sm" data-lifecycle-next="completed">Complete Match</button>' : ''}
              ${match.status === 'completed' ? '<span class="text-sm muted">Match completed.</span>' : ''}
            </div>
            ${
              (match.stateHistory || []).length
                ? `<div class="text-sm muted" style="display:flex; flex-direction:column; gap:2px;">
                    ${match.stateHistory
                      .map((h) => `<span>${S.escapeHTML(h.from)} → ${S.escapeHTML(h.to)} (${new Date(h.timestamp).toLocaleTimeString()})</span>`)
                      .join('')}
                  </div>`
                : ''
            }
          </div>

          ${
            match.scoreA === match.scoreB && isReady
              ? `<div class="card" style="background:var(--bg-elevated); margin-bottom:16px; padding:12px;">
                  <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px; margin-bottom:10px;">
                    <div style="font-weight:700;">${scoringType === 'runs' ? 'Super Over Tie-Breaker' : 'Penalty Shootout Tie-Breaker'}</div>
                    <div style="display:flex; gap:6px; align-items:center;">
                      ${match.tieBreaker?.suddenDeath ? '<span class="badge badge-live">SUDDEN DEATH</span>' : ''}
                      <span class="badge badge-tournament">${match.tieBreaker?.scoreA ?? 0} : ${match.tieBreaker?.scoreB ?? 0}</span>
                      ${match.tieBreaker?.winner ? `<span class="badge badge-offpeak">Winner: ${S.escapeHTML(match.tieBreaker.winner)}</span>` : ''}
                    </div>
                  </div>
                  ${
                    !match.tieBreaker?.winner
                      ? `<div style="display:flex; justify-content:space-between; flex-wrap:wrap; gap:10px; margin-bottom:10px;">
                          <div style="display:flex; gap:6px; flex-wrap:wrap; align-items:center;">
                            <span class="text-sm"><strong>${S.escapeHTML(match.teamA)}:</strong></span>
                            ${
                              scoringType === 'runs'
                                ? `<button type="button" class="btn btn-primary btn-sm" data-tb="A:run:1">+1</button>
                                   <button type="button" class="btn btn-primary btn-sm" data-tb="A:run:4">+4</button>
                                   <button type="button" class="btn btn-primary btn-sm" data-tb="A:run:6">+6</button>
                                   <button type="button" class="btn btn-danger btn-sm" data-tb="A:wicket:0">Wicket</button>`
                                : `<button type="button" class="btn btn-primary btn-sm" data-tb="A:scored:1">Scored</button>
                                   <button type="button" class="btn btn-ghost btn-sm" data-tb="A:missed:0">Missed</button>`
                            }
                          </div>
                          <div style="display:flex; gap:6px; flex-wrap:wrap; align-items:center;">
                            <span class="text-sm"><strong>${S.escapeHTML(match.teamB)}:</strong></span>
                            ${
                              scoringType === 'runs'
                                ? `<button type="button" class="btn btn-primary btn-sm" data-tb="B:run:1">+1</button>
                                   <button type="button" class="btn btn-primary btn-sm" data-tb="B:run:4">+4</button>
                                   <button type="button" class="btn btn-primary btn-sm" data-tb="B:run:6">+6</button>
                                   <button type="button" class="btn btn-danger btn-sm" data-tb="B:wicket:0">Wicket</button>`
                                : `<button type="button" class="btn btn-primary btn-sm" data-tb="B:scored:1">Scored</button>
                                   <button type="button" class="btn btn-ghost btn-sm" data-tb="B:missed:0">Missed</button>`
                            }
                          </div>
                        </div>
                        <button type="button" class="btn btn-violet btn-sm" id="finalizeTieBreakerBtn">Finalize Tie-Breaker &amp; Advance Winner</button>`
                      : ''
                  }
                </div>`
              : ''
          }

          <div class="card" style="background:var(--bg-elevated); margin-bottom:16px; padding:12px;">
            <div style="font-weight:700; margin-bottom:8px;">Match Slot &amp; Turf Conflict Checker</div>
            <div class="field-row" style="align-items:flex-end;">
              <div class="field" style="flex:2;">
                <label>Turf</label>
                <select class="select" id="slotTurfSelect" ${isCompleted ? 'disabled' : ''}>
                  ${state.turfs.map((t) => `<option value="${t.id}" ${t.id === match.turfId ? 'selected' : ''}>${S.escapeHTML(t.name)}</option>`).join('')}
                </select>
              </div>
              <div class="field" style="flex:1;">
                <label>Date</label>
                <input class="input" type="date" id="slotDateInput" value="${S.escapeHTML(match.date)}" ${isCompleted ? 'disabled' : ''} />
              </div>
              <div class="field" style="flex:1;">
                <label>Hour (0-23)</label>
                <input class="input" type="number" min="0" max="23" id="slotHourInput" value="${match.hour}" ${isCompleted ? 'disabled' : ''} />
              </div>
              <button type="button" class="btn btn-primary btn-sm" id="saveSlotBtn" ${isCompleted ? 'disabled' : ''}>Save Schedule</button>
            </div>
            <div id="slotConflictBanner" class="text-sm" style="margin-top:8px;"></div>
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
                      ${
                        scoringType === 'runs'
                          ? `<option value="+1 Run">+1 Run (+1 score)</option>
                             <option value="+4 Runs">+4 Runs (+4 score)</option>
                             <option value="+6 Runs">+6 Runs (+6 score)</option>
                             <option value="Wicket">Wicket</option>
                             <option value="MVP Highlight">MVP Highlight</option>`
                          : `<option value="goal">Goal (+1 score)</option>
                             <option value="yellow_card">Yellow Card</option>
                             <option value="red_card">Red Card</option>
                             <option value="substitution">Substitution</option>
                             <option value="Penalty Goal">Penalty Goal (+1 score)</option>`
                      }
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
                <div class="field" id="evPlayerWrap">
                  <label>Player</label>
                  <input class="input" id="evPlayerId" placeholder="Player name or ID" />
                </div>
                <div class="field-row" id="evSubWrap" style="display:none;">
                  <div class="field" style="flex:1;">
                    <label>Outgoing Player</label>
                    <input class="input" id="evOutgoingPlayer" placeholder="Outgoing player" />
                  </div>
                  <div class="field" style="flex:1;">
                    <label>Incoming Player</label>
                    <input class="input" id="evIncomingPlayer" placeholder="Incoming player" />
                  </div>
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
                        ${
                          ev._id && !ev.deleted && !isCompleted
                            ? `<button type="button" class="btn btn-ghost btn-sm" data-edit-event="${S.escapeHTML(ev._id)}">Edit</button>
                               <button type="button" class="btn btn-danger btn-sm" data-delete-event="${S.escapeHTML(ev._id)}">Delete</button>`
                            : ev.deleted
                              ? '<span class="badge badge-live">DELETED</span>'
                              : ''
                        }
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

    const assignOfficialBtn = container.querySelector('#assignOfficialBtn');
    if (assignOfficialBtn) {
      assignOfficialBtn.addEventListener('click', async () => {
        const officialId = container.querySelector('#officialIdInput').value.trim();
        const role = container.querySelector('#officialRoleSelect').value;
        if (!officialId) {
          helpers.toast('Enter an official email or ID.', 'error');
          return;
        }
        try {
          await S.assignMatchOfficial(match.id, { officialId, role });
          helpers.toast('Official assigned to match!');
        } catch (err) {
          helpers.toast(err?.message || 'Failed to assign official.', 'error');
        }
      });
    }

    container.querySelectorAll('[data-remove-official]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        try {
          await S.removeMatchOfficial(match.id, btn.dataset.removeOfficial);
          helpers.toast('Official removed from match.');
        } catch (err) {
          helpers.toast(err?.message || 'Failed to remove official.', 'error');
        }
      });
    });

    container.querySelectorAll('[data-lifecycle-next]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        try {
          await S.transitionMatchLifecycle(match.id, btn.dataset.lifecycleNext);
          helpers.toast(`Match transitioned to ${btn.dataset.lifecycleNext.replace('_', ' ')}.`);
        } catch (err) {
          helpers.toast(err?.message || 'Invalid state transition.', 'error');
        }
      });
    });

    const undoScoreBtn = container.querySelector('#undoScoreBtn');
    if (undoScoreBtn) {
      undoScoreBtn.addEventListener('click', async () => {
        if (!window.confirm('Undo the most recent score change?')) return;
        try {
          await S.undoMatchScore(match.id);
          helpers.toast('Last score action undone.');
        } catch (err) {
          helpers.toast(err?.message || 'Unable to undo score.', 'error');
        }
      });
    }

    container.querySelectorAll('[data-edit-event]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const reason = window.prompt('Enter correction reason:');
        if (!reason || !reason.trim()) return;
        const newMinute = window.prompt('Enter corrected minute (leave blank to keep current):');
        try {
          const payload = { reason: reason.trim() };
          if (newMinute && Number.isFinite(Number(newMinute))) payload.minute = Number(newMinute);
          await S.correctMatchEvent(match.id, btn.dataset.editEvent, payload);
          helpers.toast('Match event corrected!');
        } catch (err) {
          helpers.toast(err?.message || 'Failed to correct event.', 'error');
        }
      });
    });

    container.querySelectorAll('[data-delete-event]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        if (!window.confirm('Delete this match event?')) return;
        const reason = window.prompt('Enter deletion reason:');
        if (!reason || !reason.trim()) return;
        try {
          await S.deleteMatchEvent(match.id, btn.dataset.deleteEvent, reason.trim());
          helpers.toast('Match event deleted and score recalculated.');
        } catch (err) {
          helpers.toast(err?.message || 'Failed to delete event.', 'error');
        }
      });
    });

    container.querySelectorAll('[data-tb]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const [side, outcome, runsStr] = btn.dataset.tb.split(':');
        try {
          await S.recordTieBreakerAttempt(match.id, { side, outcome, runs: Number(runsStr) });
          helpers.toast('Tie-breaker attempt recorded.');
        } catch (err) {
          helpers.toast(err?.message || 'Failed to record tie-breaker attempt.', 'error');
        }
      });
    });

    const finalizeTbBtn = container.querySelector('#finalizeTieBreakerBtn');
    if (finalizeTbBtn) {
      finalizeTbBtn.addEventListener('click', async () => {
        try {
          await S.recordTieBreakerAttempt(match.id, { finalize: true });
          helpers.toast('Tie-breaker finalized and winner advanced!');
        } catch (err) {
          helpers.toast(err?.message || 'Cannot finalize tie-breaker.', 'error');
        }
      });
    }

    const slotTurf = container.querySelector('#slotTurfSelect');
    const slotDate = container.querySelector('#slotDateInput');
    const slotHour = container.querySelector('#slotHourInput');
    const saveSlotBtn = container.querySelector('#saveSlotBtn');
    const conflictBanner = container.querySelector('#slotConflictBanner');

    async function runConflictCheck() {
      if (!slotTurf || !slotDate || !slotHour || !saveSlotBtn || !conflictBanner) return;
      try {
        const res = await S.checkMatchConflict({
          turfId: slotTurf.value,
          date: slotDate.value,
          hour: Number(slotHour.value),
          excludeMatchId: match.id
        });
        if (res?.conflict) {
          conflictBanner.innerHTML = `<span class="badge badge-live">${S.escapeHTML(res.message)}</span>`;
          saveSlotBtn.disabled = true;
        } else {
          conflictBanner.innerHTML = '<span class="badge badge-offpeak">Slot Available</span>';
          saveSlotBtn.disabled = isCompleted;
        }
      } catch (err) {
        conflictBanner.innerHTML = `<span class="badge badge-live">${S.escapeHTML(err?.message || 'Unable to verify slot.')}</span>`;
        saveSlotBtn.disabled = true;
      }
    }

    if (slotTurf && slotDate && slotHour && saveSlotBtn) {
      [slotTurf, slotDate, slotHour].forEach((el) => el.addEventListener('change', runConflictCheck));
      saveSlotBtn.addEventListener('click', async () => {
        try {
          await S.updateMatchSchedule(match.id, {
            turfId: slotTurf.value,
            date: slotDate.value,
            hour: Number(slotHour.value)
          });
          helpers.toast('Match schedule updated!');
        } catch (err) {
          helpers.toast(err?.message || 'Schedule conflict detected.', 'error');
        }
      });
    }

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

  function renderTeamSeeding(container, helpers) {
    const state = S.getState();
    const trn = state.tournament;
    let approved = (trn.registeredTeams || [])
      .filter((t) => t.status === 'approved')
      .sort((a, b) => (a.seedRank ?? Number.MAX_SAFE_INTEGER) - (b.seedRank ?? Number.MAX_SAFE_INTEGER))
      .map((t) => ({ ...t }));

    function draw() {
      container.innerHTML = `
        <div class="card">
          <div class="card-header">
            <div>
              <h2 class="card-title">Manual Seed Ranking &amp; Team Ordering</h2>
              <p class="card-sub">${S.escapeHTML(trn.name)} • Only approved teams appear here. Seed #1 ranks highest.</p>
            </div>
            <button class="btn btn-primary btn-sm" id="saveSeedOrderBtn" ${approved.length === 0 ? 'disabled' : ''}>Save Seed Order</button>
          </div>
          ${
            approved.length === 0
              ? '<div class="muted text-sm" style="padding:16px 0;">No approved teams available for seeding yet.</div>'
              : `<div style="display:flex; flex-direction:column; gap:8px;">
                  ${approved
                    .map(
                      (t, idx) => `
                    <div class="card" style="background:var(--bg-elevated); padding:10px 14px; display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:10px;">
                      <div style="display:flex; align-items:center; gap:12px;">
                        <span class="badge badge-tournament" style="font-size:13px;">Seed #${idx + 1}</span>
                        <div>
                          <div style="font-weight:700;">${S.escapeHTML(t.teamName)}</div>
                          <div class="text-sm muted">Captain: ${S.escapeHTML(t.captain)}</div>
                        </div>
                      </div>
                      <div style="display:flex; align-items:center; gap:8px;">
                        <span class="badge badge-offpeak">APPROVED</span>
                        <button class="btn btn-ghost btn-sm" data-seed-up="${idx}" ${idx === 0 ? 'disabled' : ''}>Move Up</button>
                        <button class="btn btn-ghost btn-sm" data-seed-down="${idx}" ${idx === approved.length - 1 ? 'disabled' : ''}>Move Down</button>
                      </div>
                    </div>
                  `
                    )
                    .join('')}
                </div>`
          }
        </div>
      `;

      container.querySelectorAll('[data-seed-up]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const i = Number(btn.dataset.seedUp);
          if (i <= 0) return;
          [approved[i - 1], approved[i]] = [approved[i], approved[i - 1]];
          draw();
        });
      });

      container.querySelectorAll('[data-seed-down]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const i = Number(btn.dataset.seedDown);
          if (i >= approved.length - 1) return;
          [approved[i], approved[i + 1]] = [approved[i + 1], approved[i]];
          draw();
        });
      });

      const saveBtn = container.querySelector('#saveSeedOrderBtn');
      if (saveBtn) {
        saveBtn.addEventListener('click', async () => {
          saveBtn.disabled = true;
          saveBtn.textContent = 'Saving...';
          try {
            const payload = approved.map((t, idx) => ({
              teamId: t._id || t.id,
              seedRank: idx + 1
            }));
            await S.updateTeamSeeds(trn.id, payload);
            helpers.toast('Seed order saved!');
          } catch (err) {
            helpers.toast(err?.message || 'Failed to save seed order.', 'error');
          } finally {
            saveBtn.disabled = false;
            saveBtn.textContent = 'Save Seed Order';
          }
        });
      }
    }

    draw();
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
                  ${
                    m.teamA === 'BYE' || m.teamB === 'BYE'
                      ? '<span class="badge badge-offpeak" style="font-size:10px;">BYE • Auto-Advance</span>'
                      : `<button class="btn btn-ghost btn-sm" style="padding:2px 7px; font-size:11px;" data-jump-match="${m.id}">Score</button>`
                  }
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
        ${
          trn.champion
            ? `<div class="card" style="background:linear-gradient(135deg, rgba(16,185,129,0.15), rgba(139,92,246,0.15)); border:1px solid var(--accent); margin-bottom:14px; text-align:center; padding:16px;">
                <div class="badge badge-offpeak" style="margin-bottom:6px;">TOURNAMENT CHAMPION</div>
                <h2 style="margin:4px 0;">🏆 ${S.escapeHTML(trn.champion)}</h2>
                <div class="text-sm muted">${S.escapeHTML(trn.name)} • Completed</div>
              </div>`
            : ''
        }

        <div class="card-header">
          <div>
            <h2 class="card-title">Tournament Bracket Generator</h2>
            <p class="card-sub">Auto-generate a 4-team or 8-team knockout bracket and reserve turf slots automatically.</p>
          </div>
          <span class="badge badge-offpeak">Eligible Approved Teams: ${(trn.registeredTeams || []).filter((t) => t.status === 'approved').length}</span>
        </div>
        <form id="bracketGenForm" style="display:flex; flex-direction:column; gap:12px;">
          <div class="field-row">
            <div class="field" style="flex:2;">
              <label>Tournament Name</label>
              <input class="input" id="trnNameInput" value="${S.escapeHTML(trn.name)}" />
            </div>
            <div class="field" style="flex:1;">
              <label>Sport</label>
              <select class="select" id="trnSportSelect">
                <option value="Football" ${!String(trn.sport || '').toLowerCase().includes('cricket') ? 'selected' : ''}>Football</option>
                <option value="Box Cricket" ${String(trn.sport || '').toLowerCase().includes('cricket') ? 'selected' : ''}>Box Cricket</option>
              </select>
            </div>
            <div class="field">
              <label>Bracket Size</label>
              <select class="select" id="trnFormatSelect">
                <option value="16" ${trn.format === 16 ? 'selected' : ''}>16-Team Mega Knockout</option>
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

          <div class="field-row">
            <div class="field" style="flex:1;">
              <label>Half / Match Duration (mins)</label>
              <input class="input" type="number" min="1" max="180" id="trnHalfDuration" value="${trn.rulebook?.halfDuration ?? (String(trn.sport || '').toLowerCase().includes('cricket') ? 20 : 45)}" />
            </div>
            <div class="field" style="flex:1;">
              <label>Max Squad Size</label>
              <input class="input" type="number" min="1" max="30" id="trnMaxSquadSize" value="${trn.rulebook?.maxSquadSize ?? (String(trn.sport || '').toLowerCase().includes('cricket') ? 8 : 11)}" />
            </div>
            <div class="field" style="flex:1;">
              <label>Scoring Type</label>
              <select class="select" id="trnScoringType">
                <option value="goals" ${(trn.rulebook?.scoringType ?? (String(trn.sport || '').toLowerCase().includes('cricket') ? 'runs' : 'goals')) === 'goals' ? 'selected' : ''}>Goals</option>
                <option value="runs" ${(trn.rulebook?.scoringType ?? (String(trn.sport || '').toLowerCase().includes('cricket') ? 'runs' : 'goals')) === 'runs' ? 'selected' : ''}>Runs</option>
              </select>
            </div>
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
            <h2 class="card-title">Bulk Slot Approval Request</h2>
            <p class="card-sub">Request turf owner approval for multiple tournament slots at once.</p>
          </div>
        </div>
        <div class="field-row" style="margin-bottom:10px;">
          <div class="field" style="flex:2;">
            <label>Hours (comma-separated, 0-23)</label>
            <input class="input" id="bulkSlotHoursInput" placeholder="18, 19, 20" value="18, 19, 20" />
          </div>
          <div class="field" style="flex:2;">
            <label>Note for Owner</label>
            <input class="input" id="bulkSlotNoteInput" placeholder="Knockout stage evening slots" />
          </div>
          <div style="display:flex; align-items:flex-end;">
            <button type="button" class="btn btn-primary btn-sm" id="submitBulkSlotBtn">Request Owner Approval</button>
          </div>
        </div>
        ${
          (trn.bulkSlotRequests || []).length
            ? `<div style="display:flex; flex-direction:column; gap:6px; margin-top:8px;">
                ${trn.bulkSlotRequests
                  .map(
                    (r) => `
                  <div class="text-sm" style="display:flex; justify-content:space-between; align-items:center; padding:6px 10px; background:var(--bg-elevated); border-radius:6px;">
                    <span>${S.escapeHTML(S.getTurf(r.turfId).name.split('—')[0].trim())} • ${r.slots.map((s) => `${s.date} ${s.hour}:00`).join(', ')}</span>
                    <span class="badge ${r.status === 'approved' ? 'badge-offpeak' : r.status === 'rejected' ? 'badge-live' : 'badge-booked'}">${S.escapeHTML(r.status.toUpperCase())}</span>
                  </div>
                `
                  )
                  .join('')}
              </div>`
            : '<div class="text-sm muted">No bulk slot requests submitted yet.</div>'
        }
      </div>

      <div class="card">
        <div class="card-header">
          <div>
            <h2 class="card-title">Group Stage + Knockout Hybrid</h2>
            <p class="card-sub">Configure round-robin groups, track live standings, and qualify top teams into the knockout bracket.</p>
          </div>
          ${trn.hybridConfig?.enabled ? '<span class="badge badge-live">Hybrid Active</span>' : ''}
        </div>
        <div class="field-row" style="margin-bottom:12px;">
          <div class="field" style="flex:1;">
            <label>Number of Groups</label>
            <select class="select" id="hybridGroupCount">
              <option value="2" ${(trn.hybridConfig?.groupCount || 2) === 2 ? 'selected' : ''}>2 Groups (A, B)</option>
              <option value="3" ${trn.hybridConfig?.groupCount === 3 ? 'selected' : ''}>3 Groups (A, B, C)</option>
              <option value="4" ${trn.hybridConfig?.groupCount === 4 ? 'selected' : ''}>4 Groups (A, B, C, D)</option>
            </select>
          </div>
          <div class="field" style="flex:1;">
            <label>Qualify Per Group</label>
            <select class="select" id="hybridQualifyCount">
              <option value="1" ${trn.hybridConfig?.qualifyPerGroup === 1 ? 'selected' : ''}>Top 1 per group</option>
              <option value="2" ${(trn.hybridConfig?.qualifyPerGroup || 2) === 2 ? 'selected' : ''}>Top 2 per group</option>
            </select>
          </div>
        </div>
        <div style="display:flex; gap:10px; flex-wrap:wrap; margin-bottom:14px;">
          <button type="button" class="btn btn-primary btn-sm" id="genGroupStageBtn">Generate Group Stage</button>
          <button type="button" class="btn btn-violet btn-sm" id="qualifyKnockoutBtn" ${!trn.hybridConfig?.enabled ? 'disabled' : ''}>Qualify Top Teams &amp; Generate Knockout</button>
        </div>
        ${
          trn.hybridConfig?.enabled && (trn.hybridConfig.groups || []).length
            ? `<div class="grid-2" style="gap:12px;">
                ${trn.hybridConfig.groups
                  .map(
                    (g) => `
                  <div class="card" style="background:var(--bg-elevated); padding:10px 12px;">
                    <div style="font-weight:700; margin-bottom:6px;">${S.escapeHTML(g.name)}</div>
                    <div class="text-sm muted">${g.teams.map((t) => S.escapeHTML(t)).join(' • ')}</div>
                  </div>
                `
                  )
                  .join('')}
              </div>`
            : '<div class="text-sm muted">Generate a group stage to view group assignments and standings.</div>'
        }
        ${
          (trn.hybridConfig?.qualifiedTeams || []).length
            ? `<div style="margin-top:12px;"><strong>Qualified Teams:</strong> ${trn.hybridConfig.qualifiedTeams.map((t) => `<span class="badge badge-offpeak" style="margin-right:4px;">${S.escapeHTML(t)}</span>`).join('')}</div>`
            : ''
        }
      </div>

      <div class="card">
        <div class="card-header">
          <div>
            <h2 class="card-title">Live Group Standings &amp; Points Table</h2>
            <p class="card-sub">Top 2 teams per group qualify. Updates automatically as group matches are finalized.</p>
          </div>
          <button type="button" class="btn btn-ghost btn-sm" id="refreshStandingsBtn">Refresh Standings</button>
        </div>
        <div id="groupStandingsContainer" class="text-sm muted">Loading standings...</div>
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

    const sportPresets = {
      Football: { halfDuration: 45, maxSquadSize: 11, scoringType: 'goals' },
      'Box Cricket': { halfDuration: 20, maxSquadSize: 8, scoringType: 'runs' }
    };

    const sportSelect = container.querySelector('#trnSportSelect');
    const halfDurationInput = container.querySelector('#trnHalfDuration');
    const maxSquadSizeInput = container.querySelector('#trnMaxSquadSize');
    const scoringTypeSelect = container.querySelector('#trnScoringType');

    sportSelect.addEventListener('change', () => {
      const preset = sportPresets[sportSelect.value] || sportPresets.Football;
      halfDurationInput.value = preset.halfDuration;
      maxSquadSizeInput.value = preset.maxSquadSize;
      scoringTypeSelect.value = preset.scoringType;
    });

    container.querySelector('#bracketGenForm').addEventListener('submit', (e) => {
      e.preventDefault();
      if (!window.confirm('Generate a new knockout bracket? This will replace any existing bracket matches.')) {
        return;
      }
      const halfDuration = Number(halfDurationInput.value);
      const maxSquadSize = Number(maxSquadSizeInput.value);
      const scoringType = scoringTypeSelect.value;

      if (!Number.isFinite(halfDuration) || halfDuration < 1 || halfDuration > 180) {
        helpers.toast('Half/Match duration must be between 1 and 180 minutes.', 'error');
        return;
      }
      if (!Number.isInteger(maxSquadSize) || maxSquadSize < 1 || maxSquadSize > 30) {
        helpers.toast('Max squad size must be a whole number between 1 and 30.', 'error');
        return;
      }
      if (!['goals', 'runs'].includes(scoringType)) {
        helpers.toast('Invalid scoring type.', 'error');
        return;
      }

      const rawTeams = container.querySelector('#trnTeamsInput').value.split(/[\n,]+/);
      const created = S.generateBracket({
        name: container.querySelector('#trnNameInput').value.trim(),
        sport: sportSelect.value,
        format: Number(container.querySelector('#trnFormatSelect').value),
        turfId: container.querySelector('#trnTurfSelect').value,
        date: container.querySelector('#trnDateInput').value,
        rulebook: { halfDuration, maxSquadSize, scoringType },
        teams: rawTeams,
        shuffle: container.querySelector('#trnShuffleInput').checked
      });
      activeMatchId = created.matches[0] ? created.matches[0].id : null;
      helpers.toast(`Generated ${created.format}-team ${created.sport} bracket for ${created.name}!`);
    });

    const bulkBtn = container.querySelector('#submitBulkSlotBtn');
    if (bulkBtn) {
      bulkBtn.addEventListener('click', async () => {
        const hours = container
          .querySelector('#bulkSlotHoursInput')
          .value.split(',')
          .map((h) => Number(h.trim()))
          .filter((h) => Number.isInteger(h) && h >= 0 && h <= 23);
        const date = container.querySelector('#trnDateInput').value;
        const turfId = container.querySelector('#trnTurfSelect').value;
        const note = container.querySelector('#bulkSlotNoteInput').value.trim();
        if (!hours.length) {
          helpers.toast('Enter at least one valid hour (0-23).', 'error');
          return;
        }
        try {
          await S.requestBulkSlots({
            turfId,
            slots: hours.map((hour) => ({ date, hour })),
            note
          });
          helpers.toast('Bulk slot approval request sent to turf owner!');
        } catch (err) {
          helpers.toast(err?.message || 'Failed to submit bulk slot request.', 'error');
        }
      });
    }

    const genGroupBtn = container.querySelector('#genGroupStageBtn');
    if (genGroupBtn) {
      genGroupBtn.addEventListener('click', async () => {
        try {
          const rawTeams = container.querySelector('#trnTeamsInput').value.split(/[\n,]+/);
          await S.generateGroupStage({
            name: container.querySelector('#trnNameInput').value.trim(),
            sport: sportSelect.value,
            turfId: container.querySelector('#trnTurfSelect').value,
            date: container.querySelector('#trnDateInput').value,
            rulebook: {
              halfDuration: Number(halfDurationInput.value),
              maxSquadSize: Number(maxSquadSizeInput.value),
              scoringType: scoringTypeSelect.value
            },
            teams: rawTeams,
            groupCount: Number(container.querySelector('#hybridGroupCount').value),
            qualifyPerGroup: Number(container.querySelector('#hybridQualifyCount').value)
          });
          helpers.toast('Group stage fixtures generated!');
        } catch (err) {
          helpers.toast(err?.message || 'Failed to generate group stage.', 'error');
        }
      });
    }

    const qualifyBtn = container.querySelector('#qualifyKnockoutBtn');
    if (qualifyBtn) {
      qualifyBtn.addEventListener('click', async () => {
        try {
          await S.qualifyAndGenerateKnockout();
          helpers.toast('Qualified teams advanced to knockout bracket!');
        } catch (err) {
          helpers.toast(err?.message || 'Failed to qualify teams.', 'error');
        }
      });
    }

    const standingsEl = container.querySelector('#groupStandingsContainer');
    const loadStandings = async () => {
      if (!standingsEl || !trn?.id) return;
      try {
        const res = await S.fetchGroupStandings(trn.id);
        const groups = res?.standings || [];
        if (!groups.length) {
          standingsEl.innerHTML = '<div class="muted text-sm">No group-stage standings available yet.</div>';
          return;
        }
        standingsEl.innerHTML = `<div class="grid-2" style="gap:12px;">${groups
          .map(
            (g) => `
          <div class="card" style="background:var(--bg-elevated); padding:10px; overflow-x:auto;">
            <div style="font-weight:700; margin-bottom:8px;">${S.escapeHTML(g.groupName)}</div>
            <table style="width:100%; border-collapse:collapse; font-size:12px;">
              <thead>
                <tr style="text-align:left; border-bottom:1px solid var(--border);">
                  <th style="padding:4px;">Team</th><th>P</th><th>W</th><th>D</th><th>L</th><th>GD</th><th>Pts</th>
                </tr>
              </thead>
              <tbody>
                ${g.rows
                  .map(
                    (r, idx) => `
                  <tr style="border-bottom:1px solid var(--border); ${idx < 2 ? 'background:rgba(16,185,129,0.08);' : ''}">
                    <td style="padding:4px; font-weight:${idx < 2 ? '700' : '400'};">${S.escapeHTML(r.team)} ${idx < 2 ? '<span class="badge badge-offpeak" style="font-size:10px;">Q</span>' : ''}</td>
                    <td>${r.P}</td><td>${r.W}</td><td>${r.D}</td><td>${r.L}</td><td>${r.GD}</td><td><strong>${r.Pts}</strong></td>
                  </tr>`
                  )
                  .join('')}
              </tbody>
            </table>
          </div>`
          )
          .join('')}</div>`;
      } catch {
        standingsEl.innerHTML = '<div class="muted text-sm">Standings will appear once group stage is active.</div>';
      }
    };
    loadStandings();
    const refreshStandingsBtn = container.querySelector('#refreshStandingsBtn');
    if (refreshStandingsBtn) refreshStandingsBtn.addEventListener('click', loadStandings);

    container.querySelectorAll('[data-jump-match]').forEach((btn) => {
      btn.addEventListener('click', () => {
        activeMatchId = btn.dataset.jumpMatch;
        helpers.switchTab('scorecard');
      });
    });
  }

  global.AdminDashboard = { getTabs, render };
})(window);
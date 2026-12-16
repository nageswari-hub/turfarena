(function (global) {
  const { TurfRegistry, TurfStore: S } = global;
  if (!TurfRegistry?.registerTab) {
    console.error('Join Tournament requires TurfRegistry.registerTab.');
    return;
  }

  async function request(path, body) {
    const response = await fetch('/api/' + path, {
      method: body ? 'POST' : 'GET',
      headers: S.getAuthHeaders(), cache: 'no-store', body: JSON.stringify(body)
    });
    if (!response.headers.get('content-type')?.includes('application/json')) {
      throw new Error('Tournament service unavailable.');
    }
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || 'Tournament request failed.');
    return data;
  }

  async function render(container) {
    const auth = S.getState().auth;
    const token = auth?.token;
    const captain = auth?.user?.role === 'captain';
    container.innerHTML = `
      <section class="card">
        <h2 class="card-title">Join Tournament</h2>
        <p class="card-sub">${captain ? 'Select your team to request a place.' : 'Team captains can submit registrations.'}</p>
        <div data-events role="status" style="display:grid;gap:16px;margin-top:16px">Loading tournaments…</div>
      </section>`;
    const list = container.querySelector('[data-events]');
    const current = () => list.isConnected && S.getState().auth?.token === token;
    if (!token) {
      list.textContent = 'Sign in to browse tournaments.';
      return;
    }
    const esc = S.escapeHTML;
    try {
      const [{ tournaments }, teams] = await Promise.all([
        request('m1/tournaments'), captain ? request('teams') : []
      ]);
      if (!current()) return;
      if (!tournaments.length) {
        list.textContent = 'No tournaments are open for registration.';
        return;
      }
      list.replaceChildren();
      for (const event of tournaments) {
        const card = document.createElement('article');
        card.className = 'kpi-card';
        const matches = teams.filter(t => t.sport.trim().toLowerCase() === event.sport.trim().toLowerCase());
        card.innerHTML = `
          <div class="card-header">
            <div>
              <h3 class="card-title">${esc(event.name)}</h3>
              <p class="card-sub">${esc(event.sport)} · ${esc(event.date)}</p>
            </div>
            <span class="badge badge-offpeak" data-capacity></span>
          </div>
          <p>Entry fee · ${event.entryFee == null ? 'Not listed' : S.formatINR(event.entryFee)}</p>
          ${!captain ? '' : !matches.length ? '<p class="muted">Create a team for this sport in My Team &amp; Roster.</p>' : `
            <div class="field-row">
              <label class="field">Team
                <select class="select">${matches.map(t => `<option value="${esc(t._id)}">${esc(t.name)}</option>`).join('')}</select>
              </label>
              <button class="btn btn-primary">Register</button>
              <span data-badge></span>
            </div>
            <p class="text-sm" data-message></p>`}`;
        list.append(card);
        const capacity = card.querySelector('[data-capacity]');
        const team = card.querySelector('select');
        const button = card.querySelector('button');
        const message = card.querySelector('[data-message]');

        function update() {
          capacity.textContent = event.available + ' of ' + event.capacity + ' places available';
          if (!team) return;
          const registration = event.registrations.find(r => r.teamId === team.value);
          const badge = card.querySelector('[data-badge]');
          badge.textContent = registration?.status === 'pending' ? 'Pending Approval'
            : registration?.status === 'approved' ? 'Approved' : registration ? 'Rejected' : '';
          badge.className = registration ? 'badge badge-split' : '';
          button.disabled = Boolean(registration) || event.available <= 0;
          message.textContent = event.available <= 0 && !registration ? 'Tournament full.' : '';
        }
        update();
        if (!team) continue;
        team.onchange = update;
        button.onclick = async () => {
          if (!current() || button.disabled) return;
          button.disabled = team.disabled = true;
          button.textContent = 'Registering…';
          message.textContent = '';
          try {
            const result = await request('m1/tournaments/' + encodeURIComponent(event.id) + '/register',
              { teamId: team.value });
            if (!current()) return;
            event.registrations.push({ teamId: team.value, status: result.status });
            event.available = result.available;
            update();
            message.textContent = team.selectedOptions[0].textContent + ' registered. Awaiting organizer approval.';
          } catch (err) {
            button.disabled = false;
            message.textContent = err.message;
          } finally {
            team.disabled = false;
            button.textContent = 'Register';
          }
        };
      }
    } catch (err) {
      if (!current()) return;
      list.textContent = err.message;
      const retry = document.createElement('button');
      retry.className = 'btn btn-ghost btn-sm';
      retry.textContent = 'Retry';
      retry.onclick = () => render(container);
      list.append(retry);
    }
  }

  TurfRegistry.registerTab({ id: 'm1-f23-registration', label: 'Join Tournament', render });
})(window);

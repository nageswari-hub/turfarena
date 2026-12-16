(function (global) {
  const S = global.TurfStore;

  const ROLE_META = {
    player: {
      kicker: 'Player / Captain Dashboard',
      userName: 'Arjun Kapoor',
      userRole: 'Captain • Striker FC',
      avatar: 'AK',
      dashboard: () => global.PlayerDashboard
    },
    owner: {
      kicker: 'Turf Owner Dashboard',
      userName: 'Vikramaditya Rao',
      userRole: 'Owner • TurfArena Complex',
      avatar: 'VR',
      dashboard: () => global.OwnerDashboard
    },
    admin: {
      kicker: 'Tournament Admin Dashboard',
      userName: 'Meera Krishnan',
      userRole: 'Chief Tournament Director',
      avatar: 'MK',
      dashboard: () => global.AdminDashboard
    }
  };

  let activeRole = 'player';
  let activeTabByRole = {
    player: 'slots',
    owner: 'analytics',
    admin: 'scorecard'
  };

  const roleSwitcher = document.getElementById('roleSwitcher');
  const navLinks = document.getElementById('navLinks');
  const appContent = document.getElementById('appContent');
  const topbarKicker = document.getElementById('topbarKicker');
  const topbarTitle = document.getElementById('topbarTitle');
  const userBadge = document.getElementById('userBadge');
  const sidebarContextCard = document.getElementById('sidebarContextCard');
  const dbModeBadge = document.getElementById('dbModeBadge');
  const liveMatchPill = document.getElementById('liveMatchPill');
  const liveMatchPillText = document.getElementById('liveMatchPillText');
  const modalBackdrop = document.getElementById('modalBackdrop');
  const modalCard = document.getElementById('modalCard');
  const toastStack = document.getElementById('toastStack');
  const resetDemoBtn = document.getElementById('resetDemoBtn');
  const registerBtn = document.getElementById('registerBtn');
  const loginBtn = document.getElementById('loginBtn');
  const logoutBtn = document.getElementById('logoutBtn');

  function toast(message, type = 'success') {
    const el = document.createElement('div');
    el.className = `toast ${type}`;
    el.textContent = message;
    toastStack.appendChild(el);
    setTimeout(() => {
      el.remove();
    }, 3200);
  }

  function openRegistrationModal(helpers) {
    const state = S.getState();
    helpers.openModal(`
      <div class="modal-header">
        <div>
          <h3 style="margin:0;">Register as Player / Captain</h3>
          <div class="text-sm muted">Create your TurfArena account</div>
        </div>
        <button class="btn btn-ghost btn-sm" id="closeModalBtn">Close</button>
      </div>
      <form id="registerForm" style="display:flex; flex-direction:column; gap:12px;">
        <div class="field">
          <label for="regName">Full Name</label>
          <input class="input" type="text" id="regName" name="name" required autocomplete="name" placeholder="Enter your full name" />
        </div>
        <div class="field">
          <label for="regEmail">Email Address</label>
          <input class="input" type="email" id="regEmail" name="email" required autocomplete="email" placeholder="you@example.com" />
        </div>
        <div class="field">
          <label for="regPassword">Password</label>
          <input class="input" type="password" id="regPassword" name="password" required autocomplete="new-password" minlength="6" placeholder="Min 6 characters" />
        </div>
        <div class="field">
          <label for="regRole">Register As</label>
          <select class="select" id="regRole" name="role" required>
            <option value="player">Player</option>
            <option value="captain">Captain</option>
          </select>
        </div>
        <div class="field" id="regTeamWrap" style="display:none;">
          <label for="regTeamName">Team Name</label>
          <input class="input" type="text" id="regTeamName" name="teamName" autocomplete="off" placeholder="Enter your team name" />
        </div>
        <div class="field">
          <button class="btn btn-primary btn-full" type="submit" id="regSubmitBtn">
            <span id="regBtnText">Create Account</span>
            <span id="regBtnLoading" class="hidden" style="display:inline-flex;align-items:center;gap:6px;">
              <span class="spinner" style="width:14px;height:14px;border:2px solid #032219;border-right-color:transparent;border-radius:50%;animation:spin 0.8s linear infinite;"></span>
              Creating...
            </span>
          </button>
        </div>
        <p class="text-sm muted" style="text-align:center;margin:0;">By registering, you agree to our Terms of Service.</p>
      </form>
      <style>
        @keyframes spin { to { transform: rotate(360deg); } }
      </style>
    `);

    const roleSelect = document.getElementById('regRole');
    const teamWrap = document.getElementById('regTeamWrap');
    roleSelect.addEventListener('change', () => {
      teamWrap.style.display = roleSelect.value === 'captain' ? 'flex' : 'none';
    });

    const form = document.getElementById('registerForm');
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const submitBtn = document.getElementById('regSubmitBtn');
      const btnText = document.getElementById('regBtnText');
      const btnLoading = document.getElementById('regBtnLoading');

      const formData = new FormData(form);
      const payload = {
        name: formData.get('name').trim(),
        email: formData.get('email').trim().toLowerCase(),
        password: formData.get('password'),
        role: formData.get('role'),
        teamName: formData.get('teamName')?.trim() || ''
      };

      // Client-side validation
      const errors = [];
      if (!payload.name) errors.push('Name is required');
      if (!payload.email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(payload.email)) errors.push('Valid email is required');
      if (payload.password.length < 6) errors.push('Password must be at least 6 characters');
      if (!['player', 'captain'].includes(payload.role)) errors.push('Invalid role');
      if (payload.role === 'captain' && !payload.teamName) errors.push('Team name is required for captain');

      if (errors.length > 0) {
        helpers.toast(errors[0], 'danger');
        return;
      }

      submitBtn.disabled = true;
      btnText.classList.add('hidden');
      btnLoading.classList.remove('hidden');

      try {
        const result = await S.registerUser(payload);
        helpers.closeModal();
        helpers.toast(`Welcome ${result.user.name}! Registered as ${result.user.role}.`);
      } catch (err) {
        const msg = err.details?.errors ? err.details.errors[0] : (err.message || 'Registration failed');
        helpers.toast(msg, 'danger');
      } finally {
        submitBtn.disabled = false;
        btnText.classList.remove('hidden');
        btnLoading.classList.add('hidden');
      }
    });
  }

  function openLoginModal(helpers) {
    helpers.openModal(`
      <div class="modal-header">
        <div>
          <h3 style="margin:0;">Login to TurfArena</h3>
          <div class="text-sm muted">Enter your credentials to continue</div>
        </div>
        <button class="btn btn-ghost btn-sm" id="closeModalBtn">Close</button>
      </div>
      <form id="loginForm" style="display:flex; flex-direction:column; gap:12px;">
        <div class="field">
          <label for="loginEmail">Email Address</label>
          <input class="input" type="email" id="loginEmail" name="email" required autocomplete="email" placeholder="you@example.com" />
        </div>
        <div class="field">
          <label for="loginPassword">Password</label>
          <input class="input" type="password" id="loginPassword" name="password" required autocomplete="current-password" placeholder="Enter your password" />
        </div>
        <div class="field">
          <button class="btn btn-primary btn-full" type="submit" id="loginSubmitBtn">
            <span id="loginBtnText">Sign In</span>
            <span id="loginBtnLoading" class="hidden" style="display:inline-flex;align-items:center;gap:6px;">
              <span class="spinner" style="width:14px;height:14px;border:2px solid #032219;border-right-color:transparent;border-radius:50%;animation:spin 0.8s linear infinite;"></span>
              Signing in...
            </span>
          </button>
        </div>
        <p class="text-sm muted" style="text-align:center;margin:0;">
          Don't have an account? <button type="button" class="btn btn-ghost btn-sm" id="switchToRegister">Register</button>
        </p>
      </form>
      <style>
        @keyframes spin { to { transform: rotate(360deg); } }
      </style>
    `);

    const form = document.getElementById('loginForm');
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const submitBtn = document.getElementById('loginSubmitBtn');
      const btnText = document.getElementById('loginBtnText');
      const btnLoading = document.getElementById('loginBtnLoading');

      const formData = new FormData(form);
      const payload = {
        email: formData.get('email').trim().toLowerCase(),
        password: formData.get('password')
      };

      const errors = [];
      if (!payload.email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(payload.email)) errors.push('Valid email is required');
      if (!payload.password) errors.push('Password is required');

      if (errors.length > 0) {
        helpers.toast(errors[0], 'danger');
        return;
      }

      submitBtn.disabled = true;
      btnText.classList.add('hidden');
      btnLoading.classList.remove('hidden');

      try {
        const result = await S.loginUser(payload);
        helpers.closeModal();
        helpers.toast(`Welcome back, ${result.user.name}!`);
        helpers.rerender();
      } catch (err) {
        const msg = err.details?.errors ? err.details.errors[0] : (err.message || 'Login failed');
        helpers.toast(msg, 'danger');
      } finally {
        submitBtn.disabled = false;
        btnText.classList.remove('hidden');
        btnLoading.classList.add('hidden');
      }
    });

    document.getElementById('switchToRegister').addEventListener('click', () => {
      helpers.closeModal();
      openRegistrationModal(helpers);
    });
  }

  let modalCleanup;
  function openModal(html, onClose) {
    modalCleanup?.();
    modalCleanup = onClose;
    modalCard.innerHTML = html;
    modalBackdrop.classList.remove('hidden');
    const closeBtn = modalCard.querySelector('#closeModalBtn');
    if (closeBtn) closeBtn.addEventListener('click', closeModal);
  }

  function closeModal() {
    modalCleanup?.();
    modalCleanup = null;
    if (modalBackdrop.classList.contains('profile-open')) {
      modalBackdrop.classList.remove('profile-open');
      userBadge.focus();
    }
    modalBackdrop.classList.add('hidden');
    modalCard.innerHTML = '';
  }

  async function openProfile() {
    if (!S.getState().auth?.token) return loginBtn.click();
    openModal(`
      <div role="dialog" aria-labelledby="profileTitle">
        <div class="modal-header">
          <h3 id="profileTitle">Player profile</h3>
          <button class="btn btn-ghost btn-sm" id="closeModalBtn">Close</button>
        </div>
        ${S.getState().auth.user.role === 'player' ? `<p class="text-sm">Player ID · <code>${S.escapeHTML(S.getState().auth.user.id)}</code></p>` : ''}
        <form id="profileForm">
          <label class="field">Full name<input class="input" name="name" autocomplete="name" maxlength="100" required></label>
          <label class="field">Phone<input class="input" name="phone" type="tel" autocomplete="tel" placeholder="+91 98765 43210"></label>
          <label class="field">Preferred sport<input class="input" name="preferredSport" maxlength="50" placeholder="Football"></label>
          <label class="field">Playing position<input class="input" name="playingPosition" maxlength="50" placeholder="Midfielder"></label>
          <button class="btn btn-primary" type="submit">Loading…</button>
        </form>
      </div>`);
    modalBackdrop.classList.add('profile-open');
    const form = modalCard.querySelector('form');
    const submit = form.querySelector('button');
    const setBusy = busy => {
      for (const field of form.elements) field.disabled = busy;
    };
    setBusy(true);
    modalCard.querySelector('#closeModalBtn').focus();
    try {
      const profile = await S.requestProfile();
      if (!form.isConnected) return;
      for (const input of form.querySelectorAll('input')) input.value = profile[input.name] || '';
      setBusy(false);
      submit.textContent = 'Save changes';
      form.elements.namedItem('name').focus();
    } catch (err) {
      if (form.isConnected) {
        closeModal();
        toast(err.message, 'danger');
      }
      return;
    }
    form.addEventListener('submit', async event => {
      event.preventDefault();
      const changes = Object.fromEntries(new FormData(form));
      setBusy(true);
      submit.textContent = 'Saving…';
      try {
        await S.requestProfile(changes);
        if (form.isConnected) closeModal();
        toast('Profile saved.');
      } catch (err) {
        toast(err.message, 'danger');
        setBusy(false);
        submit.textContent = 'Save changes';
      }
    });
  }

  userBadge.addEventListener('click', openProfile);
  userBadge.addEventListener('keydown', event => {
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      openProfile();
    }
  });
  modalCard.addEventListener('keydown', event => {
    if (event.key === 'Escape' && modalBackdrop.classList.contains('profile-open')) closeModal();
  });

  modalBackdrop.addEventListener('click', (e) => {
    if (e.target === modalBackdrop) closeModal();
  });

  function switchRole(role) {
    if (!ROLE_META[role]) return;
    activeRole = role;
    renderAll();
  }

  function switchTab(tabId) {
    activeTabByRole[activeRole] = tabId;
    renderAll();
  }

  function renderAll() {
    const state = S.getState();
    const meta = ROLE_META[activeRole];
    const dash = meta.dashboard();
    const tabs = dash.getTabs(state);
    if (!tabs.some((t) => t.id === activeTabByRole[activeRole])) {
      activeTabByRole[activeRole] = tabs[0].id;
    }
    const currentTabId = activeTabByRole[activeRole];
    const currentTab = tabs.find((t) => t.id === currentTabId) || tabs[0];

    roleSwitcher.querySelectorAll('.role-pill').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.role === activeRole);
    });

    topbarKicker.textContent = meta.kicker;
    topbarTitle.textContent = currentTab.label;

    // Update user badge with logged-in user or default role meta
    if (state.auth?.user) {
      const u = state.auth.user;
      const initials = u.name.split(' ').map(n => n[0]).join('').toUpperCase().slice(0, 2);
      const roleLabel = u.role === 'captain' ? 'Captain' : 'Player';
      const teamLabel = u.teamName ? ` • ${u.teamName}` : '';
      userBadge.innerHTML = `
        <div class="avatar">${S.escapeHTML(initials)}</div>
        <div>
          <div class="user-name">${S.escapeHTML(u.name)}</div>
          <div class="user-role">${S.escapeHTML(roleLabel)}${S.escapeHTML(teamLabel)}</div>
        </div>
      `;
      // Show logout, hide register/login
      if (registerBtn) registerBtn.style.display = 'none';
      if (loginBtn) loginBtn.style.display = 'none';
      if (logoutBtn) logoutBtn.style.display = 'inline-flex';
    } else {
      userBadge.innerHTML = `
        <div class="avatar">${S.escapeHTML(meta.avatar)}</div>
        <div>
          <div class="user-name">${S.escapeHTML(meta.userName)}</div>
          <div class="user-role">${S.escapeHTML(meta.userRole)}</div>
        </div>
      `;
      // Show register/login, hide logout
      if (registerBtn) registerBtn.style.display = 'inline-flex';
      if (loginBtn) loginBtn.style.display = 'inline-flex';
      if (logoutBtn) logoutBtn.style.display = 'none';
    }

    if (dbModeBadge) {
      if (S.isApiConnected()) {
        dbModeBadge.className = 'badge badge-offpeak';
        dbModeBadge.textContent = 'MongoDB Atlas Connected';
      } else {
        dbModeBadge.className = 'badge badge-peak';
        dbModeBadge.textContent = 'Offline Local Mode';
      }
    }

    const liveMatches = state.tournament.matches.filter((m) => m.status === 'live').length;
    liveMatchPillText.textContent = liveMatches
      ? `${liveMatches} Live Match${liveMatches > 1 ? 'es' : ''}`
      : 'Tournament Ready';

    navLinks.innerHTML = tabs
      .map(
        (t) => `
        <button class="nav-btn ${t.id === currentTabId ? 'active' : ''}" data-tab="${t.id}">
          <span>${S.escapeHTML(t.label)}</span>
          ${
            t.badge
              ? `<span class="nav-badge ${t.badgeType === 'live' ? 'live' : ''}">${S.escapeHTML(t.badge)}</span>`
              : ''
          }
        </button>
      `
      )
      .join('');

    navLinks.querySelectorAll('.nav-btn').forEach((btn) => {
      btn.addEventListener('click', () => switchTab(btn.dataset.tab));
    });

    const analytics = S.computeAnalytics();
    if (activeRole === 'player') {
      sidebarContextCard.innerHTML = `
        <div class="label">TurfArena Wallet (Rain Credits)</div>
        <div class="value">${S.formatINR(state.playerProfile.walletBalance)}</div>
      `;
    } else if (activeRole === 'owner') {
      sidebarContextCard.innerHTML = `
        <div class="label">Today's Venue Occupancy</div>
        <div class="value" style="color:var(--amber);">${analytics.occupancyPct}% (${S.formatINR(analytics.totalRevenue)})</div>
      `;
    } else {
      sidebarContextCard.innerHTML = `
        <div class="label">Active Tournament</div>
        <div class="value" style="font-size:13.5px; color:var(--violet);">${S.escapeHTML(state.tournament.name)}</div>
      `;
    }

    dash.render(currentTabId, appContent, {
      rerender: renderAll,
      switchRole,
      switchTab,
      openModal,
      closeModal,
      toast
    });
  }

  roleSwitcher.querySelectorAll('.role-pill').forEach((btn) => {
    btn.addEventListener('click', () => switchRole(btn.dataset.role));
  });

  liveMatchPill.addEventListener('click', () => {
    if (activeRole === 'owner') switchRole('player');
    switchTab(activeRole === 'admin' ? 'scorecard' : 'tournaments');
  });

  resetDemoBtn.addEventListener('click', () => {
    S.resetDemo();
    toast('Demo data restored to initial state.');
  });

  registerBtn.addEventListener('click', () => openRegistrationModal({
    openModal,
    closeModal,
    toast,
    rerender: renderAll
  }));

  loginBtn.addEventListener('click', () => openLoginModal({
    openModal,
    closeModal,
    toast,
    rerender: renderAll
  }));

  logoutBtn.addEventListener('click', () => {
    S.logoutUser();
    toast('Logged out successfully.', 'warn');
    renderAll();
  });

  S.subscribe(renderAll);
  renderAll();
  S.init().then((connected) => {
    if (connected) {
      toast('Synced live state with MongoDB Atlas.');
    }
  });
})(window);

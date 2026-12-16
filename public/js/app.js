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

  function toast(message, type = 'success') {
    const el = document.createElement('div');
    el.className = `toast ${type}`;
    el.textContent = message;
    toastStack.appendChild(el);
    setTimeout(() => {
      el.remove();
    }, 3200);
  }

  function openModal(html) {
    modalCard.innerHTML = html;
    modalBackdrop.classList.remove('hidden');
    const closeBtn = modalCard.querySelector('#closeModalBtn');
    if (closeBtn) closeBtn.addEventListener('click', closeModal);
  }

  function closeModal() {
    modalBackdrop.classList.add('hidden');
    modalCard.innerHTML = '';
  }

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
    userBadge.innerHTML = `
      <div class="avatar">${S.escapeHTML(meta.avatar)}</div>
      <div>
        <div class="user-name">${S.escapeHTML(meta.userName)}</div>
        <div class="user-role">${S.escapeHTML(meta.userRole)}</div>
      </div>
    `;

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

  S.subscribe(renderAll);
  renderAll();
  S.init().then((connected) => {
    if (connected) {
      toast('Synced live state with MongoDB Atlas.');
    }
  });
})(window);

/* App shell: sidebar, topbar, notifications drawer, modal, hash routing */
const Shell = (() => {
  const ICONS = {
    grid: '<path d="M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z"/>',
    briefcase: '<rect x="3" y="7" width="18" height="13" rx="2"/><path d="M8 7V5a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2M3 12h18"/>',
    file: '<path d="M14 3v5h5"/><path d="M19 8v11a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h7z"/><path d="M9 13h6M9 17h4"/>',
    user: '<circle cx="12" cy="8" r="3.6"/><path d="M4.5 20a7.5 7.5 0 0 1 15 0"/>',
    users: '<circle cx="9" cy="8" r="3.2"/><path d="M2.8 20a6.2 6.2 0 0 1 12.4 0"/><path d="M16 5.2a3.2 3.2 0 0 1 0 5.6M17.5 20a5.6 5.6 0 0 0-2-4.2"/>',
    building: '<rect x="4" y="3" width="16" height="18" rx="2"/><path d="M9 7h2M13 7h2M9 11h2M13 11h2M9 15h2M13 15h2"/>',
    chart: '<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>',
    activity: '<path d="M3 12h4l2 6 4-14 2 8h6"/>',
    bell: '<path d="M18 8a6 6 0 1 0-12 0c0 6-2 7-2 7h16s-2-1-2-7"/><path d="M10.5 20a2 2 0 0 0 3 0"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    logout: '<path d="M15 4h3a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-3"/><path d="M10 8l-4 4 4 4M6 12h9"/>',
    check: '<path d="M20 6L9 17l-5-5"/>',
    x: '<path d="M18 6L6 18M6 6l12 12"/>',
    download: '<path d="M12 3v12M7 11l5 5 5-5"/><path d="M4 21h16"/>',
    search: '<circle cx="11" cy="11" r="7"/><path d="M20 20l-3.5-3.5"/>',
    menu: '<path d="M4 7h16M4 12h16M4 17h16"/>',
    panel: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M9.5 4v16"/>',
    copy: '<rect x="9" y="9" width="12" height="12" rx="2"/><path d="M5 15V5a2 2 0 0 1 2-2h8"/>'
  };

  const icon = (name, cls = '') =>
    `<svg class="${cls}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">${
      ICONS[name] || ICONS.grid
    }</svg>`;

  let state = { nav: [], onNavigate: null, active: null };

  function mount({ title, subtitle, nav, onNavigate }) {
    state.nav = nav;
    state.onNavigate = onNavigate;
    const user = Auth.user() || { name: 'User', role: 'student' };

    const sidebar = document.getElementById('sidebar');
    sidebar.innerHTML = `
      <div class="sb-brand">
        <div class="sb-mark">PP</div>
        <div><strong>Placement Portal</strong><span>${esc(title)}</span></div>
      </div>
      <div>
        <div class="sb-section">Menu</div>
        <nav class="sb-nav">
          ${nav
            .map(
              (item) => `
            <button class="sb-link" data-nav="${item.key}" data-label="${esc(item.label)}" title="${esc(item.label)}">
              ${icon(item.icon)}<span>${esc(item.label)}</span>
              ${item.badge ? `<span class="count" data-count="${item.key}">0</span>` : ''}
            </button>`
            )
            .join('')}
        </nav>
      </div>
      <div class="sb-spacer"></div>
      <div class="sb-user">
        <div class="avatar">${esc(initials(user.name))}</div>
        <div style="min-width:0;">
          <strong>${esc(user.name)}</strong>
          <span>${esc(user.role === 'admin' ? 'Placement Cell' : user.role)}</span>
        </div>
      </div>
      <button class="sb-link" id="logoutBtn" style="margin-top:6px;">${icon('logout')}<span>Logout</span></button>
    `;

    sidebar.querySelectorAll('[data-nav]').forEach((btn) => {
      btn.onclick = () => navigate(btn.dataset.nav);
    });
    document.getElementById('logoutBtn').onclick = () => Auth.logout();

    const topbar = document.getElementById('topbar');
    topbar.innerHTML = `
      <button class="icon-btn only-mobile" id="menuBtn" aria-label="Open menu">${icon('menu')}</button>
      <div style="min-width:0;">
        <h1 id="pageTitle">${esc(title)}</h1>
        <div class="crumb" id="pageCrumb">${esc(subtitle || '')}</div>
      </div>
      <div class="topbar-right">
        <button class="icon-btn only-desktop" id="collapseBtn" aria-label="Collapse sidebar" title="Collapse sidebar (⌘/Ctrl + B)">
          ${icon('panel')}
        </button>
        <button class="icon-btn" id="themeBtn" data-theme-icon title="Switch theme"></button>
        <button class="icon-btn" id="bellBtn" aria-label="Notifications" title="Notifications">
          ${icon('bell')}
          <span class="dot-badge hidden" id="bellCount">0</span>
        </button>
        <button class="icon-btn" id="refreshBtn" aria-label="Refresh" title="Refresh">${icon('activity')}</button>
        <div class="avatar" style="background:var(--brand-soft);color:var(--brand);">${esc(initials(user.name))}</div>
      </div>
    `;

    // collapsible sidebar (remembered between visits)
    const shellEl = document.querySelector('.shell');
    const collapseBtn = document.getElementById('collapseBtn');
    const COLLAPSE_KEY = 'pp_sidebar';

    const syncCollapseBtn = () => {
      const collapsed = shellEl.classList.contains('collapsed');
      if (!collapseBtn) return;
      collapseBtn.setAttribute('aria-label', collapsed ? 'Expand sidebar' : 'Collapse sidebar');
      collapseBtn.setAttribute('title', collapsed ? 'Expand sidebar (⌘/Ctrl + B)' : 'Collapse sidebar (⌘/Ctrl + B)');
      collapseBtn.classList.toggle('active', collapsed);
    };

    if (localStorage.getItem(COLLAPSE_KEY) === 'collapsed') shellEl.classList.add('collapsed');
    syncCollapseBtn();

    const toggleSidebar = () => {
      shellEl.classList.toggle('collapsed');
      localStorage.setItem(COLLAPSE_KEY, shellEl.classList.contains('collapsed') ? 'collapsed' : 'expanded');
      syncCollapseBtn();
    };

    if (collapseBtn) collapseBtn.onclick = toggleSidebar;

    document.addEventListener('keydown', (e) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'b') {
        e.preventDefault();
        toggleSidebar();
      }
    });

    // mobile navigation
    const overlay = document.createElement('div');
    overlay.className = 'sb-overlay';
    overlay.id = 'sbOverlay';
    document.body.appendChild(overlay);

    const closeNav = () => {
      sidebar.classList.remove('open');
      overlay.classList.remove('show');
    };
    overlay.onclick = closeNav;
    const menuBtn = document.getElementById('menuBtn');
    if (menuBtn) {
      menuBtn.onclick = () => {
        sidebar.classList.toggle('open');
        overlay.classList.toggle('show', sidebar.classList.contains('open'));
      };
    }
    sidebar.querySelectorAll('[data-nav]').forEach((b) => b.addEventListener('click', closeNav));

    // theme
    const themeBtn = document.getElementById('themeBtn');
    if (themeBtn) themeBtn.onclick = () => Theme.toggle();
    Theme.sync();
    window.addEventListener('themechange', () => {
      if (state.onNavigate && state.active) state.onNavigate(state.active, { refresh: true });
    });

    document.getElementById('bellBtn').onclick = openDrawer;

    // keyboard: Ctrl/Cmd+K palette, "/" search, Esc closes
    document.addEventListener('keydown', (e) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        openPalette();
      }
    });

    buildPalette();
    startTour(user);
    document.getElementById('refreshBtn').onclick = () => {
      if (state.onNavigate) state.onNavigate(state.active, { refresh: true });
    };

    buildDrawer();
    window.addEventListener('hashchange', () => navigate(location.hash.replace('#', ''), { silent: true }));
    refreshNotifications();

    const initial = (location.hash || '').replace('#', '') || nav[0].key;
    navigate(initial, { silent: true });
  }

  function navigate(key, opts = {}) {
    const item = state.nav.find((n) => n.key === key) || state.nav[0];
    if (!item) return;
    state.active = item.key;

    document.querySelectorAll('[data-nav]').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.nav === item.key);
    });
    document.querySelectorAll('.page').forEach((page) => {
      page.classList.toggle('active', page.dataset.page === item.key);
    });

    const titleEl = document.getElementById('pageTitle');
    const crumbEl = document.getElementById('pageCrumb');
    if (titleEl) titleEl.textContent = item.label;
    if (crumbEl) crumbEl.textContent = item.subtitle || '';
    if (!opts.silent) {
      history.replaceState(null, '', `#${item.key}`);
    }
    if (state.onNavigate) state.onNavigate(item.key, opts);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function setBadge(key, count) {
    const el = document.querySelector(`[data-count="${key}"]`);
    if (!el) return;
    el.textContent = count;
    el.classList.toggle('hidden', !count);
  }

  /* ---------- notifications ---------- */
  function buildDrawer() {
    if (document.getElementById('drawer')) return;
    const drawer = document.createElement('aside');
    drawer.className = 'drawer';
    drawer.id = 'drawer';
    drawer.innerHTML = `
      <div class="drawer-head">
        <div>
          <strong style="font-size:14px;">Notifications</strong>
          <div class="small muted" id="drawerMeta">—</div>
        </div>
        <div class="flex" style="gap:6px;">
          <button class="ghost sm" id="markAllBtn">Mark all read</button>
          <button class="icon-btn" id="closeDrawer">${icon('x')}</button>
        </div>
      </div>
      <div class="drawer-body" id="drawerBody"></div>
    `;
    document.body.appendChild(drawer);

    drawer.querySelector('#closeDrawer').onclick = closeDrawer;
    drawer.querySelector('#markAllBtn').onclick = async () => {
      try {
        await Notifications.markAllRead();
        toast('All notifications marked read', 'ok');
        refreshNotifications();
        loadDrawerList();
      } catch (err) {
        toast(err.message, 'error');
      }
    };
  }

  function openDrawer() {
    document.getElementById('drawer').classList.add('open');
    loadDrawerList();
  }

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      closeDrawer();
      closeModal();
    }
  });

  function closeDrawer() {
    const d = document.getElementById('drawer');
    if (d) d.classList.remove('open');
  }

  async function refreshNotifications() {
    try {
      const { unread } = await Notifications.count();
      const badge = document.getElementById('bellCount');
      if (badge) {
        badge.textContent = unread;
        badge.classList.toggle('hidden', !unread);
      }
    } catch (e) {
      /* silent */
    }
  }

  async function loadDrawerList() {
    const body = document.getElementById('drawerBody');
    const meta = document.getElementById('drawerMeta');
    body.innerHTML = '<div class="empty">Loading…</div>';
    try {
      const { notifications, unread } = await Notifications.list({ limit: 20 });
      meta.textContent = `${unread} unread`;
      if (!notifications.length) {
        body.innerHTML = emptyState('No notifications yet');
        return;
      }
      body.innerHTML = notifications
        .map(
          (n) => `
        <div class="note ${n.read ? '' : 'unread'}" data-note="${n._id}">
          <div class="n-icon">${icon(n.type === 'status' ? 'check' : n.type === 'approval' ? 'building' : 'bell')}</div>
          <div style="min-width:0;">
            <div class="n-title">${esc(n.title)}</div>
            <div class="n-msg">${esc(n.message)}</div>
            <div class="n-time">${fmtRelative(n.createdAt)}</div>
          </div>
        </div>`
        )
        .join('');

      body.querySelectorAll('[data-note]').forEach((el) => {
        el.onclick = async () => {
          const id = el.dataset.note;
          if (el.classList.contains('unread')) {
            el.classList.remove('unread');
            await Notifications.markRead(id).catch(() => {});
            refreshNotifications();
          }
        };
      });
    } catch (err) {
      body.innerHTML = `<div class="empty">${esc(err.message)}</div>`;
    }
  }

  /* ---------- modal ---------- */
  function openModal(title, html) {
    let backdrop = document.getElementById('modalBackdrop');
    if (!backdrop) {
      backdrop = document.createElement('div');
      backdrop.className = 'modal-backdrop';
      backdrop.id = 'modalBackdrop';
      backdrop.innerHTML = `
        <div class="modal">
          <div class="modal-head">
            <h2 id="modalTitle"></h2>
            <button class="icon-btn" id="modalClose">${icon('x')}</button>
          </div>
          <div class="modal-body" id="modalBody"></div>
        </div>`;
      document.body.appendChild(backdrop);
      backdrop.querySelector('#modalClose').onclick = closeModal;
      backdrop.onclick = (e) => {
        if (e.target === backdrop) closeModal();
      };
    }
    document.getElementById('modalTitle').textContent = title;
    document.getElementById('modalBody').innerHTML = html;
    backdrop.classList.add('open');
  }

  function closeModal() {
    const backdrop = document.getElementById('modalBackdrop');
    if (backdrop) backdrop.classList.remove('open');
  }

  /* ---------- pager ---------- */
  function pager(meta, onGo, hostId) {
    if (!meta) return '';
    setTimeout(() => {
      const wrap = hostId ? document.getElementById(hostId) : null;
      if (!wrap) return;
      wrap.querySelectorAll('[data-pg]').forEach((btn) => {
        btn.onclick = () => onGo(btn.dataset.pg === 'next' ? meta.page + 1 : meta.page - 1);
      });
    }, 0);
    return `
      <div class="pager">
        <div class="info">Page ${meta.page} of ${meta.pages} · ${meta.total} record(s)</div>
        <button class="ghost sm" data-pg="prev" ${meta.hasPrev ? '' : 'disabled'}>Previous</button>
        <button class="ghost sm" data-pg="next" ${meta.hasNext ? '' : 'disabled'}>Next</button>
      </div>`;
  }


  /* ---------- command palette ---------- */
  function buildPalette() {
    if (document.getElementById('cmdk')) return;
    const el = document.createElement('div');
    el.className = 'cmdk';
    el.id = 'cmdk';
    el.innerHTML = `
      <div class="cmdk-box" role="dialog" aria-modal="true" aria-label="Command palette">
        <input class="cmdk-input" id="cmdkInput" placeholder="Jump to…  (type a page name)" autocomplete="off" />
        <div class="cmdk-list" id="cmdkList"></div>
      </div>`;
    document.body.appendChild(el);

    el.onclick = (e) => {
      if (e.target === el) closePalette();
    };
    el.querySelector('#cmdkInput').addEventListener('input', (e) => renderPalette(e.target.value));
    el.querySelector('#cmdkInput').addEventListener('keydown', (e) => {
      if (e.key === 'Escape') closePalette();
      if (e.key === 'Enter') {
        const first = el.querySelector('.cmdk-item');
        if (first) first.click();
      }
    });
  }

  function renderPalette(query = '') {
    const list = document.getElementById('cmdkList');
    if (!list) return;
    const q = query.trim().toLowerCase();
    const items = state.nav.filter((n) => !q || n.label.toLowerCase().includes(q));

    list.innerHTML = items.length
      ? items
          .map(
            (n) => `
        <div class="cmdk-item" data-key="${n.key}">
          ${icon(n.icon)}
          <span>${esc(n.label)}</span>
          <span class="kbd">${esc(n.subtitle || '')}</span>
        </div>`
          )
          .join('')
      : '<div class="cmdk-empty">Nothing matches that</div>';

    list.querySelectorAll('[data-key]').forEach((el) => {
      el.onclick = () => {
        navigate(el.dataset.key);
        closePalette();
      };
    });
  }

  function openPalette() {
    const el = document.getElementById('cmdk');
    if (!el) return;
    el.classList.add('open');
    const input = document.getElementById('cmdkInput');
    input.value = '';
    renderPalette('');
    setTimeout(() => input.focus(), 30);
  }

  function closePalette() {
    const el = document.getElementById('cmdk');
    if (el) el.classList.remove('open');
  }

  /* ---------- first-run tour ---------- */
  function startTour(user) {
    const key = `pp_tour_${user.role}`;
    if (localStorage.getItem(key)) return;

    const steps = [
      {
        el: () => document.querySelector('.sb-nav'),
        title: 'Your workspace',
        text: 'Switch between sections here. Everything updates live.'
      },
      {
        el: () => document.getElementById('bellBtn'),
        title: 'Notifications',
        text: 'Shortlists, interviews and messages land here.'
      },
      {
        el: () => document.getElementById('themeBtn'),
        title: 'Light or dark',
        text: 'Pick whatever is easier on your eyes. We remember it.'
      },
      {
        el: () => document.getElementById('menuBtn'),
        title: 'Pro tip',
        text: 'Press Ctrl + K anywhere to jump between pages.'
      }
    ];

    let index = 0;
    const tip = document.createElement('div');
    tip.className = 'tour-tip';
    const ring = document.createElement('div');
    ring.className = 'tour-ring';
    document.body.appendChild(tip);
    document.body.appendChild(ring);

    const finish = () => {
      localStorage.setItem(key, '1');
      tip.remove();
      ring.remove();
    };

    const show = () => {
      const step = steps[index];
      const target = step.el();
      if (!target) {
        index += 1;
        if (index < steps.length) show();
        else finish();
        return;
      }
      const rect = target.getBoundingClientRect();
      ring.style.top = `${rect.top - 6}px`;
      ring.style.left = `${rect.left - 6}px`;
      ring.style.width = `${rect.width + 12}px`;
      ring.style.height = `${rect.height + 12}px`;

      const below = rect.bottom + 12;
      tip.style.top = `${Math.min(window.innerHeight - 170, below)}px`;
      tip.style.left = `${Math.max(12, Math.min(window.innerWidth - 320, rect.left))}px`;
      tip.innerHTML = `
        <h4>${esc(step.title)}</h4>
        <p>${esc(step.text)}</p>
        <div class="row">
          <span class="small muted">${index + 1} / ${steps.length}</span>
          <div class="flex" style="gap:6px;">
            <button class="ghost xs" data-skip>Skip</button>
            <button class="xs" data-next>${index === steps.length - 1 ? 'Done' : 'Next'}</button>
          </div>
        </div>`;

      tip.querySelector('[data-skip]').onclick = finish;
      tip.querySelector('[data-next]').onclick = () => {
        index += 1;
        if (index < steps.length) show();
        else finish();
      };
    };

    setTimeout(show, 700);
  }

  return {
    mount,
    navigate,
    setBadge,
    openModal,
    closeModal,
    openDrawer,
    closeDrawer,
    openPalette,
    closePalette,
    refreshNotifications,
    pager,
    icon
  };
})();

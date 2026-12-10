/* Shared helpers: token storage, fetch wrapper, toasts, formatting */
const APP_CONFIG = window.APP_CONFIG || {};
// The frontend is a separate app from the API, so the API origin is configurable (see js/config.js)
const API_ORIGIN = String(APP_CONFIG.API_BASE_URL || 'http://localhost:5000').replace(/\/+$/, '');
const API_BASE = `${API_ORIGIN}/api`;

const TOKEN_KEY = 'pp_token';
const USER_KEY = 'pp_user';

const Auth = {
  token: () => localStorage.getItem(TOKEN_KEY),
  user: () => {
    try {
      return JSON.parse(localStorage.getItem(USER_KEY) || 'null');
    } catch (e) {
      return null;
    }
  },
  save(token, user) {
    localStorage.setItem(TOKEN_KEY, token);
    localStorage.setItem(USER_KEY, JSON.stringify(user));
  },
  updateUser(user) {
    localStorage.setItem(USER_KEY, JSON.stringify(user));
  },
  clear() {
    localStorage.removeItem(TOKEN_KEY);
    localStorage.removeItem(USER_KEY);
  },
  logout() {
    this.clear();
    window.location.href = '/login.html';
  }
};

/* Absolute URL for files served by the API (e.g. resume PDFs) */
function fileUrl(pathname) {
  if (!pathname) return '';
  if (/^https?:\/\//i.test(pathname)) return pathname;
  return `${API_ORIGIN}${pathname.startsWith('/') ? '' : '/'}${pathname}`;
}

/* Build a query string from an object, skipping empty values */
function qs(params = {}) {
  const search = new URLSearchParams();
  Object.entries(params).forEach(([key, value]) => {
    if (value === undefined || value === null || value === '') return;
    search.set(key, value);
  });
  const str = search.toString();
  return str ? `?${str}` : '';
}

async function api(path, options = {}) {
  const { method = 'GET', body, isForm = false } = options;
  const headers = {};
  if (!isForm) headers['Content-Type'] = 'application/json';
  const token = Auth.token();
  if (token) headers.Authorization = `Bearer ${token}`;

  const res = await fetch(API_BASE + path, {
    method,
    headers,
    body: isForm ? body : body !== undefined ? JSON.stringify(body) : undefined
  });

  let data = {};
  try {
    data = await res.json();
  } catch (e) {
    data = {};
  }

  if (res.status === 401) {
    Auth.clear();
    if (!window.location.pathname.endsWith('login.html') && window.location.pathname !== '/login.html') {
      window.location.href = '/login.html';
    }
  }
  if (!res.ok) {
    const err = new Error(data.message || `Request failed (${res.status})`);
    err.status = res.status;
    err.data = data;
    throw err;
  }
  return data;
}

/* ---------- notifications ---------- */
const Notifications = {
  list: (params = {}) => api(`/notifications${qs(params)}`),
  count: () => api('/notifications/count'),
  markRead: (id) => api(`/notifications/${id}/read`, { method: 'PATCH' }),
  markAllRead: () => api('/notifications/read-all', { method: 'PATCH' })
};

/* ---------- guard: only allow the right role on a page ---------- */
function guard(role) {
  const user = Auth.user();
  if (!Auth.token() || !user) {
    window.location.href = '/login.html';
    return null;
  }
  if (user.role !== role) {
    const home = { student: '/student.html', company: '/company.html', admin: '/admin.html' }[user.role];
    window.location.href = home || '/login.html';
    return null;
  }
  return user;
}

/* ---------- tiny toast ---------- */
let toastTimer;
function toast(message, type = '') {
  let el = document.getElementById('toast');
  if (!el) {
    el = document.createElement('div');
    el.id = 'toast';
    el.className = 'toast';
    document.body.appendChild(el);
  }
  const iconSvg =
    type === 'error'
      ? '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="12" r="9"/><path d="M12 8v5M12 16.5v.01"/></svg>'
      : type === 'ok'
      ? '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M20 6L9 17l-5-5"/></svg>'
      : '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="12" r="9"/><path d="M12 8v5M12 16.5v.01"/></svg>';
  el.innerHTML = `<span class="t-icon">${iconSvg}</span><span>${esc(message)}</span>`;
  el.className = `toast show ${type}`;
  el.setAttribute('role', 'status');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    el.className = 'toast';
  }, 3600);
}

/* ---------- formatting ---------- */
const esc = (value) =>
  String(value === undefined || value === null ? '' : value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');

const fmtDate = (d) => {
  if (!d) return '—';
  const date = new Date(d);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
};

const fmtDateTime = (d) => {
  if (!d) return '—';
  const date = new Date(d);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit'
  });
};

const fmtRelative = (d) => {
  if (!d) return '';
  const diff = Date.now() - new Date(d).getTime();
  const mins = Math.round(diff / 60000);
  if (mins < 1) return 'just now';
  if (mins < 60) return `${mins}m ago`;
  const hours = Math.round(mins / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.round(hours / 24);
  if (days < 30) return `${days}d ago`;
  return fmtDate(d);
};

const statusBadge = (status) =>
  `<span class="badge ${esc(String(status || '').toLowerCase())}">${esc(String(status || '').replace(/_/g, ' '))}</span>`;

const initials = (name = '') =>
  name
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0].toUpperCase())
    .join('');

const debounce = (fn, wait = 320) => {
  let t;
  return (...args) => {
    clearTimeout(t);
    t = setTimeout(() => fn(...args), wait);
  };
};

const emptyState = (message, sub = '') => `
  <div class="empty">
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6"><path d="M4 7h16M4 12h10M4 17h7"/></svg>
    <div>${esc(message)}</div>
    ${sub ? `<div class="small" style="margin-top:4px;">${esc(sub)}</div>` : ''}
  </div>`;

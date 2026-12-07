/* Small UX helpers: theme, skeletons, button loading, confirm dialogs, clipboard */
const Theme = (() => {
  const KEY = 'pp_theme';

  const systemPref = () =>
    window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';

  const current = () => document.documentElement.dataset.theme || systemPref();

  const icon = () =>
    current() === 'dark'
      ? '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"><circle cx="12" cy="12" r="4.2"/><path d="M12 2.6v2.2M12 19.2v2.2M2.6 12h2.2M19.2 12h2.2M5.4 5.4l1.6 1.6M17 17l1.6 1.6M18.6 5.4L17 7M7 17l-1.6 1.6"/></svg>'
      : '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"><path d="M20.5 14.3A8.5 8.5 0 0 1 9.7 3.5a8.5 8.5 0 1 0 10.8 10.8Z"/></svg>';

  const apply = (mode) => {
    if (mode === 'system') {
      document.documentElement.removeAttribute('data-theme');
      localStorage.removeItem(KEY);
    } else {
      document.documentElement.dataset.theme = mode;
      localStorage.setItem(KEY, mode);
    }
    sync();
    window.dispatchEvent(new CustomEvent('themechange', { detail: current() }));
  };

  const sync = () => {
    document.querySelectorAll('[data-theme-icon]').forEach((el) => {
      el.innerHTML = icon();
      el.setAttribute('aria-label', `Switch to ${current() === 'dark' ? 'light' : 'dark'} theme`);
      el.setAttribute('title', `Switch to ${current() === 'dark' ? 'light' : 'dark'} theme`);
    });
  };

  const toggle = () => apply(current() === 'dark' ? 'light' : 'dark');

  const init = () => {
    const saved = localStorage.getItem(KEY);
    if (saved) document.documentElement.dataset.theme = saved;
    sync();
  };

  return { init, toggle, sync, current };
})();

/* ---------- skeletons ---------- */
const Skeleton = {
  rows(count = 4, cols = 4) {
    return Array.from({ length: count })
      .map(
        () => `
      <div class="sk-row" aria-hidden="true">
        ${Array.from({ length: cols })
          .map((_, i) => `<span class="sk" style="max-width:${i === 0 ? '46%' : '18%'}"></span>`)
          .join('')}
      </div>`
      )
      .join('');
  },
  table(count = 4, cols = 4) {
    return `<div aria-busy="true" aria-label="Loading">${this.rows(count, cols)}</div>`;
  },
  cards(count = 4) {
    return `<div class="grid g-4">${Array.from({ length: count })
      .map(() => '<div class="sk sk-card"></div>')
      .join('')}</div>`;
  },
  block(height = 120) {
    return `<div class="sk" style="height:${height}px; border-radius:12px;" aria-busy="true"></div>`;
  }
};

/* ---------- button loading state ---------- */
function setBtnLoading(btn, label) {
  if (!btn) return;
  btn.dataset.label = btn.textContent;
  btn.classList.add('loading');
  btn.disabled = true;
  if (label) btn.setAttribute('aria-label', label);
}

function clearBtnLoading(btn) {
  if (!btn) return;
  btn.classList.remove('loading');
  btn.disabled = false;
  if (btn.dataset.label) btn.textContent = btn.dataset.label;
}

/* ---------- promise-based confirm dialog ---------- */
function confirmDialog({ title = 'Are you sure?', message = '', confirmText = 'Confirm', cancelText = 'Cancel', danger = false } = {}) {
  return new Promise((resolve) => {
    let backdrop = document.getElementById('confirmBackdrop');
    if (!backdrop) {
      backdrop = document.createElement('div');
      backdrop.className = 'modal-backdrop';
      backdrop.id = 'confirmBackdrop';
      document.body.appendChild(backdrop);
    }

    backdrop.innerHTML = `
      <div class="modal" style="max-width:440px;" role="dialog" aria-modal="true" aria-labelledby="confirmTitle">
        <div class="modal-head">
          <h2 id="confirmTitle">${esc(title)}</h2>
        </div>
        <div class="modal-body">
          <p class="small" style="color:var(--ink-2); line-height:1.6;">${esc(message)}</p>
          <div class="flex" style="justify-content:flex-end; margin-top:18px;">
            <button class="ghost" id="confirmCancel">${esc(cancelText)}</button>
            <button class="${danger ? 'bad' : ''}" id="confirmOk">${esc(confirmText)}</button>
          </div>
        </div>
      </div>`;

    const close = (value) => {
      backdrop.classList.remove('open');
      document.removeEventListener('keydown', onKey);
      resolve(value);
    };

    const onKey = (e) => {
      if (e.key === 'Escape') close(false);
      if (e.key === 'Enter') close(true);
    };

    backdrop.querySelector('#confirmOk').onclick = () => close(true);
    backdrop.querySelector('#confirmCancel').onclick = () => close(false);
    backdrop.onclick = (e) => {
      if (e.target === backdrop) close(false);
    };
    document.addEventListener('keydown', onKey);

    backdrop.classList.add('open');
    backdrop.querySelector('#confirmOk').focus();
  });
}

/* ---------- clipboard ---------- */
async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
    toast('Copied to clipboard', 'ok');
    return true;
  } catch (err) {
    toast('Could not copy — select the text manually', 'error');
    return false;
  }
}

Theme.init();

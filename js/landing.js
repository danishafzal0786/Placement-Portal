/* Landing page: live numbers, reveal-on-scroll, count-up */
(function landing() {
  const user = Auth.user();
  if (Auth.token() && user) {
    const home = { student: '/student.html', company: '/company.html', admin: '/admin.html' }[user.role];
    if (home) {
      const cta = document.getElementById('ctaPrimary');
      const navCta = document.getElementById('navCta');
      if (cta) {
        cta.textContent = `Open your dashboard →`;
        cta.onclick = () => (window.location.href = home);
      }
      if (navCta) {
        navCta.textContent = 'Dashboard';
        navCta.href = home;
      }
    }
  }

  const themeBtn = document.getElementById('themeBtn');
  if (themeBtn) themeBtn.onclick = () => Theme.toggle();

  /* ---------- reveal on scroll ---------- */
  const io = new IntersectionObserver(
    (entries) => {
      entries.forEach((entry) => {
        if (entry.isIntersecting) {
          entry.target.classList.add('in');
          io.unobserve(entry.target);
        }
      });
    },
    { threshold: 0.12 }
  );
  document.querySelectorAll('.reveal').forEach((el) => io.observe(el));

  /* ---------- count up ---------- */
  function countUp(el, target, { prefix = '', suffix = '', duration = 900 } = {}) {
    const start = performance.now();
    const from = 0;
    const step = (now) => {
      const p = Math.min(1, (now - start) / duration);
      const eased = 1 - Math.pow(1 - p, 3);
      const value = Math.round(from + (target - from) * eased);
      el.textContent = `${prefix}${value}${suffix}`;
      if (p < 1) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  }

  const AVATAR_COLORS = [
    ['#0f766e', '#2dd4bf'],
    ['#0b6b8f', '#22d3ee'],
    ['#15803d', '#4ade80'],
    ['#b45309', '#fbbf24'],
    ['#9f1239', '#fb7185'],
    ['#3f6212', '#a3e635']
  ];

  const initials = (name = '') =>
    name
      .split(' ')
      .filter(Boolean)
      .slice(0, 2)
      .map((p) => p[0].toUpperCase())
      .join('');

  /* ---------- load live data ---------- */
  async function load() {
    try {
      const [{ overview }, jobsRes] = await Promise.all([
        api('/public/overview'),
        api('/public/jobs').catch(() => ({ jobs: [] }))
      ]);

      // hero pill
      const pill = document.getElementById('heroPill');
      if (pill && overview.companies) {
        pill.textContent = `${overview.companies} companies · ${overview.jobs} live roles`;
      }

      // mock card
      const mockStudents = document.getElementById('mockStudents');
      const mockPlaced = document.getElementById('mockPlaced');
      const mockRate = document.getElementById('mockRate');
      if (mockStudents) mockStudents.textContent = overview.students;
      if (mockPlaced) mockPlaced.textContent = overview.placed;
      if (mockRate) mockRate.textContent = `${overview.placementRate}%`;

      // stat strip
      document.querySelectorAll('[data-count]').forEach((el) => {
        const key = el.dataset.count;
        const value = Number(overview[key] || 0);
        countUp(el, value, { prefix: el.dataset.prefix || '', suffix: el.dataset.suffix || '' });
      });

      // openings
      const strip = document.getElementById('jobStrip');
      if (strip) {
        const jobs = jobsRes.jobs || [];
        strip.innerHTML = jobs.length
          ? jobs
              .slice(0, 6)
              .map(
                (j) => `
            <a class="jcard" href="/login.html">
              <b>${esc(j.title)}</b>
              <div class="co">${esc(j.company)} · ${esc(j.location || 'Location TBD')}</div>
              <div class="meta">
                <span class="chip">${j.package ? `₹${j.package} LPA` : 'Stipend'}</span>
                <span class="chip">CGPA ≥ ${j.minCGPA || 0}</span>
                <span class="chip">${j.branches?.length ? esc(j.branches.join(', ')) : 'All branches'}</span>
              </div>
            </a>`
              )
              .join('')
          : '<p class="muted small">No live openings right now — sign in to browse.</p>';
      }

      // placement wall
      const wall = document.getElementById('wallGrid');
      if (wall) {
        const rows = overview.recentPlacements || [];
        wall.innerHTML = rows.length
          ? rows
              .slice(0, 9)
              .map((p, i) => {
                const [c1, c2] = AVATAR_COLORS[i % AVATAR_COLORS.length];
                return `
              <div class="wcard" style="animation-delay:${i * 60}ms;">
                <span class="av" style="background:linear-gradient(135deg, ${c1}, ${c2});">${esc(initials(p.student))}</span>
                <div style="min-width:0;">
                  <b>${esc(p.student)}</b>
                  <span>${esc(p.branch)} · ${esc(p.company)}</span>
                  <span>${esc(p.role)}</span>
                </div>
                ${p.package ? `<span class="pkg">₹${p.package}L</span>` : ''}
              </div>`;
              })
              .join('')
          : '<p class="muted small">Placements will appear here as offers roll in.</p>';
      }
    } catch (err) {
      // the landing page must never break because the API is down
      const pill = document.getElementById('heroPill');
      if (pill) pill.textContent = 'Demo deployment';
      document.querySelectorAll('[data-count]').forEach((el) => {
        el.textContent = '—';
      });
    }
  }

  load();
})();

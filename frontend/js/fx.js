/* Small delights: confetti, count-up numbers, reveal-on-scroll, gradient avatars */
const Fx = (() => {
  const COLORS = ['#0f766e', '#14b8a6', '#2dd4bf', '#15803d', '#f59e0b', '#b42318', '#0b6b8f'];

  function confetti({ count = 90, duration = 2600 } = {}) {
    if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    for (let i = 0; i < count; i += 1) {
      const piece = document.createElement('span');
      piece.className = 'confetti-piece';
      const color = COLORS[Math.floor(Math.random() * COLORS.length)];
      const size = 6 + Math.random() * 6;
      piece.style.left = `${Math.random() * 100}vw`;
      piece.style.width = `${size}px`;
      piece.style.height = `${size * 1.5}px`;
      piece.style.background = color;
      piece.style.opacity = '0.9';
      piece.style.animationDuration = `${1.6 + Math.random() * 1.4}s`;
      piece.style.animationDelay = `${Math.random() * 0.5}s`;
      document.body.appendChild(piece);
      setTimeout(() => piece.remove(), duration + 800);
    }
  }

  function countUp(el, target, { prefix = '', suffix = '', duration = 800 } = {}) {
    if (!el) return;
    const start = performance.now();
    const step = (now) => {
      const p = Math.min(1, (now - start) / duration);
      const eased = 1 - Math.pow(1 - p, 3);
      el.textContent = `${prefix}${Math.round(target * eased)}${suffix}`;
      if (p < 1) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  }

  function reveal(root = document) {
    const els = root.querySelectorAll('.reveal:not(.in)');
    if (!els.length) return;
    const io = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            entry.target.classList.add('in');
            io.unobserve(entry.target);
          }
        });
      },
      { threshold: 0.1 }
    );
    els.forEach((el) => io.observe(el));
  }

  const gradients = [
    ['#0f766e', '#2dd4bf'],
    ['#0b6b8f', '#22d3ee'],
    ['#15803d', '#4ade80'],
    ['#b45309', '#fbbf24'],
    ['#9f1239', '#fb7185'],
    ['#3f6212', '#a3e635']
  ];

  function avatarStyle(seed = '') {
    let hash = 0;
    for (let i = 0; i < seed.length; i += 1) hash = (hash * 31 + seed.charCodeAt(i)) % 997;
    const [a, b] = gradients[hash % gradients.length];
    return `background:linear-gradient(135deg, ${a}, ${b}); color:#fff;`;
  }

  return { confetti, countUp, reveal, avatarStyle };
})();

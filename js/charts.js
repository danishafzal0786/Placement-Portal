/* Tiny dependency-free SVG charts (no CDN, works offline) */
const Chart = (() => {
  const cssVar = (name, fallback) => {
    try {
      const value = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
      return value || fallback;
    } catch (e) {
      return fallback;
    }
  };

  // getters so charts follow the active light/dark theme
  const COLORS = {
    get brand() { return cssVar('--chart-1', '#0f766e'); },
    get brand2() { return cssVar('--chart-2', '#2dd4bf'); },
    get ok() { return cssVar('--chart-3', '#15803d'); },
    get warn() { return cssVar('--chart-4', '#d97706'); },
    get bad() { return cssVar('--chart-5', '#b42318'); },
    get info() { return cssVar('--chart-6', '#0b6b8f'); },
    get grid() { return cssVar('--chart-grid', '#efece4'); },
    get text() { return cssVar('--chart-text', '#7c8883'); },
    get ink() { return cssVar('--ink', '#15201d'); }
  };

  const max = (arr) => Math.max(1, ...arr.map((n) => Number(n) || 0));

  /** multi-series line chart */
  function line({ labels = [], series = [], height = 180 }) {
    const width = 640;
    const padL = 34;
    const padR = 12;
    const padT = 14;
    const padB = 26;
    const innerW = width - padL - padR;
    const innerH = height - padT - padB;
    const top = max(series.flatMap((s) => s.data));

    const x = (i) => padL + (labels.length === 1 ? innerW / 2 : (i * innerW) / (labels.length - 1));
    const y = (v) => padT + innerH - (Number(v) / top) * innerH;

    const gridLines = [0, 0.25, 0.5, 0.75, 1]
      .map((f) => {
        const yy = padT + innerH - f * innerH;
        return `<line x1="${padL}" y1="${yy}" x2="${width - padR}" y2="${yy}" stroke="${COLORS.grid}" stroke-width="1"/>
                <text x="${padL - 8}" y="${yy + 3.5}" text-anchor="end" font-size="9.5" fill="${COLORS.text}">${Math.round(
          top * f
        )}</text>`;
      })
      .join('');

    const paths = series
      .map((s) => {
        const pts = s.data.map((v, i) => `${x(i)},${y(v)}`).join(' ');
        const area = `${padL},${padT + innerH} ${pts} ${width - padR},${padT + innerH}`;
        return `
          ${s.fill !== false ? `<polygon points="${area}" fill="${s.color}" opacity="0.08"/>` : ''}
          <polyline points="${pts}" fill="none" stroke="${s.color}" stroke-width="2.2" stroke-linejoin="round" stroke-linecap="round"/>
          ${s.data
            .map(
              (v, i) =>
                `<circle cx="${x(i)}" cy="${y(v)}" r="2.8" fill="#fff" stroke="${s.color}" stroke-width="2"><title>${esc(
                  s.name
                )}: ${v}</title></circle>`
            )
            .join('')}`;
      })
      .join('');

    const xLabels = labels
      .map(
        (l, i) =>
          `<text x="${x(i)}" y="${height - 8}" text-anchor="middle" font-size="10" fill="${COLORS.text}">${esc(l)}</text>`
      )
      .join('');

    const legend = series
      .map(
        (s) =>
          `<span><i style="background:${s.color}"></i>${esc(s.name)}</span>`
      )
      .join('');

    return `
      <svg class="chart" viewBox="0 0 ${width} ${height}" preserveAspectRatio="none" role="img">
        ${gridLines}${paths}${xLabels}
      </svg>
      <div class="legend">${legend}</div>`;
  }

  /** horizontal bars: items = [{label, value, sub}] */
  function bars({ items = [], color = COLORS.brand, unit = '' }) {
    if (!items.length) return emptyState('No data yet');
    const top = max(items.map((i) => i.value));
    return items
      .map((item) => {
        const pct = Math.round((Number(item.value) / top) * 100);
        return `
        <div class="bar-row">
          <div title="${esc(item.label)}">${esc(item.label)}</div>
          <div class="bar-track"><div class="bar-fill" style="width:${pct}%; background:${color}"></div></div>
          <div class="num">${item.value}${unit}</div>
        </div>`;
      })
      .join('');
  }

  /** donut chart: items = [{label, value, color}] */
  function donut({ items = [], size = 150, thickness = 18, centerLabel = '', centerValue = '' }) {
    const total = items.reduce((a, b) => a + Number(b.value || 0), 0);
    const r = (size - thickness) / 2;
    const c = size / 2;
    const circ = 2 * Math.PI * r;
    let offset = 0;

    const segments = items
      .map((item) => {
        const value = Number(item.value || 0);
        const len = total ? (value / total) * circ : 0;
        const seg = `<circle cx="${c}" cy="${c}" r="${r}" fill="none" stroke="${item.color}" stroke-width="${thickness}"
          stroke-dasharray="${len} ${circ - len}" stroke-dashoffset="${-offset}" transform="rotate(-90 ${c} ${c})">
          <title>${esc(item.label)}: ${value}</title></circle>`;
        offset += len;
        return seg;
      })
      .join('');

    const legend = items
      .map(
        (i) =>
          `<span><i style="background:${i.color}"></i>${esc(i.label)}<strong style="color:${COLORS.ink}; margin-left:6px; font-variant-numeric:tabular-nums;">${i.value}</strong></span>`
      )
      .join('');

    return `
      <div class="flex" style="gap:18px; align-items:center;">
        <svg width="${size}" height="${size}" viewBox="0 0 ${size} ${size}" role="img">
          <circle cx="${c}" cy="${c}" r="${r}" fill="none" stroke="${COLORS.grid}" stroke-width="${thickness}"/>
          ${segments}
          <text x="${c}" y="${c - 2}" text-anchor="middle" font-size="20" font-weight="700" fill="${COLORS.ink}">${esc(
      String(centerValue)
    )}</text>
          <text x="${c}" y="${c + 15}" text-anchor="middle" font-size="9.5" fill="${COLORS.text}">${esc(centerLabel)}</text>
        </svg>
        <div class="legend" style="flex-direction:column; gap:6px; margin:0;">${legend}</div>
      </div>`;
  }

  /** sparkline for KPI cards */
  function spark(data = [], color = COLORS.brand, width = 110, height = 32) {
    if (!data.length) return '';
    const top = max(data);
    const step = width / Math.max(1, data.length - 1);
    const pts = data.map((v, i) => `${i * step},${height - (v / top) * (height - 4) - 2}`).join(' ');
    return `<svg width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" aria-hidden="true">
      <polyline points="${pts}" fill="none" stroke="${color}" stroke-width="1.8" stroke-linecap="round"/>
    </svg>`;
  }

  return { line, bars, donut, spark, COLORS };
})();

import { readFileSync, writeFileSync } from 'node:fs';
import { Resvg } from '@resvg/resvg-js';

const W = 880;
const H = 520;
const PAD = 40;

const MOCK = {
  name: 'BoHao Tu',
  login: 'sysuTobo',
  commits: 0,
  mergedPrs: 0,
  issues: 0,
  reviews: 0,
  contributedTo: 0,
  currentStreak: 0,
  longestStreak: 0,
  contribYear: 0,
  week: [
    { day: 'Tue', count: 0 },
    { day: 'Wed', count: 0 },
    { day: 'Thu', count: 0 },
    { day: 'Fri', count: 0 },
    { day: 'Sat', count: 0 },
    { day: 'Sun', count: 0 },
    { day: 'Mon', count: 0 },
  ],
  weekStart: 'Dec 2',
  weekEnd: 'Dec 8',
  langs: [],
  updatedAt: new Date().toISOString(),
};

const DATA = (() => {
  try {
    return JSON.parse(readFileSync('assets/stats-data.json', 'utf8'));
  } catch {
    return null;
  }
})();
const STATS = { ...MOCK, ...(DATA ?? {}) };
console.log(DATA ? 'stats: real data (assets/stats-data.json)' : 'stats: mock data (no stats-data.json)');

const PALETTES = {
  light: {
    card: '#FFFFFF',
    panel: '#F8FAFC',
    border: '#E3E8EF',
    ink: '#0B1220',
    sub: '#64748B',
    grid: '#E6EAF0',
    track: '#EEF2F7',
    commits: '#2563EB',
    prs: '#7C3AED',
    issues: '#D97706',
    reviews: '#059669',
    accentA: '#2563EB',
    accentB: '#7C3AED',
    accentC: '#059669',
  },
  dark: {
    card: '#0D1117',
    panel: '#161B22',
    border: '#30363D',
    ink: '#E6EDF3',
    sub: '#8B949E',
    grid: '#21262D',
    track: '#1B222B',
    commits: '#58A6FF',
    prs: '#BC8CFF',
    issues: '#E3B341',
    reviews: '#3FB950',
    accentA: '#58A6FF',
    accentB: '#BC8CFF',
    accentC: '#3FB950',
  },
};

const LANG_FALLBACK = ['#3B82F6', '#8B5CF6', '#F59E0B', '#10B981', '#EF4444', '#EC4899', '#14B8A6', '#94A3B8'];

const fmt = (n) => Number(n).toLocaleString('en-US');
const esc = (s) =>
  String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const clampText = (s, max) => (String(s).length > max ? `${String(s).slice(0, max - 1)}…` : String(s));
const pctStr = (p) => {
  const d = Number(p).toFixed(1);
  return d.endsWith('.0') ? d.slice(0, -2) : d;
};
const updatedLabel = (iso) => {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const m = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][d.getUTCMonth()];
  return `updated ${m} ${d.getUTCDate()}, ${d.getUTCFullYear()}`;
};

const FONT_FILES = [
  'fonts/Barlow-Regular.ttf',
  'fonts/Barlow-Medium.ttf',
  'fonts/Barlow-SemiBold.ttf',
  'fonts/Barlow-Bold.ttf',
];

function icon(kind, cx, cy, color) {
  const s = `fill="none" stroke="${color}" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"`;
  let body;
  switch (kind) {
    case 'commit':
      body = `<circle cx="12" cy="12" r="5" fill="${color}" fill-opacity="0.15"/><path d="M2 12h5M17 12h5"/>`;
      break;
    case 'pr':
      body = `<circle cx="5" cy="4.5" r="2.4"/><circle cx="5" cy="19.5" r="2.4"/><circle cx="19" cy="19.5" r="2.4"/><path d="M5 7v10M19 17.1v-2a4 4 0 0 0-4-4h-4.6"/><path d="M12.6 9.1 10.4 11.1l2.2 2"/>`;
      break;
    case 'issue':
      body = `<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="2.8" fill="${color}" stroke="none"/>`;
      break;
    case 'review':
      body = `<circle cx="12" cy="12" r="9"/><path d="M7.6 12.4l3 3 5.9-6.3"/>`;
      break;
    default:
      body = '';
  }
  const k = 20 / 24;
  return `<g transform="translate(${(cx - 10).toFixed(1)} ${(cy - 10).toFixed(1)}) scale(${k.toFixed(4)})" ${s}>${body}</g>`;
}

const KPI = [
  { kind: 'commit', label: 'COMMITS', key: 'commits', color: 'commits' },
  { kind: 'pr', label: 'MERGED', key: 'mergedPrs', color: 'prs' },
  { kind: 'issue', label: 'ISSUES', key: 'issues', color: 'issues' },
  { kind: 'review', label: 'REVIEWS', key: 'reviews', color: 'reviews' },
];

function kpiTiles(P) {
  const y = 128;
  const h = 104;
  const w = 188;
  const gap = 16;
  return KPI.map((k, i) => {
    const x = PAD + i * (w + gap);
    const c = P[k.color];
    return `<g>
      <rect x="${x}" y="${y}" width="${w}" height="${h}" rx="14" fill="${P.panel}" stroke="${P.border}" stroke-width="1"/>
      <circle cx="${x + 34}" cy="${y + 38}" r="17" fill="${c}" fill-opacity="0.10"/>
      ${icon(k.kind, x + 34, y + 38, c)}
      <text x="${x + 60}" y="${y + 43}" font-family="Barlow" font-size="11.5" font-weight="600" letter-spacing="1.1" fill="${P.sub}">${k.label}</text>
      <text x="${x + w - 18}" y="${y + 88}" text-anchor="end" font-family="Barlow" font-size="32" font-weight="700" fill="${P.ink}">${fmt(STATS[k.key])}</text>
    </g>`;
  }).join('');
}

function languagePanel(P) {
  const x0 = PAD;
  const ribbonW = 470;
  const ribbonY = 302;
  const ribbonH = 12;
  const langs = STATS.langs.slice(0, 8);
  const total = langs.reduce((s, l) => s + Number(l.pct), 0) || 1;

  let acc = 0;
  const segs = langs
    .map((l, i) => {
      const left = x0 + (acc / total) * ribbonW;
      acc += Number(l.pct);
      const right = x0 + (acc / total) * ribbonW;
      const gap = i < langs.length - 1 ? 2 : 0;
      const w = Math.max(0, right - left - gap);
      const color = l.color || LANG_FALLBACK[i % LANG_FALLBACK.length];
      return `<rect x="${left.toFixed(1)}" y="${ribbonY}" width="${w.toFixed(1)}" height="${ribbonH}" fill="${color}"/>`;
    })
    .join('');

  const half = Math.ceil(langs.length / 2);
  const colX = [x0, 275];
  const legend = langs
    .map((l, i) => {
      const col = i < half ? 0 : 1;
      const row = i < half ? i : i - half;
      const y = 346 + row * 26;
      const cx = colX[col];
      const color = l.color || LANG_FALLBACK[i % LANG_FALLBACK.length];
      return `<circle cx="${cx + 4}" cy="${y - 4.5}" r="4" fill="${color}"/>
      <text x="${cx + 16}" y="${y}" font-family="Barlow" font-size="13.5" fill="${P.ink}">${esc(clampText(l.name, 15))}</text>
      <text x="${cx + 232}" y="${y}" text-anchor="end" font-family="Barlow" font-size="13.5" font-weight="600" fill="${P.sub}">${pctStr(l.pct)}%</text>`;
    })
    .join('');

  return `<text x="${x0}" y="288" font-family="Barlow" font-size="14" font-weight="600" fill="${P.ink}">Top languages</text>
    <defs><clipPath id="ribbon"><rect x="${x0}" y="${ribbonY}" width="${ribbonW}" height="${ribbonH}" rx="${ribbonH / 2}"/></clipPath></defs>
    <g clip-path="url(#ribbon)"><rect x="${x0}" y="${ribbonY}" width="${ribbonW}" height="${ribbonH}" fill="${P.track}"/>${segs}</g>
    ${legend}`;
}

function weekPanel(P) {
  const x0 = 560;
  const baseline = 448;
  const maxH = 104;
  const slot = 40;
  const barW = 24;
  const wk = STATS.week.slice(-7);
  const max = Math.max(...wk.map((d) => d.count), 1);
  const bars = wk
    .map((d, i) => {
      const cx = x0 + slot / 2 + i * slot;
      const h = d.count === 0 ? 3 : Math.max(6, (d.count / max) * maxH);
      const top = baseline - h;
      const today = i === wk.length - 1;
      const op = today ? 1 : 0.4;
      return `<rect x="${cx - barW / 2}" y="${top.toFixed(1)}" width="${barW}" height="${h.toFixed(1)}" rx="5" fill="${P.accentA}" opacity="${op}"/>
      <text x="${cx}" y="${(top - 8).toFixed(1)}" text-anchor="middle" font-family="Barlow" font-size="11.5" font-weight="600" fill="${today ? P.ink : P.sub}">${d.count}</text>
      <text x="${cx}" y="${baseline + 18}" text-anchor="middle" font-family="Barlow" font-size="11" fill="${today ? P.ink : P.sub}"${today ? ' font-weight="600"' : ''}>${esc(d.day)}</text>`;
    })
    .join('');

  return `<text x="${x0}" y="288" font-family="Barlow" font-size="14" font-weight="600" fill="${P.ink}">This week</text>
    <text x="${x0}" y="307" font-family="Barlow" font-size="11" fill="${P.sub}">${esc(STATS.weekStart)} – ${esc(STATS.weekEnd)} · UTC</text>
    <line x1="${x0}" y1="${baseline}" x2="${x0 + 280}" y2="${baseline}" stroke="${P.grid}" stroke-width="1"/>
    ${bars}`;
}

function footer(P) {
  const y = 496;
  const s = 12.5;
  return `<text x="${PAD}" y="${y}" font-family="Barlow" font-size="${s}" fill="${P.sub}"><tspan font-weight="600" fill="${P.ink}">${fmt(STATS.contribYear)}</tspan> contributions in the past year<tspan fill="${P.sub}" fill-opacity="0.6">  ·  </tspan>current streak <tspan font-weight="600" fill="${P.ink}">${STATS.currentStreak}d</tspan> (best ${STATS.longestStreak}d)<tspan fill="${P.sub}" fill-opacity="0.6">  ·  </tspan>contributed to <tspan font-weight="600" fill="${P.ink}">${fmt(STATS.contributedTo)}</tspan> repos</text>`;
}

function card(P) {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">
  <defs>
    <linearGradient id="accent" x1="0" y1="0" x2="1" y2="0">
      <stop offset="0" stop-color="${P.accentA}"/><stop offset="0.5" stop-color="${P.accentB}"/><stop offset="1" stop-color="${P.accentC}"/>
    </linearGradient>
    <clipPath id="cardclip"><rect x="0" y="0" width="${W}" height="${H}" rx="20"/></clipPath>
  </defs>
  <rect x="0.5" y="0.5" width="${W - 1}" height="${H - 1}" rx="20" fill="${P.card}" stroke="${P.border}" stroke-width="1"/>
  <g clip-path="url(#cardclip)"><rect x="0" y="0" width="${W}" height="4" fill="url(#accent)"/></g>
  <text x="${PAD}" y="64" font-family="Barlow" font-size="30" font-weight="600" fill="${P.ink}">${esc(clampText(STATS.name, 30))}</text>
  <text x="${PAD}" y="90" font-family="Barlow" font-size="14" fill="${P.sub}">@${esc(STATS.login)} · GitHub activity</text>
  <text x="${W - PAD}" y="64" text-anchor="end" font-family="Barlow" font-size="12" fill="${P.sub}">${esc(updatedLabel(STATS.updatedAt))}</text>
  <line x1="${PAD}" y1="110" x2="${W - PAD}" y2="110" stroke="${P.grid}" stroke-width="1"/>
  ${kpiTiles(P)}
  <line x1="${PAD}" y1="258" x2="${W - PAD}" y2="258" stroke="${P.grid}" stroke-width="1"/>
  ${languagePanel(P)}
  <line x1="530" y1="278" x2="530" y2="470" stroke="${P.grid}" stroke-width="1" stroke-dasharray="3 5"/>
  ${weekPanel(P)}
  ${footer(P)}
</svg>`;
}

function renderPNG(svg, name) {
  const png = new Resvg(svg, {
    fitTo: { mode: 'width', value: W * 2 },
    font: {
      fontFiles: FONT_FILES,
      loadSystemFonts: false,
      defaultFontFamily: 'Barlow',
      sansSerifFamily: 'Barlow',
    },
  })
    .render()
    .asPng();
  writeFileSync(`assets/${name}.png`, png);
  console.log(`  ${name.padEnd(12)} ${(png.length / 1024).toFixed(1)} KB`);
}

function assertions() {
  const problems = [];
  const kpiW = 188 - 36;
  for (const k of KPI) {
    const est = String(fmt(STATS[k.key])).length * 32 * 0.62;
    if (est > kpiW) problems.push(`${k.label} value too wide: ~${est.toFixed(0)} > ${kpiW}`);
  }
  const weekCount = STATS.week.length;
  if (weekCount < 1 || weekCount > 7) problems.push(`week must have 1..7 entries, got ${weekCount}`);
  const langSum = STATS.langs.slice(0, 8).reduce((s, l) => s + Number(l.pct), 0);
  if (langSum > 100.5) problems.push(`language shares exceed 100% (${langSum.toFixed(1)})`);
  if (problems.length) throw new Error(`ASSERT FAILED\n${problems.join('\n')}`);
  console.log('invariants ok');
}

assertions();
console.log('— render (2x) —');
for (const [mode, P] of Object.entries(PALETTES)) {
  renderPNG(card(P), `stats-${mode}`);
}

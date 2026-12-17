"use strict";
/* Platine — lecteur audio */

const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
const api = () => window.go.main.App;
const rt = () => window.runtime;

/* ================================================================ Icônes */
const ICONS = {
  disc: '<circle cx="12" cy="12" r="10"/><circle cx="12" cy="12" r="2.5"/><path d="M12 5.5a6.5 6.5 0 0 1 6.5 6.5"/>',
  grid: '<rect x="3" y="3" width="7.5" height="7.5" rx="1.5"/><rect x="13.5" y="3" width="7.5" height="7.5" rx="1.5"/><rect x="3" y="13.5" width="7.5" height="7.5" rx="1.5"/><rect x="13.5" y="13.5" width="7.5" height="7.5" rx="1.5"/>',
  list: '<path d="M8 6h13M8 12h13M8 18h13M3.5 6h.01M3.5 12h.01M3.5 18h.01"/>',
  queue: '<path d="M3 6h12M3 12h12M3 18h8"/><path d="M17 15v6l5-3z" fill="currentColor"/>',
  gear: '<path d="M12.2 2h-.4a2 2 0 0 0-2 2v.2a2 2 0 0 1-1 1.7l-.4.3a2 2 0 0 1-2 0l-.2-.1a2 2 0 0 0-2.7.7l-.2.4a2 2 0 0 0 .7 2.7l.2.1a2 2 0 0 1 1 1.7v.5a2 2 0 0 1-1 1.8l-.2.1a2 2 0 0 0-.7 2.7l.2.4a2 2 0 0 0 2.7.7l.2-.1a2 2 0 0 1 2 0l.4.3a2 2 0 0 1 1 1.7v.2a2 2 0 0 0 2 2h.4a2 2 0 0 0 2-2v-.2a2 2 0 0 1 1-1.7l.4-.3a2 2 0 0 1 2 0l.2.1a2 2 0 0 0 2.7-.7l.2-.4a2 2 0 0 0-.7-2.7l-.2-.1a2 2 0 0 1-1-1.8v-.5a2 2 0 0 1 1-1.7l.2-.1a2 2 0 0 0 .7-2.7l-.2-.4a2 2 0 0 0-2.7-.7l-.2.1a2 2 0 0 1-2 0l-.4-.3a2 2 0 0 1-1-1.7V4a2 2 0 0 0-2-2z"/><circle cx="12" cy="12" r="3"/>',
  file: '<path d="M14.5 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7.5z"/><path d="M14 2v6h6"/><circle cx="10" cy="16" r="2"/><path d="M12 16v-5l3 1"/>',
  folder: '<path d="M20 20a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.9a2 2 0 0 1-1.7-.9L9.6 3.9A2 2 0 0 0 7.9 3H4a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2z"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="m21 21-4.3-4.3"/>',
  play: '<path d="M7 4.6v14.8a1 1 0 0 0 1.5.86l12.3-7.4a1 1 0 0 0 0-1.72L8.5 3.74A1 1 0 0 0 7 4.6z" fill="currentColor" stroke="none"/>',
  pause: '<rect x="6" y="4" width="4" height="16" rx="1.2" fill="currentColor" stroke="none"/><rect x="14" y="4" width="4" height="16" rx="1.2" fill="currentColor" stroke="none"/>',
  prev: '<path d="M19 5.5v13a1 1 0 0 1-1.55.83L8 13v0a1.2 1.2 0 0 1 0-2l9.45-6.33A1 1 0 0 1 19 5.5z" fill="currentColor" stroke="none"/><rect x="5" y="5" width="2.4" height="14" rx="1.1" fill="currentColor" stroke="none"/>',
  next: '<path d="M5 5.5v13a1 1 0 0 0 1.55.83L16 13a1.2 1.2 0 0 0 0-2L6.55 4.67A1 1 0 0 0 5 5.5z" fill="currentColor" stroke="none"/><rect x="16.6" y="5" width="2.4" height="14" rx="1.1" fill="currentColor" stroke="none"/>',
  shuffle: '<path d="M2 18h1.4a4 4 0 0 0 3.3-1.8l6.6-8.4A4 4 0 0 1 16.6 6H22M18 2l4 4-4 4M2 6h1.9a4 4 0 0 1 3.2 1.6M22 18h-5.4a4 4 0 0 1-3.2-1.6M18 14l4 4-4 4"/>',
  repeat: '<path d="m17 2 4 4-4 4"/><path d="M3 11v-1a4 4 0 0 1 4-4h14M7 22l-4-4 4-4"/><path d="M21 13v1a4 4 0 0 1-4 4H3"/>',
  vol: '<path d="M11 4.7a.7.7 0 0 0-1.2-.5L6.4 7.6A1.4 1.4 0 0 1 5.4 8H3a1 1 0 0 0-1 1v6a1 1 0 0 0 1 1h2.4a1.4 1.4 0 0 1 1 .4l3.4 3.4a.7.7 0 0 0 1.2-.5z"/><path d="M16 9a5 5 0 0 1 0 6M19.4 18.4a9 9 0 0 0 0-12.8"/>',
  vollow: '<path d="M11 4.7a.7.7 0 0 0-1.2-.5L6.4 7.6A1.4 1.4 0 0 1 5.4 8H3a1 1 0 0 0-1 1v6a1 1 0 0 0 1 1h2.4a1.4 1.4 0 0 1 1 .4l3.4 3.4a.7.7 0 0 0 1.2-.5z"/><path d="M16 9a5 5 0 0 1 0 6"/>',
  mute: '<path d="M11 4.7a.7.7 0 0 0-1.2-.5L6.4 7.6A1.4 1.4 0 0 1 5.4 8H3a1 1 0 0 0-1 1v6a1 1 0 0 0 1 1h2.4a1.4 1.4 0 0 1 1 .4l3.4 3.4a.7.7 0 0 0 1.2-.5z"/><path d="m22 9-6 6M16 9l6 6"/>',
  mic: '<path d="M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3z"/><path d="M19 10v2a7 7 0 0 1-14 0v-2M12 19v3"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  trash: '<path d="M3 6h18M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/>',
  x: '<path d="M18 6 6 18M6 6l12 12"/>',
  monitor: '<rect x="2" y="3" width="20" height="14" rx="2"/><path d="M8 21h8M12 17v4"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M6.3 17.7l-1.4 1.4M19.1 4.9l-1.4 1.4"/>',
  moon: '<path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9z"/>',
  refresh: '<path d="M3 12a9 9 0 0 1 15-6.7L21 8M21 3v5h-5M21 12a9 9 0 0 1-15 6.7L3 16M3 21v-5h5"/>',
  external: '<path d="M15 3h6v6M10 14 21 3M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/>',
  back: '<path d="m15 18-6-6 6-6"/>',
  playnext: '<path d="M3 6h12M3 12h8M3 18h8"/><path d="M15 12v8M11 16h8"/>',
  album: '<circle cx="12" cy="12" r="10"/><circle cx="12" cy="12" r="3"/>',
  sliders: '<path d="M4 21v-7M4 10V3M12 21v-9M12 8V3M20 21v-5M20 12V3M1 14h6M9 8h6M17 16h6"/>',
  lathe: '<circle cx="10" cy="13" r="8.5"/><circle cx="10" cy="13" r="1.6"/><path d="M10 7.5a5.5 5.5 0 0 1 5.5 5.5"/><path d="M21.5 2.5 15 9" stroke-width="2.2"/><path d="m15 9-1.6 1.6"/>',
  lock: '<rect x="4.5" y="10.5" width="15" height="11" rx="2.2"/><path d="M8 10.5V7a4 4 0 0 1 8 0v3.5"/>',
  tag: '<path d="M12.6 2.6A2 2 0 0 0 11.2 2H4a2 2 0 0 0-2 2v7.2a2 2 0 0 0 .6 1.4l8.7 8.7a2.4 2.4 0 0 0 3.4 0l6.6-6.6a2.4 2.4 0 0 0 0-3.4z"/><circle cx="7.5" cy="7.5" r="1.2" fill="currentColor"/>',
  more: '<circle cx="5" cy="12" r="1.3" fill="currentColor"/><circle cx="12" cy="12" r="1.3" fill="currentColor"/><circle cx="19" cy="12" r="1.3" fill="currentColor"/>',
  check: '<path d="M20 6 9 17l-5-5"/>',
  image: '<rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="9" cy="9" r="2"/><path d="m21 15-3.1-3.1a2 2 0 0 0-2.8 0L6 21"/>',
  type: '<path d="M4 7V4h16v3M9 20h6M12 4v16"/>',
  eraser: '<path d="m7 21-4.3-4.3a1 1 0 0 1 0-1.4l10-10a1 1 0 0 1 1.4 0l5.6 5.6a1 1 0 0 1 0 1.4L11 21M22 21H7M5 11l9 9"/>',
  gauge: '<path d="m12 14 4-4"/><path d="M3.3 19a10 10 0 1 1 17.4 0"/>',
  alert: '<path d="m21.7 18-8-14a2 2 0 0 0-3.4 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.7-3z"/><path d="M12 9v4M12 17h.01"/>',
  stop: '<rect x="6" y="6" width="12" height="12" rx="2" fill="currentColor" stroke="none"/>',
  undo: '<path d="M3 7v6h6"/><path d="M21 17a9 9 0 0 0-15-6.7L3 13"/>',
  playlist: '<path d="M3 6h13M3 11h13M3 16h8"/><circle cx="17" cy="18" r="2.6"/><path d="M19.6 18V9.5l2.4-1"/>',
  addlist: '<path d="M3 6h12M3 11h12M3 16h7"/><path d="M18 13v8M14 17h8"/>',
  edit: '<path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"/>',
  copy: '<rect x="9" y="9" width="12" height="12" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/>',
  grip: '<circle cx="9" cy="6" r="1.2" fill="currentColor" stroke="none"/><circle cx="15" cy="6" r="1.2" fill="currentColor" stroke="none"/><circle cx="9" cy="12" r="1.2" fill="currentColor" stroke="none"/><circle cx="15" cy="12" r="1.2" fill="currentColor" stroke="none"/><circle cx="9" cy="18" r="1.2" fill="currentColor" stroke="none"/><circle cx="15" cy="18" r="1.2" fill="currentColor" stroke="none"/>',
  xfade: '<path d="M3 7h3c5 0 7 10 12 10h3"/><path d="M3 17h3c5 0 7-10 12-10h3"/>',
};
const GLYPH = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2.5 21.5 12 12 21.5 2.5 12z" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/><path d="M6.6 12.4c1.2-2.3 2.4-2.3 3.6 0s2.4 2.3 3.6 0 2.4-2.3 3.6 0" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg>';
const icon = (n) => `<svg class="ic" viewBox="0 0 24 24">${ICONS[n] || ""}</svg>`;
function hydrate(root = document) { $$("i[data-icon]", root).forEach((el) => { if (!el.firstChild) el.innerHTML = icon(el.dataset.icon); }); }
function setIcon(el, n) { el.dataset.icon = n; el.innerHTML = icon(n); }

/* ================================================================ Utilitaires */
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const nf = (n, d = 1) => Number(n).toLocaleString(I18N.locale(), { maximumFractionDigits: d });
const khz = (r) => nf(r / 1000, 1);
function fmtTime(s) {
  if (!isFinite(s) || s < 0) s = 0;
  s = Math.floor(s);
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), x = s % 60;
  return h ? `${h}:${String(m).padStart(2, "0")}:${String(x).padStart(2, "0")}` : `${m}:${String(x).padStart(2, "0")}`;
}
function fmtLong(s) {
  const m = Math.round((s || 0) / 60);
  if (m >= 60) return `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, "0")}`;
  return `${m} min`;
}
const plural = (n, s, p) => `${n.toLocaleString(I18N.locale())} ${n > 1 ? p || s + "s" : s}`;
const debounce = (fn, ms) => { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); }; };
const norm = (s) => String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
const chName = (n) => (n === 1 ? "Mono" : n === 2 ? "Stéréo" : n === 6 ? "5.1" : n === 8 ? "7.1" : n ? `${n} canaux` : "");

/* ================================================================ État */
const S = {
  cfg: {}, mediaUrl: "", accentWin: "", coverAccent: null,
  lib: { tracks: [], albums: [], folders: [], byId: new Map(), albumByKey: new Map() },
  queue: [], order: [], pos: -1, source: "", // source : "album" ou autre (pour ReplayGain auto)
  shuffle: false, repeat: "off", volume: 0.8, muted: false,
  view: "now", prevView: "albums", album: null,
  trackSort: { key: "artist", asc: true }, trackList: [], selTrack: null,
  detail: null, lrc: null, lrcIdx: -1,
};
const cur = () => (S.pos >= 0 && S.pos < S.order.length ? S.queue[S.order[S.pos]] : null);
const COVER_SIZES = [64, 96, 160, 360, 600, 900];
const snapCover = (n) => COVER_SIZES.find((c) => c >= n) || 900;
const coverURL = (key, s = 600) => (key ? `${S.mediaUrl}/cover/${key}?s=${snapCover(s)}` : "");
const coverLayers = (key, s) => (key ? `url('${coverURL(key, s)}'), url('${coverURL(key, 160)}')` : "");
const warmed = new Set();
function warmCover(key) { // précharge la pochette en grand (piste suivante)
  if (!key || warmed.has(key)) return;
  warmed.add(key);
  const a = new Image(); a.src = coverURL(key, 160);
  const b = new Image(); b.decoding = "async"; b.src = coverURL(key, 900);
}
const mediaURL = (t, tc) => `${S.mediaUrl}/media/${t.id}${tc ? "?t=1" : ""}`;
const saveCfg = debounce(() => api().SaveConfig(S.cfg), 300);

function quality(t) {
  if (!t) return { main: "—", short: "", hi: false, cd: false, label: "" };
  const hi = t.lossless && (t.bits > 16 || t.rate > 48000);
  const cd = t.lossless && t.bits === 16 && t.rate === 44100;
  let main, short;
  if (t.lossless && t.bits && t.rate) {
    main = `${t.bits}<small>bits</small> / ${khz(t.rate)}<small>kHz</small>`;
    short = `${t.format} ${t.bits}/${khz(t.rate)}`;
  } else if (t.rate) {
    main = (t.kbps ? `${t.kbps}<small>kb/s</small> · ` : "") + `${khz(t.rate)}<small>kHz</small>`;
    short = `${t.format}${t.kbps ? " " + t.kbps : ""}`;
  } else { main = "—"; short = t.format; }
  const label = hi ? "Hi-Res Lossless" : t.lossless ? "Lossless" : "";
  const res = t.lossless && t.bits && t.rate ? `${t.bits} bits / ${khz(t.rate)} kHz` : t.kbps ? `${t.kbps} kb/s` + (t.rate ? ` · ${khz(t.rate)} kHz` : "") : t.rate ? `${khz(t.rate)} kHz` : "";
  return { main, short, hi, cd, label, res };
}

/* ================================================================ Thème et accent */
const mq = matchMedia("(prefers-color-scheme: dark)");
const isDark = () => S.cfg.theme === "dark" || (S.cfg.theme !== "light" && mq.matches);
function applyTheme() { document.documentElement.dataset.theme = isDark() ? "dark" : "light"; applyAccent(); applyMesh(); }
// Fond animé : 4 couleurs de la pochette, adaptées au thème
function applyMesh() {
  const mesh = document.getElementById("mesh");
  if (!mesh) return;
  const pal = S.palette;
  mesh.classList.toggle("has", !!(pal && pal.length));
  if (!pal || !pal.length) return;
  const dark = isDark();
  pal.forEach((c, i) => {
    // saturation selon la couleur réelle : une zone grise reste grise au lieu d'être poussée vers une teinte vive
    const chroma = c.c ?? c.s;
    const sat = chroma < 0.1 ? Math.min(c.s, 0.08) : Math.min(Math.max(c.s, 0.3), 0.85) * Math.min(1, chroma * 2.2);
    const L = dark ? Math.min(Math.max(c.l, 0.2), 0.42) : Math.min(Math.max(c.l, 0.72), 0.86);
    mesh.style.setProperty(`--m${i + 1}`, hsl(c.h, sat, L));
  });
}
mq.addEventListener("change", applyTheme);

function hexToHsl(hex) {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex || "");
  if (!m) return { h: 220, s: 0.9, l: 0.6 };
  const n = parseInt(m[1], 16);
  return rgbToHsl((n >> 16) & 255, (n >> 8) & 255, n & 255);
}
function rgbToHsl(r, g, b) {
  r /= 255; g /= 255; b /= 255;
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b), l = (mx + mn) / 2;
  let h = 0, s = 0;
  if (mx !== mn) {
    const d = mx - mn;
    s = l > 0.5 ? d / (2 - mx - mn) : d / (mx + mn);
    h = (mx === r ? (g - b) / d + (g < b ? 6 : 0) : mx === g ? (b - r) / d + 2 : (r - g) / d + 4) * 60;
  }
  return { h, s, l, c: mx - mn }; // c = chroma : la vraie « quantité de couleur » (fiable près du blanc et du noir)
}
const hsl = (h, s, l, a = 1) => `hsl(${h.toFixed(1)} ${(s * 100).toFixed(1)}% ${(Math.max(0, Math.min(1, l)) * 100).toFixed(1)}% / ${a})`;
function accentSource() {
  if (S.cfg.accent === "cover") return S.coverAccent || S.accentWin || "#4f8cff";
  if (S.cfg.accent === "windows") return S.accentWin || "#4f8cff";
  return S.cfg.accent || "#4f8cff";
}
function applyAccent() {
  const src = accentSource();
  const { h, s, l } = typeof src === "string" ? hexToHsl(src) : src;
  const dark = isDark();
  const sat = Math.min(Math.max(s, 0.45), 0.9);
  const L = dark ? Math.min(Math.max(l, 0.62), 0.72) : Math.min(Math.max(l, 0.38), 0.48);
  const st = document.documentElement.style;
  st.setProperty("--accent", hsl(h, sat, L));
  st.setProperty("--accent-strong", hsl(h, sat, dark ? L + 0.07 : L - 0.07));
  st.setProperty("--accent-soft", hsl(h, sat, L, dark ? 0.16 : 0.11));
  st.setProperty("--on-accent", dark ? "#0b0b0d" : "#ffffff");
  S.accentRGB = hslToRgb(h, sat, L);
}
function hslToRgb(h, s, l) {
  const k = (n) => (n + h / 30) % 12, a = s * Math.min(l, 1 - l);
  const f = (n) => l - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)));
  return [Math.round(f(0) * 255), Math.round(f(8) * 255), Math.round(f(4) * 255)];
}
// Couleur dominante (vive) d'une pochette
function extractAccent(url) {
  return new Promise((res) => {
    if (!url) return res(null);
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => {
      try {
        const c = document.createElement("canvas");
        c.width = c.height = 48;
        const g = c.getContext("2d", { willReadFrequently: true });
        g.drawImage(img, 0, 0, 48, 48);
        const d = g.getImageData(0, 0, 48, 48).data;
        const bins = Array.from({ length: 24 }, () => ({ w: 0, h: 0, s: 0, l: 0 }));
        for (let i = 0; i < d.length; i += 4) {
          const p = rgbToHsl(d[i], d[i + 1], d[i + 2]);
          if (p.c < 0.12) continue; // gris, blanc, noir : pas une couleur (le bruit de compression des fonds blancs donnait des teintes criardes)
          const w = p.c * p.c * (1 - Math.abs(p.l - 0.52) * 1.4);
          if (w <= 0.01) continue;
          const b = bins[Math.floor(p.h / 15) % 24];
          b.w += w; b.h += p.h * w; b.s += p.s * w; b.l += p.l * w; b.c = (b.c || 0) + p.c * w;
        }
        const ranked = bins.filter((b) => b.w > 1.2).sort((a, b) => b.w - a.w).map((b) => ({ h: b.h / b.w, s: b.s / b.w, l: b.l / b.w, c: b.c / b.w }));
        const best = bins.reduce((a, b) => (b.w > a.w ? b : a));
        const acc = best.w > 4 ? { h: best.h / best.w, s: best.s / best.w, l: best.l / best.w } : null;
        // couleurs moyennes par quadrant, pour compléter la palette
        const quad = [];
        for (const [qx, qy] of [[0, 0], [1, 0], [1, 1], [0, 1]]) {
          let r = 0, gg = 0, bb = 0, n = 0;
          for (let y = qy * 24; y < qy * 24 + 24; y++) for (let x = qx * 24; x < qx * 24 + 24; x++) { const i = (y * 48 + x) * 4; r += d[i]; gg += d[i + 1]; bb += d[i + 2]; n++; }
          quad.push(rgbToHsl(r / n, gg / n, bb / n));
        }
        const pal = [...ranked.slice(0, 4)];
        for (const q of quad) if (pal.length < 4) pal.push(q);
        res({ accent: acc, palette: pal.slice(0, 4) });
      } catch (e) { res(null); }
    };
    img.onerror = () => res(null);
    img.src = url;
  });
}

/* ================================================================ Toasts et menu contextuel */
function toast(msg, kind = "", action = null, ms = 3800) {
  const el = document.createElement("div");
  el.className = "toast " + kind;
  el.innerHTML = `<span class="ti"></span><span>${msg}</span>`;
  if (action) {
    const b = document.createElement("button");
    b.className = "btn btn-sm"; b.textContent = action.label;
    b.onclick = () => { action.fn(); el.remove(); };
    el.appendChild(b);
  }
  $("#toasts").appendChild(el);
  setTimeout(() => { el.classList.add("out"); setTimeout(() => el.remove(), 220); }, ms);
}
function contextMenu(e, items) {
  e.preventDefault();
  const m = $("#ctxmenu");
  m.innerHTML = items.map((it, i) => (it === "-" ? "<hr>" : `<button data-i="${i}"><i data-icon="${it.icon}"></i>${esc(it.label)}</button>`)).join("");
  hydrate(m);
  m.hidden = false;
  const r = m.getBoundingClientRect();
  m.style.left = Math.min(e.clientX, innerWidth - r.width - 8) + "px";
  m.style.top = Math.min(e.clientY, innerHeight - r.height - 8) + "px";
  m.onclick = (ev) => { const b = ev.target.closest("button"); if (b) { m.hidden = true; items[+b.dataset.i].fn(); } };
}
document.addEventListener("mousedown", (e) => { if (!e.target.closest("#ctxmenu")) $("#ctxmenu").hidden = true; });
function trackMenu(e, list, i, extra = [], opt = {}) {
  const t = list[i];
  const al = S.lib.albumByKey.get(t.albumKey);
  contextMenu(e, [
    { icon: "play", label: "Lire", fn: () => playList(list, i, opt) },
    { icon: "playnext", label: "Lire ensuite", fn: () => enqueue([t], true) },
    { icon: "queue", label: "Ajouter à la file d'attente", fn: () => enqueue([t]) },
    { icon: "addlist", label: "Ajouter à une playlist…", fn: () => Pl.addTo([t]) },
    ...extra,
    "-",
    ...(al ? [{ icon: "album", label: "Aller à l'album", fn: () => openAlbum(al.key) }] : []),
    { icon: "external", label: `Afficher dans ${FILEMGR()}`, fn: () => api().Reveal(t.path) },
    "-",
    { icon: "lathe", label: "Envoyer au Convertisseur", fn: () => Grav.addTracks([t]) },
    ...(al && al.tracks.length > 1 ? [{ icon: "lathe", label: "Envoyer l'album au Convertisseur", fn: () => Grav.addTracks(albumTracks(al)) }] : []),
  ]);
}

/* ================================================================ Navigation */
function setView(v) {
  if (v === "playlist" && !Pl.current()) v = "playlists";
  if (v !== "album" && v !== "playlist") S.prevView = v === "now" || v === "settings" || v === "queue" ? S.prevView : v;
  S.view = v;
  $$(".nav[data-view]").forEach((b) => b.classList.toggle("active", b.dataset.view === v || (v === "album" && b.dataset.view === "albums") || (v === "playlist" && b.dataset.view === "playlists")));
  $$(".view").forEach((s) => s.classList.toggle("active", s.id === "view-" + v));
  if (v === "tracks") renderTracks();
  if (v === "queue") renderQueue();
  if (v === "albums") renderAlbums();
  if (v === "playlists") Pl.renderList();
  if (v === "playlist") Pl.renderDetail();
  if (v === "now") resizeViz();
  saveState();
}
$$(".nav[data-view]").forEach((b) => (b.onclick = () => setView(b.dataset.view)));
$("#nav-open").onclick = async () => { const t = await api().OpenFiles(); if (t && t.length) { playList(t, 0); setView("now"); } };
$("#nav-open-folder").onclick = async () => { const t = await api().OpenFolderTracks(); if (t && t.length) { playList(sortNatural(t), 0); setView("now"); } };

/* ================================================================ Fenêtre */
$("#wc-min").onclick = () => rt().WindowMinimise();
$("#wc-max").onclick = () => rt().WindowToggleMaximise();
$("#wc-close").onclick = async () => {
  if (Grav.running() && !(await Grav.confirmQuit())) return;
  saveStateNow(); await api().SaveState(stateObj()); api().Quit();
};
$("#titlebar").addEventListener("dblclick", (e) => { if (!e.target.closest(".tb-controls, .tb-search")) rt().WindowToggleMaximise(); });

/* ================================================================ Bibliothèque */
async function loadLibrary() {
  const d = await api().GetLibrary();
  S.lib.tracks = d.tracks || [];
  S.lib.albums = d.albums || [];
  S.lib.folders = d.folders || [];
  S.lib.byId = new Map(S.lib.tracks.map((t) => [t.id, t]));
  S.lib.albumByKey = new Map(S.lib.albums.map((a) => [a.key, a]));
  // rafraîchit les pistes de la file (durées, résolution…)
  S.queue = S.queue.map((t) => S.lib.byId.get(t.id) || t);
  $("#cnt-albums").textContent = S.lib.albums.length || "";
  $("#cnt-tracks").textContent = S.lib.tracks.length || "";
  $("#scan").hidden = !d.scanning;
  renderFolders();
  if (S.view === "albums") renderAlbums();
  if (S.view === "tracks") renderTracks();
  if (S.view === "album" && S.album) renderAlbum();
  Pl.libraryChanged();
  renderNow(false);
}
const reloadLibrary = debounce(loadLibrary, 500);

function sortNatural(ts) {
  return [...ts].sort((a, b) => (a.albumKey === b.albumKey ? a.disc - b.disc || a.track - b.track || a.path.localeCompare(b.path, "fr", { numeric: true }) : 0));
}
const query = () => norm($("#search").value.trim());
function albumMatches(a, q) { return !q || norm(a.title + " " + a.artist + " " + a.year).includes(q); }
function trackMatches(t, q) { return !q || norm(`${t.title} ${t.artist} ${t.album} ${t.albumArtist} ${t.genre} ${t.year || ""}`).includes(q); }

function renderAlbums() {
  const q = query();
  const sort = $("#album-sort").value;
  let al = S.lib.albums.filter((a) => albumMatches(a, q));
  const by = {
    artist: (a, b) => a.artist.localeCompare(b.artist, "fr") || a.year - b.year,
    title: (a, b) => a.title.localeCompare(b.title, "fr"),
    year: (a, b) => b.year - a.year || a.artist.localeCompare(b.artist, "fr"),
    added: (a, b) => b.added - a.added,
  }[sort];
  al = al.sort(by);
  const c = cur();
  $("#album-grid").innerHTML = al.map((a) => {
    const qf = quality({ lossless: a.lossless, bits: a.bits, rate: a.rate, format: a.format });
    return `<div class="acard${c && c.albumKey === a.key ? " cur" : ""}" data-key="${esc(a.key)}">
      <div class="acover${a.cover ? "" : " none"}">${a.cover ? `<img src="${coverURL(a.cover, 360)}" loading="lazy" alt="" style="width:100%;height:100%;object-fit:cover;display:block">` : ""}
        ${qf.hi ? `<span class="atag" title="Hi-Res Lossless">${GLYPH}</span>` : ""}
        <button class="aplay" title="Lire l'album">${icon("play")}</button></div>
      <h5 title="${esc(a.title)}">${esc(a.title)}</h5><p>${esc(artistLabel(a.artist))}${a.year ? " · " + a.year : ""}</p></div>`;
  }).join("");
  const n = S.lib.albums.length;
  $("#albums-sub").textContent = n ? `${plural(n, "album")} · ${plural(S.lib.tracks.length, "piste")}${q ? ` · ${plural(al.length, "résultat")}` : ""}` : "";
  $("#lib-empty").hidden = n > 0;
  $("#album-grid").hidden = n === 0;
}
$("#album-sort").onchange = renderAlbums;
$("#album-grid").addEventListener("click", (e) => {
  const card = e.target.closest(".acard");
  if (!card) return;
  if (e.target.closest(".aplay")) return playAlbum(card.dataset.key);
  openAlbum(card.dataset.key);
});
$("#album-grid").addEventListener("contextmenu", (e) => {
  const card = e.target.closest(".acard");
  if (!card) return;
  const a = S.lib.albumByKey.get(card.dataset.key);
  const ts = albumTracks(a);
  contextMenu(e, [
    { icon: "play", label: "Lire l'album", fn: () => playAlbum(a.key) },
    { icon: "shuffle", label: "Lire en aléatoire", fn: () => playAlbum(a.key, true) },
    { icon: "playnext", label: "Lire ensuite", fn: () => enqueue(ts, true) },
    { icon: "queue", label: "Ajouter à la file d'attente", fn: () => enqueue(ts) },
    { icon: "addlist", label: "Ajouter à une playlist…", fn: () => Pl.addTo(ts) },
    "-",
    { icon: "external", label: `Afficher dans ${FILEMGR()}`, fn: () => api().Reveal(ts[0].path) },
    "-",
    { icon: "lathe", label: "Envoyer au Convertisseur", fn: () => Grav.addTracks(ts) },
  ]);
});
const albumTracks = (a) => a.tracks.map((id) => S.lib.byId.get(id)).filter(Boolean);
function playAlbum(key, shuffle = false) {
  const a = S.lib.albumByKey.get(key);
  if (!a) return;
  playList(albumTracks(a), shuffle ? Math.floor(Math.random() * a.tracks.length) : 0, { shuffle, source: "album" });
}
function openAlbum(key) { S.album = key; renderAlbum(); setView("album"); $("#view-album .scroll").scrollTop = 0; }

function renderAlbum() {
  const a = S.lib.albumByKey.get(S.album);
  if (!a) return;
  const ts = albumTracks(a);
  const qf = quality({ lossless: a.lossless, bits: a.bits, rate: a.rate, format: a.format });
  $("#album-hero").innerHTML = `
    <div class="acover${a.cover ? "" : " none"}" style="${a.cover ? `background-image:url('${coverURL(a.cover, 600)}')` : ""}"></div>
    <div style="min-width:0">
      <button class="btn btn-sm back" id="al-back"><i data-icon="back"></i>Retour</button>
      <div class="k">Album</div>
      <h2>${esc(a.title)}</h2>
      <div class="ar">${esc(artistLabel(a.artist))}</div>
      <div class="meta">${[a.year || "", plural(ts.length, "piste"), fmtLong(a.dur), a.discs > 1 ? plural(a.discs, "disque") : ""].filter(Boolean).join(" · ")}</div>
      <div class="album-meta${qf.hi ? " hi" : ""}">${qf.label ? `${GLYPH}<b>${qf.label}</b> · ` : ""}${esc(a.format)}${a.bits ? ` · ${a.bits} bits / ${khz(a.rate)} kHz` : ""}</div>
      <div class="row-btns">
        <button class="btn btn-primary" id="al-play"><i data-icon="play"></i>Lire</button>
        <button class="btn" id="al-shuffle"><i data-icon="shuffle"></i>Aléatoire</button>
        <button class="btn" id="al-queue"><i data-icon="queue"></i>Ajouter à la file</button>
        <button class="btn" id="al-pl"><i data-icon="addlist"></i>Playlist</button>
        <button class="btn" id="al-reveal"><i data-icon="external"></i>${FILEMGR_SHORT()}</button>
        <button class="btn" id="al-grav" title="Ajoute l'album à la liste de conversion (rien n'est converti avant votre confirmation)"><i data-icon="lathe"></i>Convertisseur</button>
      </div>
    </div>`;
  hydrate($("#album-hero"));
  $("#al-back").onclick = () => setView(S.prevView || "albums");
  $("#al-play").onclick = () => playAlbum(a.key);
  $("#al-shuffle").onclick = () => playAlbum(a.key, true);
  $("#al-queue").onclick = () => enqueue(ts);
  $("#al-pl").onclick = () => Pl.addTo(ts);
  $("#al-reveal").onclick = () => api().Reveal(ts[0].path);
  $("#al-grav").onclick = () => Grav.addTracks(ts);
  const c = cur();
  let html = "", lastDisc = 0;
  ts.forEach((t, i) => {
    if (a.discs > 1 && t.disc !== lastDisc) { html += `<div class="disc-head">${icon("disc")}Disque ${t.disc}</div>`; lastDisc = t.disc; }
    const qq = quality(t);
    html += `<div class="tr${c && c.id === t.id ? " cur" : ""}" data-i="${i}">
      <span class="n"><span class="num">${t.track || i + 1}</span><span class="pb">${icon("play")}</span></span>
      <div style="min-width:0"><b>${esc(t.title)}</b>${t.artist && t.artist !== a.artist ? `<small>${esc(t.artist)}</small>` : ""}</div>
      <span class="q">${esc(qq.short)}</span><span class="d">${fmtTime(t.dur)}</span></div>`;
  });
  const box = $("#album-tracks");
  box.innerHTML = html;
  box.onclick = (e) => { const r = e.target.closest(".tr"); if (r && e.target.closest(".n")) playList(ts, +r.dataset.i, { source: "album" }); };
  box.ondblclick = (e) => { const r = e.target.closest(".tr"); if (r) playList(ts, +r.dataset.i, { source: "album" }); };
  box.oncontextmenu = (e) => { const r = e.target.closest(".tr"); if (r) trackMenu(e, ts, +r.dataset.i); };
}

/* ----- Pistes : liste virtualisée */
const ROW = 42;
function sortTracks(list) {
  const { key, asc } = S.trackSort;
  const k = {
    title: (t) => norm(t.title), artist: (t) => norm(t.artist || t.albumArtist), album: (t) => norm(t.album),
    dur: (t) => t.dur, quality: (t) => (t.lossless ? 1e6 : 0) + (t.bits || 0) * 1e3 + (t.rate || 0) / 1000 + (t.kbps || 0) / 1e4, track: (t) => t.track,
  }[key];
  const dir = asc ? 1 : -1;
  return [...list].sort((a, b) => {
    const x = k(a), y = k(b);
    if (x < y) return -dir;
    if (x > y) return dir;
    return a.albumKey.localeCompare(b.albumKey) || a.disc - b.disc || a.track - b.track;
  });
}
function renderTracks() {
  const q = query();
  let list = S.lib.tracks.filter((t) => trackMatches(t, q));
  if (S.trackSort.key !== "artist" || !S.trackSort.asc) list = sortTracks(list);
  S.trackList = list;
  const dur = list.reduce((s, t) => s + t.dur, 0);
  $("#tracks-sub").textContent = `${plural(list.length, "piste")} · ${fmtLong(dur)}${q ? " · recherche : « " + $("#search").value.trim() + " »" : ""}`;
  $$("#thead span").forEach((s) => { s.classList.toggle("sorted", s.dataset.sort === S.trackSort.key && !(s.dataset.sort === "artist" && S.trackSort.asc && false)); s.classList.toggle("asc", S.trackSort.asc); });
  $("#tspacer").style.height = list.length * ROW + "px";
  $("#tbody").scrollTop = Math.min($("#tbody").scrollTop, list.length * ROW);
  drawRows(true);
}
let drawn = { a: -1, b: -1 };
function drawRows(force) {
  const body = $("#tbody"), list = S.trackList;
  const a = Math.max(0, Math.floor(body.scrollTop / ROW) - 8);
  const b = Math.min(list.length, Math.ceil((body.scrollTop + body.clientHeight) / ROW) + 8);
  if (!force && a === drawn.a && b === drawn.b) return;
  drawn = { a, b };
  const c = cur();
  let html = "";
  for (let i = a; i < b; i++) {
    const t = list[i], qq = quality(t);
    html += `<div class="trow${c && c.id === t.id ? " cur" : ""}${S.selTrack === t.id ? " sel" : ""}" data-i="${i}" style="top:${i * ROW}px">
      <span class="n">${t.track || ""}</span>
      <span class="t"><span class="mth" style="${t.cover ? `background-image:url('${coverURL(t.cover, 64)}')` : ""}"></span><span>${esc(t.title)}</span></span>
      <span class="c">${esc(t.artist || t.albumArtist)}</span><span class="c">${esc(t.album)}</span>
      <span class="q${qq.hi ? " hi" : ""}">${esc(qq.short)}</span><span class="c r">${fmtTime(t.dur)}</span></div>`;
  }
  $("#tspacer").innerHTML = html;
}
$("#tbody").addEventListener("scroll", () => drawRows(false));
$("#tbody").addEventListener("dblclick", (e) => { const r = e.target.closest(".trow"); if (r) playList(S.trackList, +r.dataset.i); });
$("#tbody").addEventListener("click", (e) => {
  const r = e.target.closest(".trow");
  if (!r) return;
  S.selTrack = S.trackList[+r.dataset.i].id;
  $$("#tspacer .trow").forEach((x) => x.classList.toggle("sel", x === r));
});
$("#tbody").addEventListener("contextmenu", (e) => { const r = e.target.closest(".trow"); if (r) trackMenu(e, S.trackList, +r.dataset.i); });
$$("#thead span").forEach((s) => (s.onclick = () => {
  const k = s.dataset.sort;
  S.trackSort = S.trackSort.key === k ? { key: k, asc: !S.trackSort.asc } : { key: k, asc: k !== "quality" && k !== "dur" };
  renderTracks();
}));
$("#btn-play-all").onclick = () => S.trackList.length && playList(S.trackList, 0);
$("#btn-shuffle-all").onclick = () => S.trackList.length && playList(S.trackList, Math.floor(Math.random() * S.trackList.length), { shuffle: true });

$("#search").addEventListener("input", debounce(() => {
  if (query() && !["albums", "tracks", "playlists"].includes(S.view)) setView("tracks");
  if (S.view === "albums") renderAlbums(); else if (S.view === "tracks") renderTracks(); else if (S.view === "playlists") Pl.renderList();
}, 150));

/* ================================================================ File d'attente */
function shuffled(n, first) {
  const a = [...Array(n).keys()].filter((i) => i !== first);
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return first >= 0 ? [first, ...a] : a;
}
function playList(list, start = 0, opt = {}) {
  if (!list.length) return;
  S.queue = [...list];
  S.source = opt.source || "";
  S.plMix = opt.source === "playlist" ? opt.mix || null : null; // transitions réglées dans la playlist
  S.plId = opt.source === "playlist" ? opt.plId || "" : "";
  if (opt.shuffle !== undefined) S.shuffle = opt.shuffle;
  S.order = S.shuffle ? shuffled(list.length, start) : [...list.keys()];
  S.pos = S.shuffle ? 0 : start;
  P.load(cur(), true, opt.at || 0);
  afterQueueChange();
}
function enqueue(tracks, next = false) {
  if (!tracks.length) return;
  const base = S.queue.length;
  S.queue.push(...tracks);
  const idx = tracks.map((_, i) => base + i);
  if (S.pos < 0) { S.order = idx; S.pos = 0; P.load(cur(), true, 0); }
  else if (next) S.order.splice(S.pos + 1, 0, ...idx);
  else S.order.push(...idx);
  afterQueueChange();
  P.preloadNext();
  toast(next ? `${plural(tracks.length, "piste")} jouée${tracks.length > 1 ? "s" : ""} ensuite` : `${plural(tracks.length, "piste ajoutée", "pistes ajoutées")} à la file`);
}
function afterQueueChange() {
  $("#cnt-queue").textContent = Math.max(0, S.order.length - S.pos - 1) || "";
  Mix.onQueue();
  renderUpNext();
  if (S.view === "queue") renderQueue();
  saveState();
}
function nextPos(manual) {
  if (!S.order.length) return -1;
  if (S.pos + 1 < S.order.length) return S.pos + 1;
  if (S.repeat === "all" || (manual && S.repeat !== "off")) return 0;
  return -1;
}
function next(manual = true) {
  const n = nextPos(manual);
  if (n < 0) { P.stopAtEnd(); return; }
  if (n === 0 && S.shuffle) { const c = S.order[S.pos]; S.order = shuffled(S.queue.length, -1); if (S.order[0] === c && S.order.length > 1) S.order.push(S.order.shift()); }
  S.pos = n;
  P.load(cur(), true, 0);
  afterQueueChange();
}
function prev() {
  if (P.el().currentTime > 3 || S.pos <= 0) { P.seek(0); return; }
  S.pos--;
  P.load(cur(), true, 0);
  afterQueueChange();
}
function setShuffle(on) {
  const c = S.order[S.pos];
  S.shuffle = on;
  if (S.pos >= 0) {
    S.order = on ? shuffled(S.queue.length, c) : [...S.queue.keys()];
    S.pos = on ? 0 : c;
  }
  renderBarButtons();
  afterQueueChange();
  P.preloadNext();
}
function renderUpNext() {
  const box = $("#upnext");
  const items = S.order.slice(S.pos + 1, S.pos + 41).map((qi, k) => ({ t: S.queue[qi], p: S.pos + 1 + k }));
  if (!items.length) { box.innerHTML = `<div class="empty-note">${cur() ? "C'est la dernière piste de la file." : "La file d'attente est vide."}</div>`; return; }
  box.innerHTML = items.map(({ t, p }) => `<div class="qi" data-p="${p}"><span class="th${t.cover ? "" : " none"}" style="${t.cover ? `background-image:url('${coverURL(t.cover, 96)}')` : ""}"></span>
    <div style="min-width:0"><b>${esc(t.title)}</b><small>${esc(t.artist || t.albumArtist)} — ${esc(t.album)}</small></div><span class="d">${fmtTime(t.dur)}</span></div>`).join("");
}
$("#upnext").addEventListener("dblclick", (e) => { const r = e.target.closest(".qi"); if (r) { S.pos = +r.dataset.p; P.load(cur(), true, 0); afterQueueChange(); } });
function renderQueue() {
  const box = $("#qlist");
  if (!S.order.length) { box.innerHTML = `<div class="empty-note">La file d'attente est vide. Lancez un album ou glissez des fichiers dans la fenêtre.</div>`; $("#queue-sub").textContent = ""; return; }
  const row = (qi, p) => {
    const t = S.queue[qi];
    return `<div class="qi${p === S.pos ? " cur" : ""}" data-p="${p}" draggable="${p > S.pos}">
      <span class="pos">${p === S.pos ? icon("play") : p - S.pos}</span>
      <span class="th${t.cover ? "" : " none"}" style="${t.cover ? `background-image:url('${coverURL(t.cover, 96)}')` : ""}"></span>
      <div style="min-width:0"><b>${esc(t.title)}</b><small>${esc(t.artist || t.albumArtist)} — ${esc(t.album)}</small></div>
      <span class="d">${fmtTime(t.dur)}</span>
      ${p === S.pos ? "<span></span>" : `<button class="ib x" title="Retirer">${icon("x")}</button>`}</div>`;
  };
  let html = `<div class="sect">En cours</div>` + row(S.order[S.pos], S.pos);
  const rest = S.order.slice(S.pos + 1);
  html += `<div class="sect">À suivre · ${plural(rest.length, "piste")}</div>` + rest.map((qi, k) => row(qi, S.pos + 1 + k)).join("");
  box.innerHTML = html;
  const left = rest.reduce((s, qi) => s + (S.queue[qi].dur || 0), 0);
  $("#queue-sub").textContent = `${plural(rest.length, "piste")} à suivre · ${fmtLong(left)}${S.shuffle ? " · aléatoire" : ""}`;
}
$("#qlist").addEventListener("click", (e) => {
  const r = e.target.closest(".qi");
  if (!r) return;
  const p = +r.dataset.p;
  if (e.target.closest(".x")) { S.order.splice(p, 1); afterQueueChange(); P.preloadNext(); }
});
$("#qlist").addEventListener("dblclick", (e) => { const r = e.target.closest(".qi"); if (r && !e.target.closest(".x")) { S.pos = +r.dataset.p; P.load(cur(), true, 0); afterQueueChange(); } });
let dragP = -1;
$("#qlist").addEventListener("dragstart", (e) => { const r = e.target.closest(".qi"); if (r) { dragP = +r.dataset.p; r.classList.add("dragging"); e.dataTransfer.effectAllowed = "move"; } });
$("#qlist").addEventListener("dragover", (e) => { if (dragP < 0) return; e.preventDefault(); $$(".qi.over").forEach((x) => x.classList.remove("over")); const r = e.target.closest(".qi"); if (r && +r.dataset.p > S.pos) r.classList.add("over"); });
$("#qlist").addEventListener("drop", (e) => {
  const r = e.target.closest(".qi");
  if (dragP < 0 || !r) return;
  e.preventDefault(); e.stopPropagation();
  let to = +r.dataset.p;
  if (to <= S.pos) to = S.pos + 1;
  const [x] = S.order.splice(dragP, 1);
  S.order.splice(to > dragP ? to - 1 : to, 0, x);
  dragP = -1;
  afterQueueChange(); P.preloadNext();
});
$("#qlist").addEventListener("dragend", () => { dragP = -1; renderQueue(); });
$("#btn-q-save").onclick = () => { if (S.order.length) Pl.create(S.order.map((qi) => S.queue[qi])); };
$("#btn-q-clear").onclick = () => { if (S.pos < 0) return; S.queue = [cur()]; S.order = [0]; S.pos = 0; afterQueueChange(); P.preloadNext(); };

/* ================================================================ Moteur audio */
const P = {
  els: [new Audio(), new Audio()], i: 0, ctx: null, gains: [], analyser: null, tried: new Set(),
  playing: false, wantPlay: false,
  el() { return this.els[this.i]; },
  other() { return this.els[1 - this.i]; },
  init() {
    this.els.forEach((el, k) => {
      el.crossOrigin = "anonymous";
      el.preload = "auto";
      el.addEventListener("play", () => { if (el === this.el()) this.setPlaying(true); });
      el.addEventListener("pause", () => { if (el === this.el()) this.setPlaying(false); });
      el.addEventListener("ended", () => { if (el === this.el()) this.onEnded(); });
      el.addEventListener("error", () => { if (el === this.el()) this.onError(); });
      el.addEventListener("loadedmetadata", () => { if (el === this.el()) updateDur(); });
    });
    this.applyVolume();
  },
  ensureCtx() {
    if (!this.ctx) {
      try {
        this.ctx = new (window.AudioContext || window.webkitAudioContext)({ latencyHint: "playback" });
        this.analyser = this.ctx.createAnalyser();
        this.analyser.fftSize = 4096;
        this.analyser.smoothingTimeConstant = 0.8;
        this.analyser.connect(this.ctx.destination);
        this.pre = this.ctx.createGain();
        this.bands = EQ_FREQS.map((f, i) => {
          const b = this.ctx.createBiquadFilter();
          b.type = eqType(i); b.frequency.value = f; b.Q.value = EQ_Q; b.gain.value = 0;
          return b;
        });
        [this.pre, ...this.bands].reduce((a, b) => (a.connect(b), b)).connect(this.analyser);
        // par lecteur : ReplayGain / volume égal → fondu enchaîné → graves (mix) → égaliseur
        this.fades = []; this.lows = [];
        this.els.forEach((el, k) => {
          const src = this.ctx.createMediaElementSource(el);
          const g = this.ctx.createGain();
          const f = this.ctx.createGain();
          const lo = this.ctx.createBiquadFilter();
          lo.type = "lowshelf"; lo.frequency.value = 180; lo.gain.value = 0;
          src.connect(g).connect(f).connect(lo).connect(this.pre);
          this.gains[k] = g; this.fades[k] = f; this.lows[k] = lo;
        });
        applyEQ(true);
        this.freq = new Uint8Array(this.analyser.frequencyBinCount);
      } catch (e) { this.ctx = null; }
    }
    if (this.ctx && this.ctx.state === "suspended") this.ctx.resume();
    this.applyRG();
  },
  load(t, autoplay, at) {
    if (!t) return;
    Mix.abort();
    const o = this.other();
    if (o.dataset.id === t.id && o.readyState >= 2) {
      this.els[this.i].pause();
      this.i = 1 - this.i; // la piste suivante était déjà préchargée
      if (at > 0) this.el().currentTime = at;
    } else {
      const el = this.el();
      el.dataset.id = t.id;
      this.tried.delete(t.id);
      el.src = mediaURL(t);
      if (at > 0) el.addEventListener("loadedmetadata", () => { el.currentTime = at; }, { once: true });
    }
    this.other().pause();
    const el = this.el();
    if (at === 0 && el.currentTime > 0.5 && el.dataset.id === t.id) el.currentTime = 0;
    this.applyVolume();
    onTrackChange(t);
    if (autoplay) this.play(); else this.setPlaying(false);
    setTimeout(() => this.preloadNext(), 400);
  },
  preloadNext(force) {
    const n = nextPos(false);
    if (n >= 0) { const nt = S.queue[S.order[n]]; nt && warmCover(nt.cover); }
    if (!S.cfg.gapless && !force && !Mix.wantsPreload()) return;
    const o = this.other();
    if (Mix.busy(o)) return; // ce lecteur finit encore son fondu
    if (n < 0) { o.removeAttribute("src"); delete o.dataset.id; return; }
    const t = S.queue[S.order[n]];
    if (t) warmCover(t.cover);
    if (!t || o.dataset.id === t.id || t.id === this.el().dataset.id) return;
    o.dataset.id = t.id;
    o.src = mediaURL(t);
    o.load();
  },
  play() {
    this.ensureCtx();
    const el = this.el();
    if (!el.src) { if (cur()) this.load(cur(), true, 0); return; }
    el.play().catch((e) => { if (e && e.name !== "AbortError") this.setPlaying(false); });
  },
  pause() { Mix.abort(); this.el().pause(); },
  toggle() { if (!cur()) { if (S.lib.albums.length) playAlbum(S.lib.albums[0].key); return; } this.el().paused ? this.play() : this.pause(); },
  seek(s) { Mix.abort(); const el = this.el(); if (isFinite(el.duration)) el.currentTime = Math.max(0, Math.min(el.duration - 0.05, s)); else el.currentTime = Math.max(0, s); },
  stopAtEnd() { this.pause(); this.seek(0); },
  onEnded() {
    if (S.repeat === "one") { this.seek(0); this.play(); return; }
    const n = nextPos(false);
    if (n < 0) { this.setPlaying(false); this.seek(0); return; }
    next(false);
  },
  onError() {
    const t = cur();
    if (!t) return;
    const el = this.el();
    if (!this.tried.has(t.id)) { // format non lu nativement : on demande la version décodée
      this.tried.add(t.id);
      el.src = mediaURL(t, true);
      if (this.wantPlay) this.play();
      return;
    }
    toast(`Lecture impossible : ${esc(t.title)}`, "err");
    if (nextPos(false) >= 0) setTimeout(() => next(false), 900); else this.setPlaying(false);
  },
  setPlaying(on) {
    this.playing = on;
    this.wantPlay = on;
    document.body.classList.toggle("playing", on);
    setIcon($("#play-ic"), on ? "pause" : "play");
    $("#btn-play").title = on ? "Pause (Espace)" : "Lecture (Espace)";
    renderBadges();
    if ("mediaSession" in navigator) navigator.mediaSession.playbackState = on ? "playing" : "paused";
    saveState();
  },
  applyVolume() {
    const v = S.muted ? 0 : Math.pow(S.volume, 1.8);
    this.els.forEach((el) => (el.volume = v));
    $("#vb-fill").style.width = S.volume * 100 + "%";
    $("#vb-knob").style.left = S.volume * 100 + "%";
    setIcon($("#vol-ic"), S.muted || S.volume === 0 ? "mute" : S.volume < 0.5 ? "vollow" : "vol");
  },
  applyRG() {
    if (!this.ctx) return;
    this.els.forEach((el, k) => {
      const t = S.lib.byId.get(el.dataset.id) || S.queue.find((x) => x.id === el.dataset.id);
      const g = this.gains[k].gain, v = rgGain(t);
      if (Math.abs(g.value - v) < 1e-4) return;
      // en douceur si ce lecteur joue (l'analyse peut arriver pendant la lecture)
      if (!el.paused) { g.cancelScheduledValues(this.ctx.currentTime); g.setTargetAtTime(v, this.ctx.currentTime, 0.12); }
      else { g.cancelScheduledValues(this.ctx.currentTime); g.value = v; }
    });
  },
};
function rgGain(t) {
  const lv = Mix.levelGain(t); // volume égal (analyse de Platine) : l'emporte sur ReplayGain
  if (lv != null) return lv;
  const mode = S.cfg.replayGain;
  if (!t || mode === "off" || !t.hasRG) return 1;
  const album = mode === "album" || (mode === "auto" && S.source === "album" && !S.shuffle);
  const db = album ? (t.rgAlbum || t.rgTrack) : (t.rgTrack || t.rgAlbum);
  const peak = album ? (t.rgAlbumPeak || t.rgTrackPeak) : (t.rgTrackPeak || t.rgAlbumPeak);
  let g = Math.pow(10, db / 20);
  if (peak > 0) g = Math.min(g, 1 / peak);
  return Math.min(g, 4);
}
P.init();

/* ================================================================ Affichage « En lecture » */
let lastCover = null;
async function loadDiscArt(t) {
  let key = "";
  try { key = (await api().GetDiscArt(t.id)) || ""; } catch (e) {}
  if (cur() !== t) return;
  if (key) await new Promise((ok) => { const im = new Image(); im.onload = im.onerror = ok; im.src = coverURL(key, 900); });
  if (cur() !== t) return;
  S.disc = { id: t.id, key };
  renderNow(true);
}
async function onTrackChange(t) {
  if (!S.disc || S.disc.id !== t.id) S.disc = null;
  renderNow(true);
  loadDiscArt(t);
  Mix.onTrack(t);
  P.applyRG();
  // pochette → couleur d'accent et ambiance
  if (t.cover !== lastCover) {
    lastCover = t.cover;
    const ex = await extractAccent(coverURL(t.cover, 64));
    S.coverAccent = ex ? ex.accent : null;
    S.palette = ex ? ex.palette : null;
    applyAccent();
    applyMesh();
  }
  // détails, paroles
  S.detail = null; S.lrc = null; S.lrcIdx = -1; S.online = null;
  renderLyrics(); renderDetails();
  try {
    const d = await api().GetTrackDetail(t.id);
    if (cur() && cur().id === t.id) { S.detail = d; S.lrc = d.lrc ? parseLRC(d.lrc) : null; renderLyrics(); renderDetails(); }
  } catch (e) {}
  // pas de paroles dans le fichier ni de .lrc : on cherche en ligne (si l'option est active)
  if (cur() === t && !(S.lrc && S.lrc.length) && !(S.detail && S.detail.lyrics) && S.cfg.lyricsOnline && (S.cfg.lyricsSources || []).length) loadOnlineLyrics(t);
  mediaSession(t);
  if (S.view === "album") renderAlbum();
  if (S.view === "albums") $$(".acard").forEach((c) => c.classList.toggle("cur", c.dataset.key === t.albumKey));
  if (S.view === "tracks") drawRows(true);
}
function renderNow(full) {
  const t = cur();
  const art = t && t.cover ? coverURL(t.cover, 900) : "";
  if (full !== false || true) {
    const sa = $("#sleeve-art"), da = $("#disc-art"), ma = $("#mini-art");
    sa.classList.toggle("none", !art);
    // la petite version (déjà en cache ou très rapide) s'affiche tout de suite, la grande se superpose dès qu'elle arrive
    sa.style.backgroundImage = art ? coverLayers(t.cover, 900) : "";
    const dk = t && S.disc && S.disc.id === t.id ? S.disc.key : ""; // image du disque (CD art)
    $("#disc").classList.toggle("cdart", !!dk);
    $("#mini-disc").classList.toggle("cdart", !!dk);
    da.classList.toggle("has", !!(art || dk));
    da.style.backgroundImage = dk ? `url('${coverURL(dk, 900)}')` : art ? coverLayers(t.cover, 900) : "";
    ma.style.backgroundImage = dk ? `url('${coverURL(dk, 160)}')` : art ? `url('${coverURL(t.cover, 160)}')` : "";
    if (!art) { S.palette = null; applyMesh(); }
  }
  $("#now-title").textContent = t ? t.title : I18N.t("Rien en lecture");
  $("#now-artist").textContent = t ? artistLabel(t.artist || t.albumArtist) : I18N.t("Ouvrez un fichier ou choisissez un album");
  $("#now-album").textContent = t ? [t.album, t.year || ""].filter(Boolean).join(" · ") : "";
  $("#bar-title").textContent = t ? t.title : "—";
  $("#bar-artist").textContent = t ? [t.artist || t.albumArtist, t.album].filter(Boolean).join(" — ") : "";
  const q = quality(t);
  const ql = $("#qline");
  ql.classList.toggle("hi", q.hi);
  if (t) {
    const parts = [];
    if (q.res) parts.push(q.res);
    parts.push(t.codec === "alac" ? "ALAC" : t.format);
    if (t.channels && t.channels !== 2) parts.push(chName(t.channels));
    const lvl = Mix.levelLabel(t);
    if (lvl) parts.push(lvl);
    else if (t.hasRG && S.cfg.replayGain !== "off") parts.push(`ReplayGain ${nf(20 * Math.log10(rgGain(t)), 1).replace("-", "−")} dB`);
    ql.innerHTML = (q.label ? `${GLYPH}<b>${q.label}</b>` : "") + parts.map((p, i) => (i === 0 && !q.label ? `<b>${esc(p)}</b>` : `<span>${esc(p)}</span>`)).join("");
  } else ql.innerHTML = "";
  const qp = $("#qpill");
  qp.hidden = !t;
  qp.innerHTML = t ? (q.label ? GLYPH : "") + `<span>${esc(q.short)}</span>` : "";
  qp.title = t ? [q.label, q.res, t.format].filter(Boolean).join(" · ") : "";
  qp.classList.toggle("hi", q.hi);
  renderBadges();
  renderUpNext();
  updateDur();
  document.title = t ? `${t.title} — ${t.artist || t.albumArtist} · Platine` : "Platine";
}
function renderBadges() {}
$("#now-artist").onclick = () => { const t = cur(); if (t) { $("#search").value = t.artist || t.albumArtist; setView("albums"); renderAlbums(); } };
$("#now-album").onclick = () => { const t = cur(); if (t && S.lib.albumByKey.get(t.albumKey)) openAlbum(t.albumKey); };
$("#mini").onclick = () => setView("now");
$$("#now-tabs button").forEach((b) => (b.onclick = () => showTab(b.dataset.tab)));
function showTab(tab) {
  $$("#now-tabs button").forEach((x) => x.classList.toggle("on", x.dataset.tab === tab));
  $$(".info .tab").forEach((p) => p.classList.toggle("on", p.id === "tab-" + tab));
  S.lrcIdx = -1;
}

/* Paroles */
function parseLRC(s) {
  const out = [];
  let offset = 0;
  const om = /\[offset:\s*([+-]?\d+)\]/i.exec(s);
  if (om) offset = +om[1] / 1000;
  for (const line of s.split(/\r?\n/)) {
    const tags = [...line.matchAll(/\[(\d{1,2}):(\d{2})(?:[.:](\d{1,3}))?\]/g)];
    if (!tags.length) continue;
    const text = line.replace(/\[[^\]]*\]/g, "").trim();
    for (const m of tags) out.push({ t: +m[1] * 60 + +m[2] + (m[3] ? +("0." + m[3]) : 0) - offset, text });
  }
  return out.sort((a, b) => a.t - b.t);
}
async function loadOnlineLyrics(t, force) {
  S.online = { id: t.id, state: "loading" };
  renderLyrics();
  try {
    const r = await api().FetchLyrics(t.id, !!force);
    if (cur() !== t) return;
    S.online = Object.assign({ id: t.id, state: r && r.found ? "found" : "none" }, r || {});
    if (r && r.found && r.synced) S.lrc = parseLRC(r.text);
  } catch (e) {
    if (cur() !== t) return;
    S.online = { id: t.id, state: "error", msg: String(e) };
  }
  renderLyrics();
}
function renderLyrics() {
  const box = $("#lyrics");
  const t = cur();
  const on = S.online && t && S.online.id === t.id ? S.online : null;
  const credit = on && on.state === "found" ? `<div class="lyr-src">Paroles : ${esc(on.source)}</div>` : "";
  const srcNames = (S.cfg.lyricsSources || []).map(lyricSourceName).join(" et ");
  if (S.lrc && S.lrc.length) {
    box.className = "lyrics synced";
    box.innerHTML = credit + S.lrc.map((l, i) => `<p data-i="${i}">${esc(l.text) || "♪"}</p>`).join("");
  } else if (S.detail && S.detail.lyrics) {
    box.className = "lyrics plain";
    box.innerHTML = `<p>${esc(S.detail.lyrics)}</p>`;
  } else if (on && on.state === "found" && on.text) {
    box.className = "lyrics plain";
    box.innerHTML = credit + `<p>${esc(on.text)}</p>`;
  } else if (on && on.state === "found" && on.instrumental) {
    box.className = "lyrics";
    box.innerHTML = credit + `<div class="empty-note">♪ Pièce instrumentale, pas de paroles.</div>`;
  } else if (on && on.state === "loading") {
    box.className = "lyrics";
    box.innerHTML = `<div class="empty-note lyr-wait"><span class="spin"></span>Recherche des paroles en ligne…</div>`;
  } else if (on && on.state === "none") {
    box.className = "lyrics";
    box.innerHTML = `<div class="empty-note">Paroles introuvables dans ${esc((on.tried || []).join(" et ") || srcNames)}.<br>Vous pouvez aussi placer un fichier <code>.lrc</code> du même nom à côté de la piste.<br><button class="btn btn-sm" data-lyr="retry">Chercher de nouveau</button></div>`;
  } else if (on && on.state === "error") {
    box.className = "lyrics";
    box.innerHTML = `<div class="empty-note">Impossible de joindre les sources de paroles (pas de connexion ?).<br><button class="btn btn-sm" data-lyr="retry">Réessayer</button></div>`;
  } else {
    box.className = "lyrics";
    box.innerHTML = t ? `<div class="empty-note">Pas de paroles pour cette piste.<br>Placez un fichier <code>.lrc</code> du même nom à côté de la piste pour des paroles synchronisées.${(S.cfg.lyricsSources || []).length ? `<br><button class="btn btn-sm" data-lyr="fetch">Chercher en ligne</button>` : ""}</div>` : "";
  }
  S.lrcIdx = -1;
}
const LYR_NAMES = { lrclib: "LRCLIB", lyricsovh: "Lyrics.ovh" };
const lyricSourceName = (id) => LYR_NAMES[id] || id;
$("#lyrics").addEventListener("click", (e) => {
  const b = e.target.closest("[data-lyr]");
  if (b && cur()) return loadOnlineLyrics(cur(), b.dataset.lyr === "retry");
  const p = e.target.closest("p[data-i]");
  if (p && S.lrc) { P.seek(S.lrc[+p.dataset.i].t); P.play(); }
});
function syncLyrics(time) {
  if (!S.lrc || !$("#tab-lyrics").classList.contains("on")) return;
  let i = -1;
  for (let k = 0; k < S.lrc.length; k++) { if (S.lrc[k].t <= time + 0.15) i = k; else break; }
  if (i === S.lrcIdx) return;
  S.lrcIdx = i;
  $$("#lyrics p").forEach((p, k) => { p.classList.toggle("on", k === i); p.classList.toggle("past", k < i); });
  const p = $(`#lyrics p[data-i="${i}"]`);
  if (p) {
    const box = $("#tab-lyrics");
    const y = p.getBoundingClientRect().top - box.getBoundingClientRect().top + box.scrollTop; // position dans la zone des paroles
    box.scrollTo({ top: Math.max(0, y - box.clientHeight * 0.35), behavior: "smooth" });
  }
}

const TAGNAMES = {
  tit2: "Titre", title: "Titre", "©nam": "Titre", tpe1: "Artiste", artist: "Artiste", "©art": "Artiste",
  talb: "Album", album: "Album", "©alb": "Album", tpe2: "Artiste de l'album", albumartist: "Artiste de l'album", album_artist: "Artiste de l'album", aart: "Artiste de l'album",
  tdrc: "Année", tyer: "Année", date: "Année", year: "Année", "©day": "Année", tcon: "Genre", genre: "Genre", "©gen": "Genre",
  trck: "Piste", tracknumber: "Piste", trkn: "Piste", tracktotal: "Nombre de pistes", totaltracks: "Nombre de pistes",
  tpos: "Disque", discnumber: "Disque", disk: "Disque", disctotal: "Nombre de disques", totaldiscs: "Nombre de disques",
  tcom: "Compositeur", composer: "Compositeur", "©wrt": "Compositeur", tpub: "Éditeur", publisher: "Éditeur", label: "Éditeur", organization: "Éditeur",
  tcop: "Copyright", copyright: "Copyright", cprt: "Copyright", tenc: "Encodé par", encodedby: "Encodé par", encoded_by: "Encodé par",
  tsse: "Logiciel d'encodage", encoder: "Logiciel d'encodage", "©too": "Logiciel d'encodage", vendor: "Bibliothèque d'encodage",
  tbpm: "BPM", bpm: "BPM", tmpo: "BPM", tsrc: "ISRC", isrc: "ISRC", tlan: "Langue", language: "Langue",
  comm: "Commentaire", comment: "Commentaire", description: "Commentaire", "©cmt": "Commentaire", tit1: "Regroupement", grouping: "Regroupement",
  tpe3: "Chef d'orchestre", conductor: "Chef d'orchestre", performer: "Interprète", barcode: "Code-barres", catalognumber: "Numéro de catalogue",
  replaygain_track_gain: "ReplayGain piste", replaygain_track_peak: "Crête piste", replaygain_album_gain: "ReplayGain album", replaygain_album_peak: "Crête album",
  musicbrainz_albumid: "MusicBrainz (album)", musicbrainz_trackid: "MusicBrainz (piste)", musicbrainz_artistid: "MusicBrainz (artiste)",
  media: "Support", source: "Source", ripper: "Logiciel de rip", rippingtool: "Logiciel de rip", accurateripresult: "AccurateRip",
};
function renderDetails() {
  const t = cur(), box = $("#details");
  if (!t) { box.innerHTML = ""; return; }
  const row = (k, v, cls = "", user = false) => (v ? `<dt>${k}</dt><dd class="${cls}"${user ? " data-notr" : ""}>${esc(v)}</dd>` : "");
  const q = quality(t);
  let html = `<div class="sect">Fichier</div>` +
    row("Format", (t.codec === "alac" ? "ALAC" : t.format) + (t.codec ? ` (${t.codec})` : "")) +
    row("Résolution", t.lossless && t.bits ? `${t.bits} bits / ${khz(t.rate)} kHz` : t.rate ? `${khz(t.rate)} kHz` : "") +
    row("Débit", t.kbps ? `${t.kbps.toLocaleString(I18N.locale())} kb/s` : "") + row("Canaux", chName(t.channels)) +
    row("Qualité", q.label || (t.lossless ? "Sans perte" : "Avec perte")) + row("Durée", fmtTime(t.dur)) +
    row("Taille", t.size ? nf(t.size / 1048576, 1) + " Mo" : "") +
    row("ReplayGain", t.hasRG ? `piste ${nf(t.rgTrack, 2)} dB${t.rgAlbum ? ` · album ${nf(t.rgAlbum, 2)} dB` : ""}` : "") +
    row("Emplacement", t.path, "mono");
  if (S.detail && S.detail.tags) {
    const skip = new Set(["lyrics", "unsyncedlyrics", "uslt", "apic", "metadata_block_picture", "covr", "pic"]);
    const seen = new Set();
    const entries = Object.entries(S.detail.tags)
      .filter(([k, v]) => v && !skip.has(k.toLowerCase()) && String(v).length < 400)
      .map(([k, v]) => [TAGNAMES[k.toLowerCase()] || k, v])
      .filter(([k, v]) => { const id = k + "\u0000" + v; if (seen.has(id)) return false; seen.add(id); return true; })
      .sort((a, b) => a[0].localeCompare(b[0], "fr"));
    if (entries.length) html += `<div class="sect">Tous les tags</div>` + entries.map(([k, v]) => row(k, v, "", true)).join("");
  }
  box.innerHTML = html;
  box.insertAdjacentHTML("beforeend", `<dt></dt><dd><button class="btn btn-sm" id="det-reveal"><i data-icon="external"></i>Afficher dans ${FILEMGR()}</button></dd>`);
  hydrate(box);
  $("#det-reveal").onclick = () => api().Reveal(t.path);
}

function mediaSession(t) {
  if (!("mediaSession" in navigator) || !window.MediaMetadata) return;
  try {
    navigator.mediaSession.metadata = new MediaMetadata({ title: t.title, artist: t.artist || t.albumArtist, album: t.album,
      artwork: t.cover ? [{ src: coverURL(t.cover, 512), sizes: "512x512", type: "image/jpeg" }] : [] });
    const ms = navigator.mediaSession;
    ms.setActionHandler("play", () => P.play());
    ms.setActionHandler("pause", () => P.pause());
    ms.setActionHandler("previoustrack", prev);
    ms.setActionHandler("nexttrack", () => next(true));
    ms.setActionHandler("seekto", (d) => P.seek(d.seekTime));
  } catch (e) {}
}

/* ================================================================ Barre de lecture */
$("#btn-play").onclick = () => P.toggle();
$("#btn-next").onclick = () => next(true);
$("#btn-prev").onclick = prev;
$("#btn-shuffle").onclick = () => setShuffle(!S.shuffle);
$("#btn-repeat").onclick = () => { S.repeat = { off: "all", all: "one", one: "off" }[S.repeat]; renderBarButtons(); P.preloadNext(); Mix.onQueue(); saveState(); };
$("#btn-queue").onclick = () => setView(S.view === "queue" ? "now" : "queue");
$("#btn-lyrics").onclick = () => { setView("now"); showTab("lyrics"); };
$("#btn-mute").onclick = () => { S.muted = !S.muted; P.applyVolume(); saveState(); };
function renderBarButtons() {
  $("#btn-shuffle").classList.toggle("on", S.shuffle);
  const r = $("#btn-repeat");
  r.classList.toggle("on", S.repeat !== "off");
  r.classList.toggle("rep-one", S.repeat === "one");
  r.title = { off: "Répéter : désactivé", all: "Répéter : toute la file", one: "Répéter : cette piste" }[S.repeat];
}
function updateDur() {
  const el = P.el(), t = cur();
  const d = isFinite(el.duration) && el.duration > 0 ? el.duration : t ? t.dur : 0;
  $("#t-dur").textContent = fmtTime(d);
}
function dragBar(bar, onMove, onEnd) {
  bar.addEventListener("pointerdown", (e) => {
    bar.setPointerCapture(e.pointerId);
    bar.classList.add("drag");
    const f = (ev) => { const r = bar.getBoundingClientRect(); onMove(Math.max(0, Math.min(1, (ev.clientX - r.left) / r.width)), false); };
    f(e);
    const up = (ev) => { bar.classList.remove("drag"); bar.removeEventListener("pointermove", f); bar.removeEventListener("pointerup", up); const r = bar.getBoundingClientRect(); onEnd && onEnd(Math.max(0, Math.min(1, (ev.clientX - r.left) / r.width))); };
    bar.addEventListener("pointermove", f);
    bar.addEventListener("pointerup", up);
  });
}
let seekDrag = null;
dragBar($("#seekbar"), (x) => { seekDrag = x; }, (x) => { const el = P.el(); const d = isFinite(el.duration) ? el.duration : cur() ? cur().dur : 0; P.seek(x * d); seekDrag = null; });
$("#seekbar").addEventListener("mousemove", (e) => {
  const r = $("#seekbar").getBoundingClientRect(), x = Math.max(0, Math.min(1, (e.clientX - r.left) / r.width));
  const el = P.el(), d = isFinite(el.duration) ? el.duration : cur() ? cur().dur : 0;
  const tip = $("#sb-tip"); tip.textContent = fmtTime(x * d); tip.style.left = x * 100 + "%";
});
dragBar($("#volbar"), (x) => { S.volume = x; S.muted = false; P.applyVolume(); }, () => saveState());
$("#volbar").addEventListener("wheel", (e) => { e.preventDefault(); S.volume = Math.max(0, Math.min(1, S.volume - Math.sign(e.deltaY) * 0.05)); P.applyVolume(); saveState(); }, { passive: false });

/* ================================================================ Animation : disque, barre, visualiseur */
let ang = 0, vel = 0, lastT = performance.now(), lastSave = 0;
const SPEED = { vinyl: 72, slow: 200, normal: 468, off: 0 };
const viz = $("#viz"), vctx = viz.getContext("2d");
let vizBands = new Float32Array(120);
function resizeViz() {
  const r = viz.getBoundingClientRect(), dpr = devicePixelRatio || 1;
  viz.width = Math.max(1, r.width * dpr); viz.height = Math.max(1, r.height * dpr);
}
addEventListener("resize", resizeViz);
function frame(now) {
  const dt = Math.min(0.1, (now - lastT) / 1000);
  lastT = now;
  const target = P.playing ? SPEED[S.cfg.spin] ?? 200 : 0;
  const soft = S.cfg.spin === "vinyl";
  vel += (target - vel) * Math.min(1, dt * (P.playing ? (soft ? 0.7 : 1.6) : (soft ? 0.45 : 1.1)));
  if (Math.abs(vel) < 0.05) vel = 0;
  ang = (ang + vel * dt) % 360;
  const rot = `rotate(${ang.toFixed(2)}deg)`;
  $("#disc-spin").style.transform = rot;
  $("#mini-disc").style.transform = rot;
  // barre de progression
  const el = P.el();
  const d = isFinite(el.duration) && el.duration > 0 ? el.duration : cur() ? cur().dur : 0;
  const ct = seekDrag != null ? seekDrag * d : el.currentTime || 0;
  const pc = d ? (ct / d) * 100 : 0;
  $("#sb-fill").style.width = pc + "%";
  $("#sb-knob").style.left = pc + "%";
  $("#t-cur").textContent = fmtTime(ct);
  if (el.buffered && el.buffered.length && d) $("#sb-buf").style.width = (el.buffered.end(el.buffered.length - 1) / d) * 100 + "%";
  syncLyrics(el.currentTime || 0);
  if (S.view === "now" && !document.hidden) drawViz(dt);
  if (P.playing && now - lastSave > 5000) { lastSave = now; saveState(); }
  requestAnimationFrame(frame);
}
function drawViz(dt) {
  const W = viz.width, H = viz.height;
  vctx.clearRect(0, 0, W, H);
  const mode = S.cfg.visualizer;
  if (mode === "off" || !P.analyser) return;
  P.analyser.getByteFrequencyData(P.freq);
  const N = mode === "ring" ? 120 : 72;
  const sr = P.ctx.sampleRate, bins = P.freq.length;
  for (let i = 0; i < N; i++) {
    const f0 = 35 * Math.pow(16000 / 35, i / N), f1 = 35 * Math.pow(16000 / 35, (i + 1) / N);
    const b0 = Math.floor((f0 / (sr / 2)) * bins), b1 = Math.max(b0 + 1, Math.floor((f1 / (sr / 2)) * bins));
    let m = 0;
    for (let b = b0; b < b1 && b < bins; b++) m = Math.max(m, P.freq[b]);
    const v = Math.pow(m / 255, 1.7) * (0.75 + (i / N) * 0.6);
    vizBands[i] += (v - vizBands[i]) * Math.min(1, dt * (v > vizBands[i] ? 18 : 6));
  }
  const [r, g, b] = S.accentRGB || [80, 140, 255];
  const dpr = devicePixelRatio || 1;
  const vr = viz.getBoundingClientRect();
  if (mode === "ring") {
    const dr = $("#disc").getBoundingClientRect();
    const cx = (dr.left + dr.width / 2 - vr.left) * dpr, cy = (dr.top + dr.height / 2 - vr.top) * dpr, R = (dr.width / 2) * dpr * 1.03;
    vctx.lineCap = "round";
    vctx.lineWidth = Math.max(2, R * 0.012);
    for (let i = 0; i < N; i++) {
      const len = vizBands[i] * R * 0.32 + R * 0.006;
      for (const side of [1, -1]) {
        const a = -Math.PI / 2 + side * (i + 0.5) / N * Math.PI;
        const x0 = cx + Math.cos(a) * R, y0 = cy + Math.sin(a) * R;
        vctx.strokeStyle = `rgba(${r},${g},${b},${0.25 + vizBands[i] * 0.75})`;
        vctx.beginPath(); vctx.moveTo(x0, y0); vctx.lineTo(cx + Math.cos(a) * (R + len), cy + Math.sin(a) * (R + len)); vctx.stroke();
      }
    }
  } else {
    const base = H - 4 * dpr, bw = W / (N * 2);
    for (let i = 0; i < N; i++) {
      const h = vizBands[i] * H * 0.28 + 2 * dpr;
      const grd = `rgba(${r},${g},${b},${0.2 + vizBands[i] * 0.6})`;
      vctx.fillStyle = grd;
      for (const x of [W / 2 + i * bw, W / 2 - (i + 1) * bw]) { vctx.beginPath(); vctx.roundRect(x + bw * 0.18, base - h, bw * 0.64, h, bw * 0.3); vctx.fill(); }
    }
  }
}

/* Présentation : clic sur la platine */
$("#stage").addEventListener("click", () => { S.cfg.layout = S.cfg.layout === "disc" ? "sleeve" : "disc"; applyLayout(); saveCfg(); renderSettings(); setTimeout(resizeViz, 950); });
$("#stage").addEventListener("dblclick", (e) => e.stopPropagation());
function applyLayout() {
  $("#stage").classList.toggle("disc-only", S.cfg.layout === "disc");
  $("#ambient").classList.toggle("on", S.cfg.ambient !== false);
  document.documentElement.classList.toggle("lite", !!S.cfg.glassLite);
}
// le disque sort de sa pochette quand ça joue
new MutationObserver(() => {
  const playing = document.body.classList.contains("playing");
  $("#deck").classList.toggle("out", playing);
  $("#deck").classList.toggle("half", !playing && !!cur());
}).observe(document.body, { attributes: true, attributeFilter: ["class"] });

/* ================================================================ Paramètres */
const SWATCHES = [["#4f8cff", "Bleu"], ["#7c6cff", "Indigo"], ["#b072ff", "Violet"], ["#ff5c8a", "Framboise"], ["#ff7a45", "Orange"], ["#f2b33d", "Ambre"], ["#2fcf8a", "Vert"], ["#22b8cf", "Sarcelle"]];
function renderSettings() {
  const seg = (id, v) => $$(`#${id} button`).forEach((b) => b.classList.toggle("on", b.dataset.v === v));
  seg("set-theme", S.cfg.theme); seg("set-layout", S.cfg.layout || "sleeve"); seg("set-spin", S.cfg.spin);
  seg("set-viz", S.cfg.visualizer); seg("set-rg", S.cfg.replayGain);
  $("#set-ambient").checked = S.cfg.ambient !== false;
  $("#set-glasslite").checked = !!S.cfg.glassLite;
  $("#set-gapless").checked = !!S.cfg.gapless;
  $("#set-smart").checked = S.cfg.smartMix !== false;
  $("#set-level").checked = !!S.cfg.level;
  $("#set-albumkeep").checked = S.cfg.albumKeep !== false;
  seg("set-beatmix", S.cfg.beatMix || "playlists");
  renderXfade();
  $("#set-resume").checked = !!S.cfg.resume;
  $("#set-lyrics-online").checked = !!S.cfg.lyricsOnline;
  renderLyricSources();
  $("#swatches").innerHTML =
    `<button class="sw wide${S.cfg.accent === "cover" ? " on" : ""}" data-c="cover" style="--c:conic-gradient(#ff5c8a,#f2b33d,#2fcf8a,#4f8cff,#b072ff,#ff5c8a)">Pochette</button>` +
    `<button class="sw wide${S.cfg.accent === "windows" ? " on" : ""}" data-c="windows" style="--c:${S.accentWin || "#0078d4"}">Windows</button>` +
    SWATCHES.map(([c, n]) => `<button class="sw${S.cfg.accent === c ? " on" : ""}" data-c="${c}" style="--c:${c}" title="${n}"></button>`).join("");
  $$("#swatches .sw").forEach((b) => (b.onclick = () => { S.cfg.accent = b.dataset.c; applyAccent(); renderSettings(); saveCfg(); }));
}
const bindSeg = (id, key, after) => $$(`#${id} button`).forEach((b) => (b.onclick = () => { S.cfg[key] = b.dataset.v; renderSettings(); saveCfg(); after && after(); }));
bindSeg("set-theme", "theme", applyTheme);
bindSeg("set-layout", "layout", () => { applyLayout(); setTimeout(resizeViz, 950); });
bindSeg("set-spin", "spin");
bindSeg("set-viz", "visualizer");
bindSeg("set-rg", "replayGain", () => { P.applyRG(); renderNow(false); });
bindSeg("set-beatmix", "beatMix", () => Mix.setSettings());
$("#set-ambient").onchange = (e) => { S.cfg.ambient = e.target.checked; applyLayout(); saveCfg(); };
$("#set-glasslite").onchange = (e) => { S.cfg.glassLite = e.target.checked; applyLayout(); saveCfg(); };
$("#set-gapless").onchange = (e) => { S.cfg.gapless = e.target.checked; saveCfg(); P.preloadNext(); };
// Transitions
function renderXfade() {
  const v = Math.max(0, Math.min(12, +S.cfg.crossfade || 0)), x = v / 12;
  $("#set-xfade .hs-knob").style.left = x * 100 + "%";
  $("#set-xfade .hs-fill").style.left = "0%";
  $("#set-xfade .hs-fill").style.width = x * 100 + "%";
  $("#set-xfade").setAttribute("aria-valuenow", v);
  $("#set-xfade-val").textContent = v ? `${v} s` : I18N.t("Désactivé");
  $("#beatmix-row").classList.toggle("dim", !v);
}
const setXfade = (x) => { const v = Math.round(x * 12); if (v !== (+S.cfg.crossfade || 0)) { S.cfg.crossfade = v; renderXfade(); } };
dragBar($("#set-xfade"), setXfade, (x) => { setXfade(x); saveCfg(); Mix.setSettings(); P.preloadNext(); });
$("#set-xfade").tabIndex = 0;
$("#set-xfade").addEventListener("keydown", (e) => {
  const d = e.key === "ArrowRight" || e.key === "ArrowUp" ? 1 : e.key === "ArrowLeft" || e.key === "ArrowDown" ? -1 : 0;
  if (!d) return;
  e.preventDefault();
  S.cfg.crossfade = Math.max(0, Math.min(12, (+S.cfg.crossfade || 0) + d));
  renderXfade(); saveCfg(); Mix.setSettings(); P.preloadNext();
});
$("#set-smart").onchange = (e) => { S.cfg.smartMix = e.target.checked; saveCfg(); Mix.setSettings(); P.preloadNext(); };
$("#set-level").onchange = (e) => { S.cfg.level = e.target.checked; saveCfg(); Mix.setSettings(); renderNow(false); };
$("#set-albumkeep").onchange = (e) => { S.cfg.albumKeep = e.target.checked; saveCfg(); Mix.setSettings(); };
$("#set-resume").onchange = (e) => { S.cfg.resume = e.target.checked; saveCfg(); };
$("#set-lang").onchange = (e) => { S.cfg.lang = e.target.value; applyLang(S.cfg.lang); saveCfg(); renderNow(); };
$("#set-lyrics-online").onchange = (e) => {
  S.cfg.lyricsOnline = e.target.checked; saveCfg(); renderLyricSources();
  const t = cur();
  if (S.cfg.lyricsOnline && t && !(S.lrc && S.lrc.length) && !(S.detail && S.detail.lyrics) && !S.online) loadOnlineLyrics(t);
};
const LYR_DESC = { lrclib: "Base ouverte et communautaire, souvent avec paroles synchronisées", lyricsovh: "Paroles en texte simple, gros catalogue" };
function renderLyricSources() {
  const on = S.cfg.lyricsSources || [];
  const all = [...on, ...Object.keys(LYR_NAMES).filter((k) => !on.includes(k))];
  const box = $("#lyr-sources");
  box.classList.toggle("off", !S.cfg.lyricsOnline);
  box.innerHTML = all.map((id, i) => `<div class="lsrc-row${on.includes(id) ? "" : " dis"}" data-id="${id}">
      <span class="lsrc-n">${on.includes(id) ? on.indexOf(id) + 1 : "–"}</span>
      <div><b>${esc(lyricSourceName(id))}</b><small>${esc(LYR_DESC[id] || "")}</small></div>
      <button class="ib" data-mv="-1" title="Monter" ${i === 0 || !on.includes(id) ? "disabled" : ""}>${icon("back")}</button>
      <button class="ib" data-mv="1" title="Descendre" ${!on.includes(id) || on.indexOf(id) === on.length - 1 ? "disabled" : ""}>${icon("back")}</button>
      <input type="checkbox" class="switch sm" ${on.includes(id) ? "checked" : ""}></div>`).join("");
}
$("#lyr-sources").addEventListener("click", (e) => {
  const row = e.target.closest(".lsrc-row");
  if (!row) return;
  const id = row.dataset.id;
  let on = [...(S.cfg.lyricsSources || [])];
  const mv = e.target.closest("[data-mv]");
  if (mv) {
    const i = on.indexOf(id), j = i + +mv.dataset.mv;
    if (i < 0 || j < 0 || j >= on.length) return;
    [on[i], on[j]] = [on[j], on[i]];
  } else if (e.target.matches("input.switch")) {
    on = e.target.checked ? [...on, id] : on.filter((x) => x !== id);
  } else return;
  S.cfg.lyricsSources = on;
  saveCfg(); renderLyricSources();
});
function renderFolders() {
  const f = S.lib.folders;
  $("#folders").innerHTML = f.length
    ? f.map((p) => `<div class="folder"><i data-icon="folder"></i><span data-notr title="${esc(p)}">${esc(p)}</span><button class="ib" data-p="${esc(p)}" title="Retirer ce dossier">${icon("x")}</button></div>`).join("")
    : `<div class="empty-note">Aucun dossier. Ajoutez celui où sont vos FLAC.</div>`;
  hydrate($("#folders"));
  $$("#folders .ib").forEach((b) => (b.onclick = async () => { await api().RemoveLibraryFolder(b.dataset.p); }));
  const alb = S.lib.albums.length, tr = S.lib.tracks.length;
  const dur = S.lib.tracks.reduce((s, t) => s + t.dur, 0);
  const hi = S.lib.tracks.filter((t) => quality(t).hi).length;
  $("#lib-stat").textContent = tr ? `${plural(alb, "album")} · ${plural(tr, "piste")} · ${fmtLong(dur)}${hi ? ` · ${hi} en Hi-Res` : ""}` : "Bibliothèque vide";
}
const addFolder = async () => { const f = await api().AddLibraryFolder(); S.lib.folders = f || []; renderFolders(); };
$("#btn-add-folder").onclick = $("#btn-add-folder2").onclick = $("#btn-empty-add").onclick = addFolder;
$("#btn-empty-open").onclick = () => $("#nav-open").click();
$("#btn-rescan").onclick = () => api().Rescan();

/* ================================================================ État persistant */
function stateObj() {
  return { queue: S.queue.map((t) => t.path), order: S.order, index: S.pos, position: P.el().currentTime || 0,
    volume: S.volume, muted: S.muted, shuffle: S.shuffle, repeat: S.repeat, view: S.view === "album" ? "albums" : S.view };
}
const saveState = debounce(() => api().SaveState(stateObj()), 800);
function saveStateNow() { try { api().SaveState(stateObj()); } catch (e) {} }

/* ================================================================ Égaliseur */
const EQ_FREQS = [31, 62, 125, 250, 500, 1000, 2000, 4000, 8000, 16000];
const EQ_LABELS = ["31", "62", "125", "250", "500", "1k", "2k", "4k", "8k", "16k"];
const EQ_Q = 1.41, EQ_MAX = 12;
const eqType = (i) => (i === 0 ? "lowshelf" : i === EQ_FREQS.length - 1 ? "highshelf" : "peaking");
const EQ_PRESETS = [
  ["Plat", [0, 0, 0, 0, 0, 0, 0, 0, 0, 0]],
  ["Basses+", [6, 5, 4, 2, 0, 0, 0, 0, 0, 0]],
  ["Aigus+", [0, 0, 0, 0, 0, 1, 2, 4, 5, 6]],
  ["Loudness", [6, 4, 1, 0, -1, 0, 0, 1, 3, 5]],
  ["Voix", [-3, -2, -1, 1, 3, 4, 3, 2, 0, -1]],
  ["Rock", [4, 3, 2, 0, -1, -1, 1, 2, 3, 4]],
  ["Pop", [-1, 0, 2, 3, 4, 3, 1, 0, 0, -1]],
  ["Hip-hop", [5, 5, 3, 1, -1, -1, 1, 0, 2, 3]],
  ["Électro", [5, 4, 1, 0, -2, 1, 0, 2, 4, 5]],
  ["Jazz", [3, 2, 1, 2, -1, -1, 0, 1, 2, 3]],
  ["Classique", [4, 3, 2, 1, 0, 0, 0, 1, 2, 3]],
  ["Acoustique", [3, 3, 2, 1, 1, 1, 2, 2, 2, 1]],
  ["Petits haut-parleurs", [5, 4, 3, 2, 1, 0, 0, 0, -1, -2]],
  ["Soirée tranquille", [2, 1, 0, 0, -1, -1, -2, -2, -1, 0]],
];
function eqCfg() {
  let e = S.cfg.eq;
  if (!e || !Array.isArray(e.gains) || e.gains.length !== EQ_FREQS.length) e = S.cfg.eq = { on: false, gains: EQ_FREQS.map(() => 0), preamp: 0, protect: true, preset: "Plat" };
  if (e.protect === undefined) e.protect = true;
  return e;
}
const eqHeadroom = (e) => (e.protect ? -Math.max(0, ...e.gains) : 0);
function applyEQ(instant) {
  const e = eqCfg();
  $("#btn-eq").classList.toggle("on", e.on);
  $("#eqpanel").classList.toggle("off", !e.on);
  if (!P.ctx || !P.bands) return;
  const now = P.ctx.currentTime, tc = instant ? 0 : 0.03;
  const set = (param, v) => (tc ? param.setTargetAtTime(v, now, tc) : (param.value = v));
  P.bands.forEach((b, i) => set(b.gain, e.on ? e.gains[i] : 0));
  const db = e.on ? e.preamp + eqHeadroom(e) : 0;
  set(P.pre.gain, Math.pow(10, db / 20));
}
// Réponse en fréquence calculée selon les formules RBJ (identiques à Web Audio)
function biquadMag(type, f0, gain, q, f, fs = 48000) {
  const A = Math.pow(10, gain / 40), w0 = (2 * Math.PI * f0) / fs, c = Math.cos(w0), sn = Math.sin(w0);
  let b0, b1, b2, a0, a1, a2;
  if (type === "peaking") {
    const al = sn / (2 * q);
    b0 = 1 + al * A; b1 = -2 * c; b2 = 1 - al * A; a0 = 1 + al / A; a1 = -2 * c; a2 = 1 - al / A;
  } else {
    const al = (sn / 2) * Math.SQRT2, r = 2 * Math.sqrt(A) * al;
    if (type === "lowshelf") {
      b0 = A * (A + 1 - (A - 1) * c + r); b1 = 2 * A * (A - 1 - (A + 1) * c); b2 = A * (A + 1 - (A - 1) * c - r);
      a0 = A + 1 + (A - 1) * c + r; a1 = -2 * (A - 1 + (A + 1) * c); a2 = A + 1 + (A - 1) * c - r;
    } else {
      b0 = A * (A + 1 + (A - 1) * c + r); b1 = -2 * A * (A - 1 + (A + 1) * c); b2 = A * (A + 1 + (A - 1) * c - r);
      a0 = A + 1 - (A - 1) * c + r; a1 = 2 * (A - 1 - (A + 1) * c); a2 = A + 1 - (A - 1) * c - r;
    }
  }
  const w = (2 * Math.PI * f) / fs, cw = Math.cos(w), sw = Math.sin(w), c2 = Math.cos(2 * w), s2 = Math.sin(2 * w);
  const nr = b0 + b1 * cw + b2 * c2, ni = -(b1 * sw + b2 * s2);
  const dr = a0 + a1 * cw + a2 * c2, di = -(a1 * sw + a2 * s2);
  return Math.sqrt((nr * nr + ni * ni) / (dr * dr + di * di));
}
function drawEQCurve() {
  const cv = $("#eq-curve");
  if (!cv || $("#eqpanel").hidden) return;
  const dpr = devicePixelRatio || 1, W = cv.clientWidth, H = cv.clientHeight;
  if (!W) return;
  cv.width = W * dpr; cv.height = H * dpr;
  const g = cv.getContext("2d");
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  const e = eqCfg();
  const css = getComputedStyle(document.documentElement);
  const fg = css.getPropertyValue("--text").trim() || "#fff";
  const acc = css.getPropertyValue("--accent").trim() || "#4f8cff";
  const lo = Math.log10(20), hi = Math.log10(20000), range = 13;
  const yOf = (db) => H / 2 - (db / range) * (H / 2 - 8);
  g.globalAlpha = 0.12; g.strokeStyle = fg; g.lineWidth = 1;
  for (const db of [-12, -6, 0, 6, 12]) { g.beginPath(); g.moveTo(0, Math.round(yOf(db)) + 0.5); g.lineTo(W, Math.round(yOf(db)) + 0.5); g.stroke(); }
  for (const f of [100, 1000, 10000]) { const x = Math.round(((Math.log10(f) - lo) / (hi - lo)) * W) + 0.5; g.beginPath(); g.moveTo(x, 0); g.lineTo(x, H); g.stroke(); }
  g.globalAlpha = 0.45; g.fillStyle = fg; g.font = "10px " + css.getPropertyValue("--font");
  g.fillText("+12", 6, yOf(12) + 3); g.fillText("−12", 6, yOf(-12) + 3);
  g.fillText("100", ((2 - lo) / (hi - lo)) * W + 4, H - 5); g.fillText("1k", ((3 - lo) / (hi - lo)) * W + 4, H - 5); g.fillText("10k", ((4 - lo) / (hi - lo)) * W + 4, H - 5);
  const pts = [];
  const pre = e.preamp; // la courbe montre la tonalité ; l'anti-saturation ne fait que baisser le niveau
  for (let x = 0; x <= W; x += 2) {
    const f = Math.pow(10, lo + (x / W) * (hi - lo));
    let m = 1;
    for (let i = 0; i < EQ_FREQS.length; i++) if (e.gains[i]) m *= biquadMag(eqType(i), EQ_FREQS[i], e.gains[i], EQ_Q, f);
    pts.push([x, yOf(Math.max(-range, Math.min(range, 20 * Math.log10(m) + pre)))]);
  }
  const grad = g.createLinearGradient(0, 0, 0, H);
  grad.addColorStop(0, acc); grad.addColorStop(1, "transparent");
  g.globalAlpha = e.on ? 0.22 : 0.08;
  g.beginPath(); g.moveTo(0, yOf(0)); pts.forEach(([x, y]) => g.lineTo(x, y)); g.lineTo(W, yOf(0)); g.closePath(); g.fillStyle = grad; g.fill();
  g.globalAlpha = e.on ? 1 : 0.4; g.strokeStyle = acc; g.lineWidth = 2; g.lineJoin = "round";
  g.beginPath(); pts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); g.stroke();
}
const fmtDb = (v) => (v > 0 ? "+" : v < 0 ? "−" : "") + nf(Math.abs(v), Math.abs(v) % 1 ? 1 : 0);
function eqChanged(fromPreset) {
  const e = eqCfg();
  if (!fromPreset) {
    const m = EQ_PRESETS.find(([, g]) => g.every((v, i) => v === e.gains[i]));
    e.preset = m ? m[0] : "";
  }
  if (!e.on && !fromPreset && e.gains.some((v) => v)) e.on = true; // toucher une bande active l'égaliseur
  renderEQ(); applyEQ(); saveCfg();
}
function renderEQ() {
  const e = eqCfg();
  $("#eq-on").checked = e.on;
  $("#eq-protect").checked = e.protect;
  const sel = $("#eq-preset");
  sel.innerHTML = (e.preset ? "" : `<option value="">Personnalisé</option>`) + EQ_PRESETS.map(([n]) => `<option${n === e.preset ? " selected" : ""}>${esc(n)}</option>`).join("");
  $$("#eq-bands .band").forEach((b, i) => {
    const v = e.gains[i], pct = (v + EQ_MAX) / (2 * EQ_MAX);
    const k = b.querySelector(".vk"), f = b.querySelector(".vf");
    const H = 136 - 16;
    k.style.top = 8 + (1 - pct) * H + "px";
    const y0 = 8 + H / 2, y1 = 8 + (1 - pct) * H;
    f.style.top = Math.min(y0, y1) + "px"; f.style.height = Math.abs(y1 - y0) + "px";
    b.querySelector("output").textContent = fmtDb(v);
    b.querySelector(".vs").setAttribute("aria-valuenow", v);
  });
  const pp = (e.preamp + EQ_MAX) / (2 * EQ_MAX);
  $("#eq-pre .hs-knob").style.left = pp * 100 + "%";
  $("#eq-pre .hs-fill").style.left = Math.min(50, pp * 100) + "%";
  $("#eq-pre .hs-fill").style.width = Math.abs(pp * 100 - 50) + "%";
  $("#eq-pre-val").textContent = fmtDb(e.preamp) + " dB";
  const hr = eqHeadroom(e);
  $("#eq-protect-lbl").textContent = e.protect && hr && e.on ? `Anti-saturation ${fmtDb(hr)} dB` : "Anti-saturation";
  drawEQCurve();
}
function buildEQ() {
  $("#eq-bands").innerHTML = EQ_LABELS.map((l, i) => `<div class="band"><output></output><div class="vs" tabindex="0" role="slider" aria-label="${l} Hz" aria-valuemin="-12" aria-valuemax="12" data-i="${i}"><div class="vf"></div><div class="vk"></div></div><span>${l}</span></div>`).join("");
  const setBand = (i, v) => { eqCfg().gains[i] = Math.max(-EQ_MAX, Math.min(EQ_MAX, Math.round(v * 2) / 2)); eqChanged(); };
  $$("#eq-bands .vs").forEach((vs) => {
    const i = +vs.dataset.i;
    const fromY = (y) => { const r = vs.getBoundingClientRect(); return (1 - (y - r.top - 8) / (r.height - 16)) * 2 * EQ_MAX - EQ_MAX; };
    vs.addEventListener("pointerdown", (ev) => {
      if (ev.button !== 0) return;
      vs.setPointerCapture(ev.pointerId); vs.classList.add("drag");
      setBand(i, fromY(ev.clientY));
      const mv = (m) => setBand(i, fromY(m.clientY));
      const up = () => { vs.classList.remove("drag"); vs.removeEventListener("pointermove", mv); vs.removeEventListener("pointerup", up); vs.removeEventListener("pointercancel", up); };
      vs.addEventListener("pointermove", mv); vs.addEventListener("pointerup", up); vs.addEventListener("pointercancel", up);
    });
    vs.addEventListener("dblclick", () => setBand(i, 0));
    vs.addEventListener("wheel", (ev) => { ev.preventDefault(); setBand(i, eqCfg().gains[i] + (ev.deltaY < 0 ? 0.5 : -0.5)); }, { passive: false });
    vs.addEventListener("keydown", (ev) => {
      const v = eqCfg().gains[i];
      const d = { ArrowUp: 0.5, ArrowRight: 0.5, ArrowDown: -0.5, ArrowLeft: -0.5, PageUp: 3, PageDown: -3 }[ev.key];
      if (d !== undefined) { ev.preventDefault(); ev.stopPropagation(); setBand(i, v + d); }
      else if (ev.key === "Home" || ev.key === "0") { ev.preventDefault(); setBand(i, 0); }
    });
  });
  const pre = $("#eq-pre");
  const setPre = (x) => { const r = pre.getBoundingClientRect(); const e = eqCfg(); e.preamp = Math.max(-EQ_MAX, Math.min(EQ_MAX, Math.round((((x - r.left) / r.width) * 2 * EQ_MAX - EQ_MAX) * 2) / 2)); renderEQ(); applyEQ(); saveCfg(); };
  pre.addEventListener("pointerdown", (ev) => {
    pre.setPointerCapture(ev.pointerId); setPre(ev.clientX);
    const mv = (m) => setPre(m.clientX);
    const up = () => { pre.removeEventListener("pointermove", mv); pre.removeEventListener("pointerup", up); };
    pre.addEventListener("pointermove", mv); pre.addEventListener("pointerup", up);
  });
  pre.addEventListener("dblclick", () => { eqCfg().preamp = 0; renderEQ(); applyEQ(); saveCfg(); });
  $("#eq-on").onchange = (ev) => { eqCfg().on = ev.target.checked; renderEQ(); applyEQ(); saveCfg(); };
  $("#eq-protect").onchange = (ev) => { eqCfg().protect = ev.target.checked; renderEQ(); applyEQ(); saveCfg(); };
  $("#eq-preset").onchange = (ev) => {
    const p = EQ_PRESETS.find(([n]) => n === ev.target.value);
    if (!p) return;
    const e = eqCfg(); e.gains = p[1].slice(); e.preset = p[0]; e.on = true;
    eqChanged(true);
  };
  $("#eq-reset").onclick = () => { const e = eqCfg(); e.gains = EQ_FREQS.map(() => 0); e.preamp = 0; e.preset = "Plat"; eqChanged(true); };
  $("#btn-eq").onclick = (ev) => { ev.stopPropagation(); toggleEQ(); };
  document.addEventListener("pointerdown", (ev) => { if (!$("#eqpanel").hidden && !ev.target.closest("#eqpanel, #btn-eq, select")) toggleEQ(false); });
  addEventListener("resize", () => drawEQCurve());
}
function toggleEQ(show) {
  const p = $("#eqpanel");
  const on = show === undefined ? p.hidden : show;
  if (on === !p.hidden) return;
  p.hidden = !on;
  if (on) renderEQ();
}

/* ================================================================ Clavier, glisser-déposer */
document.addEventListener("keydown", (e) => {
  if ((modKey(e) && e.key.toLowerCase() === "f")) { e.preventDefault(); $("#search").focus(); $("#search").select(); return; }
  if (Pl.modalOpen()) return;
  if (e.target.closest("input, select, textarea")) { if (e.key === "Escape") { e.target.blur(); } return; }
  const k = e.key;
  if (k === " ") { e.preventDefault(); P.toggle(); }
  else if (k === "ArrowRight") { e.shiftKey ? next(true) : P.seek(P.el().currentTime + 5); }
  else if (k === "ArrowLeft") { e.shiftKey ? prev() : P.seek(P.el().currentTime - 5); }
  else if (k === "ArrowUp") { e.preventDefault(); S.volume = Math.min(1, S.volume + 0.05); P.applyVolume(); saveState(); }
  else if (k === "ArrowDown") { e.preventDefault(); S.volume = Math.max(0, S.volume - 0.05); P.applyVolume(); saveState(); }
  else if (k.toLowerCase() === "m") $("#btn-mute").click();
  else if (k.toLowerCase() === "s") setShuffle(!S.shuffle);
  else if (k.toLowerCase() === "r") $("#btn-repeat").click();
  else if (k.toLowerCase() === "l") $("#btn-lyrics").click();
  else if (k.toLowerCase() === "e") toggleEQ();
  else if (k === "Escape") { $("#ctxmenu").hidden = true; toggleEQ(false); }
});
document.addEventListener("contextmenu", (e) => { if (!e.target.closest("input")) e.preventDefault(); });
let dragDepth = 0;
addEventListener("dragenter", (e) => {
  if (![...(e.dataTransfer?.types || [])].includes("Files")) return;
  dragDepth++;
  const items = [...(e.dataTransfer.items || [])];
  const img = items.length === 1 && /^image\//.test(items[0].type);
  const grav = S.view === "gravure";
  const pl = Pl.dropTarget();
  if (pl) {
    $("#drop b").textContent = img ? "Déposez pour changer la pochette de la playlist" : "Déposez pour ajouter à la playlist";
    $("#drop span").textContent = img ? "L'image est copiée dans Platine, l'originale n'est pas touchée" : "Vos fichiers restent où ils sont";
  } else {
  $("#drop b").textContent = grav ? "Déposez pour ajouter au Convertisseur" : img ? "Déposez pour habiller le disque" : "Déposez pour écouter";
  $("#drop span").textContent = grav ? "Rien n'est converti avant votre confirmation" : img ? (cur() ? `Image du disque de « ${cur().album || "cet album"} », enregistrée dans son dossier` : "Faites d'abord jouer l'album") : "Fichiers ou dossiers";
  }
  $("#drop").classList.add("on");
});
addEventListener("dragleave", () => { if (--dragDepth <= 0) { dragDepth = 0; $("#drop").classList.remove("on"); } });
addEventListener("drop", () => { dragDepth = 0; $("#drop").classList.remove("on"); });
addEventListener("dragover", (e) => e.preventDefault());
const IMG_RE = /\.(png|jpe?g|webp)$/i;
async function setDiscImage(path) {
  const t = cur();
  if (!t) return toast("Faites jouer l'album avant de déposer l'image du disque.", "err");
  try {
    const r = await api().SetDiscArt(t.id, path);
    S.disc = { id: t.id, key: r.key };
    renderNow(true);
    setView("now");
    toast(`Image du disque ajoutée à « ${t.album || "cet album"} »`);
  } catch (e) { toast("Impossible d'enregistrer l'image : " + (e && e.message ? e.message : e), "err"); }
}
async function openPaths(paths) {
  if (paths.length === 1 && IMG_RE.test(paths[0])) return setDiscImage(paths[0]);
  const ts = await api().ResolvePaths(paths);
  if (!ts || !ts.length) return toast("Aucun fichier audio reconnu.", "err");
  playList(sortNatural(ts), 0);
  setView("now");
  toast(`${plural(ts.length, "piste")} en lecture`);
}

/* ================================================================ Démarrage */
/* ================================================================ Langue */
function applyLang(pref) {
  const l = I18N.setLang(pref || "auto");
  try { api().SetLang(l); } catch (e) {}
  const sel = $("#set-lang");
  if (sel) sel.value = pref || "auto";
  return l;
}

/* ================================================================ Plateforme (Windows / Mac) */
const IS_MAC = () => document.documentElement.dataset.os === "darwin";
const FILEMGR = () => (IS_MAC() ? "le Finder" : "l'Explorateur");
const FILEMGR_SHORT = () => (IS_MAC() ? "Finder" : "Explorateur");
const modKey = (e) => (IS_MAC() ? e.metaKey : e.ctrlKey); // ⌘ sur Mac, Ctrl sur Windows
function applyPlatform(os) {
  const html = document.documentElement;
  html.dataset.os = os || "windows";
  // moteur WebKit (Mac) : pas de réfraction SVG dans backdrop-filter → verre reconstruit (.wk)
  const webkit = /AppleWebKit/.test(navigator.userAgent) && !/Chrome|Chromium|Edg\//.test(navigator.userAgent);
  html.classList.toggle("wk", webkit || new URLSearchParams(location.search).has("wk"));
  $$("[data-fm]").forEach((el) => (el.textContent = el.dataset.fm === "short" ? FILEMGR_SHORT() : FILEMGR()));
}
// reflet du verre qui suit le pointeur (Mac)
document.addEventListener("pointermove", (e) => {
  if (!document.documentElement.classList.contains("wk")) return;
  const g = e.target.closest && e.target.closest(".glass");
  $$(".glass.lit").forEach((x) => x !== g && x.classList.remove("lit"));
  if (!g) return;
  const r = g.getBoundingClientRect();
  g.style.setProperty("--px", e.clientX - r.left + "px");
  g.style.setProperty("--py", e.clientY - r.top + "px");
  g.classList.add("lit");
}, { passive: true });

/* ================================================================ Mises à jour */
const U = { info: null, busy: false, timer: 0 };
// notes de version : sections <!-- fr --> <!-- en --> <!-- es --> <!-- zh --> ; on garde celle de la langue choisie
function notesFor(md) {
  const parts = String(md || "").split(/<!--\s*(fr|en|es|zh)\s*-->/);
  if (parts.length < 3) return md;
  const by = {};
  for (let i = 1; i < parts.length; i += 2) by[parts[i]] = parts[i + 1];
  return by[I18N.lang()] || by.en || by.fr || md;
}
function mdNotes(md) {
  md = notesFor(md);
  const lines = String(md || "").replace(/\r/g, "").split("\n").map((l) => l.trim()).filter(Boolean);
  const inl = (t) => esc(t).replace(/\*\*(.+?)\*\*/g, "<b>$1</b>").replace(/`(.+?)`/g, "<code>$1</code>");
  let html = "", inList = false;
  for (const l of lines.slice(0, 14)) {
    if (/^[-*•]\s+/.test(l)) { if (!inList) { html += "<ul>"; inList = true; } html += `<li>${inl(l.replace(/^[-*•]\s+/, ""))}</li>`; continue; }
    if (inList) { html += "</ul>"; inList = false; }
    html += /^#+\s/.test(l) ? `<h6>${inl(l.replace(/^#+\s+/, ""))}</h6>` : `<p>${inl(l)}</p>`;
  }
  return html + (inList ? "</ul>" : "");
}
function renderUpdStatus() {
  const i = U.info;
  if (!i) { $("#upd-status").textContent = "Mises à jour"; return; }
  if (i.available) {
    $("#upd-status").textContent = `Platine ${i.version} est disponible`;
    $("#upd-detail").textContent = i.canInstall ? "Vous pouvez l'installer maintenant, Platine redémarrera tout seul." : i.reason;
  } else {
    $("#upd-status").textContent = "Platine est à jour";
    $("#upd-detail").textContent = `Version ${i.current || ""}.`;
  }
}
function showUpdCard(force) {
  const i = U.info;
  if (!i || !i.available) return;
  if (!force && S.cfg.skipVersion === i.version) return;
  $("#upd-sub").textContent = `Platine ${i.version} · vous avez la ${i.current}`;
  $("#upd-notes").innerHTML = mdNotes(i.notes) || "<p>Améliorations et corrections.</p>";
  $("#upd-msg").hidden = !!i.canInstall;
  $("#upd-msg").textContent = i.canInstall ? "" : i.reason;
  $("#upd-go").hidden = !i.canInstall;
  $("#upd-prog").hidden = true;
  $("#upd-foot").hidden = false;
  $("#updcard").hidden = false;
}
async function checkUpdate(manual) {
  if (U.busy) return;
  if (manual) { $("#upd-status").textContent = "Recherche…"; $("#upd-check").disabled = true; }
  try {
    U.info = await api().CheckUpdate();
    renderUpdStatus();
    if (U.info.available) showUpdCard(manual);
    else if (manual) toast("Platine est à jour.");
  } catch (e) {
    if (manual) { $("#upd-status").textContent = "Vérification impossible"; $("#upd-detail").textContent = String(e); }
  }
  $("#upd-check").disabled = false;
}
async function installUpdate() {
  if (Grav.running()) { $("#upd-msg").hidden = false; $("#upd-msg").textContent = "Une conversion est en cours : la mise à jour attendra qu'elle soit finie."; return; }
  U.busy = true;
  $("#upd-foot").hidden = true;
  $("#upd-prog").hidden = false;
  $("#upd-msg").hidden = false;
  $("#upd-msg").textContent = "Téléchargement…";
  try {
    await api().InstallUpdate();
  } catch (e) {
    U.busy = false;
    $("#upd-msg").textContent = "La mise à jour a échoué : " + e + ". Rien n'a été changé.";
    $("#upd-foot").hidden = false;
  }
}
function bindUpdates() {
  rt().EventsOn("update:progress", (p) => {
    const pct = p.total ? Math.min(100, (p.done / p.total) * 100) : 0;
    $("#upd-bar").style.width = pct + "%";
    $("#upd-msg").textContent = `Téléchargement… ${Math.floor(pct)} %`;
  });
  rt().EventsOn("update:stage", (st) => {
    $("#upd-msg").textContent = st === "install" ? "Vérification et installation…" : "Redémarrage de Platine…";
    if (st === "restart") { saveStateNow(); }
  });
  $("#upd-go").onclick = installUpdate;
  $("#upd-later").onclick = $("#upd-close").onclick = () => { if (!U.busy) $("#updcard").hidden = true; };
  $("#upd-skip").onclick = () => { if (U.info) { S.cfg.skipVersion = U.info.version; saveCfg(); } $("#updcard").hidden = true; };
  $("#upd-check").onclick = () => checkUpdate(true);
  $("#set-autoupdate").checked = S.cfg.autoUpdate !== false;
  $("#set-autoupdate").onchange = (e) => { S.cfg.autoUpdate = e.target.checked; saveCfg(); };
  const auto = () => { if (S.cfg.autoUpdate !== false) checkUpdate(false); };
  setTimeout(auto, 8000);
  U.timer = setInterval(auto, 6 * 3600 * 1000);
}

// libellés venant du moteur pour les artistes (« Artistes variés »), traduits même dans le contenu de l'utilisateur
const artistLabel = (x) => (!x ? I18N.t("Artiste inconnu") : x === "Artistes variés" ? I18N.t(x) : x);

async function boot() {
  I18N.start();
  hydrate();
  const d = await api().Init();
  applyLang(d.config && d.config.lang);
  applyPlatform(d.platform);
  S.cfg = Object.assign({ layout: "sleeve" }, d.config);
  S.mediaUrl = d.mediaUrl;
  S.accentWin = d.accent || "";
  $("#app-ver").textContent = d.version;
  applyTheme(); applyLayout(); renderSettings();
  buildEQ(); renderEQ(); applyEQ(true);
  const st = d.state || {};
  S.volume = st.volume ?? 0.8; S.muted = !!st.muted; S.shuffle = !!st.shuffle; S.repeat = st.repeat || "off";
  P.applyVolume(); renderBarButtons();
  await loadLibrary();
  await Pl.boot();
  if (d.openNow && d.openNow.length) {
    playList(sortNatural(d.openNow), 0);
    setView("now");
  } else if (S.cfg.resume && d.queue && d.queue.length) {
    S.queue = d.queue;
    S.order = st.order && st.order.length === d.queue.length ? st.order : [...d.queue.keys()];
    S.pos = Math.min(Math.max(0, st.index || 0), S.order.length - 1);
    P.load(cur(), false, st.position || 0);
    afterQueueChange();
    setView(st.view && st.view !== "settings" && st.view !== "playlist" ? st.view : st.view === "playlist" ? "playlists" : "now");
  } else {
    setView(S.lib.albums.length ? "albums" : "albums");
  }
  renderNow(true);
  resizeViz();
  requestAnimationFrame(frame);
  rt().EventsOn("library:changed", reloadLibrary);
  rt().EventsOn("analysis:ready", Mix.onReady);
  rt().EventsOn("library:scan", (s) => {
    $("#scan").hidden = !s.running;
    $("#scan-text").textContent = s.total ? `Analyse ${s.done.toLocaleString(I18N.locale())} / ${s.total.toLocaleString(I18N.locale())}` : "Analyse…";
    if (!s.running) reloadLibrary();
  });
  rt().EventsOn("open:tracks", (ts) => { if (ts && ts.length) { playList(sortNatural(ts), 0); setView("now"); } });
  // dans la Gravure, un dépôt ajoute à la liste (sans rien graver) ; ailleurs, il fait jouer
  rt().OnFileDrop((x, y, paths) => paths && paths.length && (S.view === "gravure" ? Grav.addPaths(paths) : Pl.dropTarget() ? Pl.dropPaths(paths) : openPaths(paths)), false);
  Grav.boot();
  bindUpdates();
  addEventListener("beforeunload", saveStateNow);
}
document.addEventListener("DOMContentLoaded", () => {
  const wait = () => (window.go && window.go.main && window.runtime ? boot() : setTimeout(wait, 20));
  wait();
});

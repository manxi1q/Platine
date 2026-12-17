"use strict";
/* Platine — traductions.
   L'interface est écrite en français ; ce module traduit à l'affichage (texte, title, placeholder, aria-label)
   d'après les tables de i18n-data.js. Le contenu de l'utilisateur (titres, artistes, albums, paroles,
   chemins…) est marqué data-notr et n'est jamais traduit. */
window.I18N = (() => {
  const LANGS = { fr: "Français", en: "English", es: "Español", zh: "中文（简体）" };
  const LOCALES = { fr: "fr-CA", en: "en-CA", es: "es-ES", zh: "zh-CN" };
  const DATA = window.I18N_DATA || { dict: {}, pats: {}, nouns: {} };
  let lang = "fr", dict = {}, pats = [], nouns = {};
  const missing = new Set();
  // contenu de l'utilisateur : titres, artistes, albums, paroles, chemins, étiquettes
  const SKIP = ["[data-notr]", "script", "style", "textarea", "code", "pre", "svg",
    "#now-title", "#now-artist", "#now-album", "#bar-title", "#bar-artist", "#lyrics p", ".acard h5", ".acard p",
    ".album-hero h2", ".album-hero .ar", ".tr b", ".tr small", ".trow .t", ".trow .c:not(.r)", ".qi b", ".qi small",
    ".gr-name > span:first-child", ".gm-nm > span", "#g-mtitle", "#g-martist", "#g-outdir-name",
    ".gtech .wide b"].join(", ");
  const ATTRS = ["title", "placeholder", "aria-label"];
  const LETTERS = /[A-Za-zÀ-ÿ]{2}/;

  function systemLang() {
    for (const l of navigator.languages || [navigator.language || "en"]) {
      const b = String(l).toLowerCase().split("-")[0];
      if (LANGS[b]) return b;
    }
    return "en"; // langue non offerte : anglais
  }
  const resolve = (pref) => (pref && pref !== "auto" && LANGS[pref] ? pref : systemLang());

  // ---------------------------------------------------------------- traduction d'une chaîne
  function noun(n, word) {
    const e = nouns[word];
    if (!e) return null;
    const one = String(n).replace(/\s/g, "") === "1";
    return typeof e === "function" ? e(n) : `${n} ${one ? e[0] : e[1]}`;
  }
  function tr(s) {
    if (lang === "fr" || !s || !LETTERS.test(s)) return null;
    if (Object.prototype.hasOwnProperty.call(dict, s)) return dict[s];
    for (const [re, rep] of pats) {
      const m = s.match(re);
      if (m) return typeof rep === "function" ? rep(m, (x) => part(x) ?? x) : s.replace(re, rep);
    }
    // « 3 pistes », « 1 fichier »…
    let m = s.match(/^(\d[\d\s ]*)\s(.+)$/);
    if (m) { const r = noun(m[1].trim(), m[2]); if (r) return r; }
    // morceaux séparés par « · » ou « — »
    const segs = s.split(/(\s[·—]\s)/);
    if (segs.length > 1) {
      let ok = true, changed = false;
      const out = segs.map((x, i) => {
        if (i % 2) return x;
        const r = part(x);
        if (r == null) { ok = false; return x; }
        if (r !== x) changed = true;
        return r;
      });
      if (ok && changed) return out.join("");
    }
    const pl = plain(s); // nombres, unités, sigles
    return pl != null && pl !== s ? pl : null;
  }
  function plain(t) {
    const dot = (v) => (lang === "en" || lang === "zh" ? v.replace(/(\d),(\d)/g, "$1.$2") : v);
    const u = t.match(/^([\d\s ]+(?:,\d+)?)\s?(Mo|Ko|Go|o|min|h|s|kHz|kb\/s|dB|LUFS|bits)$/);
    if (u) return dot(u[1].trim()) + " " + ({ Mo: "MB", Ko: "KB", Go: "GB", o: "B" }[u[2]] || u[2]);
    if (!LETTERS.test(t)) return dot(t);
    if (!/[a-zà-ÿ]{3,}/.test(t.replace(/kHz|kb\/s|bits?/g, ""))) return dot(t); // sigles, formats : tels quels
    return null;
  }
  // morceau de phrase : traduit si possible, sinon tel quel (nombres, unités, noms propres)
  function part(x) {
    if (x == null) return x;
    const t = x.trim();
    if (!t) return x;
    const r = tr(t);
    if (r != null) return x.replace(t, r);
    const pl = plain(t);
    return pl != null ? x.replace(t, pl) : null;
  }
  // traduction pour le code (renvoie le français si rien ne correspond)
  function t(s, vars) {
    let out = tr(s);
    if (out == null) { if (lang !== "fr" && LETTERS.test(s)) missing.add(s); out = s; }
    if (vars) out = out.replace(/\{(\w+)\}/g, (_, k) => (k in vars ? vars[k] : `{${k}}`));
    return out;
  }

  // ---------------------------------------------------------------- DOM
  function doText(node) {
    const v = node.nodeValue;
    if (!v || node.__tr === v) return;
    const p = node.parentElement;
    if (!p || p.closest(SKIP)) return;
    const base = node.__fr != null && node.__tr === v ? node.__fr : v;
    const s = base.trim();
    if (!s || !LETTERS.test(s)) return;
    const out = tr(s);
    if (out == null) { if (lang !== "fr") missing.add(s); return; }
    node.__fr = base;
    const nv = base.replace(s, out);
    node.__tr = nv;
    if (nv !== v) node.nodeValue = nv;
  }
  function doAttr(el, a) {
    const v = el.getAttribute(a);
    if (!v || (el.__trA && el.__trA[a] === v) || el.closest(SKIP)) return;
    const out = tr(v.trim());
    if (out == null) { if (lang !== "fr" && LETTERS.test(v)) missing.add(v.trim()); return; }
    el.__frA = el.__frA || {}; el.__trA = el.__trA || {};
    el.__frA[a] = v; el.__trA[a] = out;
    el.setAttribute(a, out);
  }
  function walk(root) {
    if (root.nodeType === 3) return doText(root);
    if (root.nodeType !== 1 || root.closest?.(SKIP)) return;
    const tw = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    for (let n = tw.nextNode(); n; n = tw.nextNode()) doText(n);
    for (const a of ATTRS) {
      if (root.hasAttribute(a)) doAttr(root, a);
      root.querySelectorAll(`[${a}]`).forEach((el) => doAttr(el, a));
    }
  }
  // retour au français (avant de changer de langue)
  function restore(root) {
    const tw = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    for (let n = tw.nextNode(); n; n = tw.nextNode()) {
      if (n.__fr != null && n.__tr === n.nodeValue) { n.nodeValue = n.__fr; n.__tr = null; }
    }
    root.querySelectorAll("*").forEach((el) => {
      if (!el.__frA) return;
      for (const a in el.__frA) if (el.getAttribute(a) === el.__trA[a]) el.setAttribute(a, el.__frA[a]);
      el.__frA = el.__trA = null;
    });
  }
  const obs = new MutationObserver((muts) => {
    if (lang === "fr") return;
    for (const m of muts) {
      if (m.type === "childList") m.addedNodes.forEach(walk);
      else if (m.type === "characterData") doText(m.target);
      else if (m.type === "attributes") doAttr(m.target, m.attributeName);
    }
  });

  function setLang(pref) {
    const l = resolve(pref);
    if (l === lang && dict === DATA.dict[l]) return l;
    restore(document.documentElement);
    lang = l;
    dict = DATA.dict[l] || {};
    pats = DATA.pats[l] || [];
    nouns = DATA.nouns[l] || {};
    document.documentElement.lang = l === "zh" ? "zh-CN" : l;
    try { localStorage.setItem("platine.lang", l); } catch (e) {}
    if (l !== "fr") walk(document.documentElement);
    if (l !== "fr") document.title = "Platine";
    return l;
  }
  function start() {
    let first = "auto";
    try { first = localStorage.getItem("platine.lang") || "auto"; } catch (e) {}
    setLang(first);
    obs.observe(document.documentElement, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ATTRS });
  }

  return {
    LANGS, start, setLang, t, tr,
    lang: () => lang,
    locale: () => LOCALES[lang] || "en-CA",
    missing: () => [...missing].sort(),
  };
})();

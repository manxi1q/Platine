"use strict";
/* Platine — transitions entre les pistes : fondu enchaîné, transitions intelligentes (silences),
   volume égal et mix calé sur le tempo.
   Tout se passe à la lecture, sur les deux lecteurs de P (chacun avec son gain de fondu et son
   filtre de graves). L'analyse de chaque piste est faite une fois par Platine (lecture seule) et
   gardée dans ses données : les fichiers de musique ne sont jamais modifiés. */
window.Mix = (() => {
  const M = { an: new Map(), asked: new Set(), failed: new Set(), plan: null, act: null, glide: null, timer: 0, fireT: 0 };
  const XF_MAX = 12;
  const MIX_DEFAULT = 8, FADE_DEFAULT = 6, XF_MANUAL = 30;

  /* ------------------------------------------------------------ Analyse */
  const analysis = (t) => (t && t.id ? M.an.get(t.id) || null : null);
  const xfade = () => Math.max(0, Math.min(XF_MAX, +S.cfg.crossfade || 0));
  const beatMode = () => S.cfg.beatMix === "all" || ((S.cfg.beatMix || "playlists") === "playlists" && S.source === "playlist");
  const plOverride = (a, b) => (S.source === "playlist" && S.plMix ? S.plMix[key(a, b)] || null : null);
  function key(a, b) { return String(a.path || "").toLowerCase() + "\n" + String(b.path || "").toLowerCase(); }
  function needed() { return !!(S.cfg.level || S.cfg.smartMix || xfade() > 0 || (S.plMix && Object.keys(S.plMix).length)); }

  // demande l'analyse des pistes (déjà prêtes : tout de suite ; sinon, plus tard par l'événement)
  async function request(ts, force) {
    if (!force && !needed()) return;
    const ids = ts.filter((t) => t && t.id && !M.an.has(t.id) && !M.failed.has(t.id) && !M.asked.has(t.id)).map((t) => t.id);
    if (!ids.length) return;
    ids.forEach((id) => M.asked.add(id));
    let res = {};
    try { res = (await api().AnalyzeTracks(ids)) || {}; } catch (e) { ids.forEach((id) => M.asked.delete(id)); return; }
    const got = Object.keys(res).filter((id) => res[id]);
    got.forEach((id) => { M.an.set(id, res[id]); M.asked.delete(id); });
    if (got.length) { changed(); got.forEach(wake); }
  }
  function onReady(d) {
    if (!d || !d.id) return;
    M.asked.delete(d.id);
    if (d.a) M.an.set(d.id, d.a); else M.failed.add(d.id);
    changed(d.id);
  }
  const waiters = new Map(); // identifiant -> fonctions à rappeler quand l'analyse arrive
  function changed(id) {
    const c = cur();
    if (!c || !id || id === c.id) { P.applyRG(); renderNowQuality(); }
    compute();
    if (id) wake(id);
  }
  function wake(id) { if (waiters.has(id)) { const w = waiters.get(id); waiters.delete(id); w.forEach((f) => f(M.an.get(id) || null)); } }
  // analyse d'une piste, en attendant au besoin (pour l'éditeur de transition)
  function analyse(t) {
    const a = analysis(t);
    if (a || !t || !t.id) return Promise.resolve(a);
    if (M.failed.has(t.id)) return Promise.resolve(null);
    return new Promise((ok) => {
      const w = waiters.get(t.id) || [];
      w.push(ok);
      waiters.set(t.id, w);
      request([t], true);
      setTimeout(() => wake(t.id), 6 * 60 * 1000); // au pire, on n'attend pas plus que l'analyse elle-même
    });
  }
  function renderNowQuality() { if (cur()) renderNow(false); }

  /* ------------------------------------------------------------ Volume égal */
  function levelGain(t) {
    if (!S.cfg.level) return null;
    const a = analysis(t);
    if (!a || !(a.lufs > -70)) return null;
    let g = Math.pow(10, (-14 - a.lufs) / 20);
    if (a.peak > 0) g = Math.min(g, Math.max(1, 0.98 / a.peak)); // pas de saturation si on monte le son
    return Math.min(g, 4);
  }

  /* ------------------------------------------------------------ Choix de la transition */
  function sameAlbumNext(a, b) {
    if (!a.albumKey || a.albumKey !== b.albumKey || !a.track || !b.track) return false;
    const da = a.disc || 1, db = b.disc || 1;
    return (db === da && b.track === a.track + 1) || (db === da + 1 && b.track === 1);
  }
  // style et durée : réglage de la playlist, sinon réglages généraux
  // opt.general : ignorer le réglage de la playlist ; opt.playlist : comme dans une playlist
  function transitionFor(a, b, opt = {}) {
    const o = opt.general ? null : plOverride(a, b);
    if (o) return { style: o.style, dur: +o.dur || 0, at: +o.at || 0, in: +o.in || 0, custom: true };
    if (S.cfg.albumKeep !== false && sameAlbumNext(a, b)) return null;
    const x = xfade();
    const bm = opt.playlist ? S.cfg.beatMix === "all" || (S.cfg.beatMix || "playlists") === "playlists" : beatMode();
    if (x > 0) return { style: bm ? "mix" : "fade", dur: x };
    if (S.cfg.smartMix) return { style: "cut", dur: 0 };
    return null;
  }
  // rapport de tempo pour aligner B sur A (B joue un peu plus vite ou plus lentement, sans changer la hauteur)
  function tempoRatio(aA, aB) {
    if (!aA || !aB || !(aA.bpm > 0) || !(aB.bpm > 0)) return 0;
    let best = 0, bestErr = 9;
    for (const k of [0.5, 1, 2]) {
      const r = (aA.bpm * k) / aB.bpm;
      const e = Math.abs(Math.log(r));
      if (e < bestErr) { best = r; bestErr = e; }
    }
    return Math.abs(best - 1) <= 0.08 ? best : 0;
  }
  const beatable = (aA, aB) => !!(aA && aB && aA.beatConf >= 0.25 && aB.beatConf >= 0.25 && tempoRatio(aA, aB));

  // plan de la transition entre la piste en cours et la suivante
  function planFor(a, b, durA, opt = {}) {
    const tr = opt.tr || transitionFor(a, b);
    if (!tr) return null;
    const aA = analysis(a), aB = analysis(b);
    const smart = S.cfg.smartMix !== false;
    const endA = Math.max(1, smart && aA ? Math.min(aA.end, durA) : durA);
    const startB = smart && aB ? aB.start : 0;
    const minA = Math.max(1, (aA ? aA.start : 0) + 2);
    const durB = b.dur || (aB ? aB.dur : 0) || 60;
    const p = { a, b, style: tr.style, custom: !!tr.custom, endA, startB, rate: 1, fadeInAt: 0, fadeOutAt: 0 };
    if (tr.at > 0) return manualPlan(p, tr, aA, aB, durA, durB);
    if (tr.style === "cut") {
      if (!smart || (!aA && !aB)) return opt.tr ? Object.assign(p, { tA: durA, endA: durA, inDur: 0, outDur: 0 }) : null;
      return Object.assign(p, { tA: endA, inDur: 0, outDur: 0 });
    }
    if (tr.style === "mix" && beatable(aA, aB)) {
      const r = tempoRatio(aA, aB);
      const pA = 60 / aA.bpm;
      const X = Math.min(XF_MAX, tr.dur || MIX_DEFAULT);
      const nb = Math.max(4, Math.round(X / pA / 4) * 4);
      let ov = nb * pA;
      while (ov > XF_MAX + 0.5 && ov > 4 * pA) ov -= 4 * pA;
      ov = Math.min(ov, (durB - startB) / 2, (endA - minA));
      if (ov >= 2 * pA) {
        const mixEnd = aA.end ? Math.min(aA.end, durA) : endA;
        let tA = aA.beatOut + Math.floor((mixEnd - ov - aA.beatOut) / pA) * pA;
        if (tA >= minA) {
          const pB = 60 / aB.bpm;
          const tB = aB.beatIn - Math.floor(Math.max(0, aB.beatIn - (aB.start || 0)) / pB) * pB;
          return Object.assign(p, { style: "mix", tA, startB: Math.max(0, tB), rate: r, ov, endA: tA + ov,
            inDur: ov / 2, outDur: ov / 2, fadeOutAt: ov / 2, beatA: pA });
        }
      }
    }
    // fondu (et repli du mix quand les tempos ne vont pas ensemble)
    let X = Math.min(XF_MAX, tr.dur || (tr.style === "mix" ? MIX_DEFAULT : FADE_DEFAULT));
    X = Math.min(X, (endA - minA), (durB - startB) / 2);
    if (X < 0.3) return Object.assign(p, { style: smart && (aA || aB) ? "cut" : "fade", tA: endA, inDur: 0, outDur: 0 });
    let tA = endA - X;
    // la piste finit déjà par un fondu : la suivante commence pendant ce fondu (12 s au plus)
    if (smart && aA && aA.fadeOut < tA - 0.5) tA = Math.max(aA.fadeOut, endA - XF_MAX, minA);
    return Object.assign(p, { style: "fade", tA, inDur: X, outDur: endA - tA, wanted: tr.style });
  }

  // transition placée à la main dans l'éditeur de mix : on suit exactement le réglage
  function manualPlan(p, tr, aA, aB, durA, durB) {
    const tA = Math.max(0.5, Math.min(tr.at, durA - 0.05));
    const startB = Math.max(0, Math.min(+tr.in || 0, durB - 1));
    Object.assign(p, { tA, startB, manual: true });
    if (tr.style === "cut") return Object.assign(p, { endA: tA + 0.08, inDur: 0.03, outDur: 0.08 });
    const r = tr.style === "mix" ? tempoRatio(aA, aB) || 1 : 1;
    const X = Math.max(0.3, Math.min(XF_MANUAL, +tr.dur || FADE_DEFAULT, durA - tA, (durB - startB) / r / 2));
    if (tr.style === "mix") return Object.assign(p, { rate: r, ov: X, endA: tA + X, inDur: X / 2, outDur: X / 2, fadeOutAt: X / 2, beatA: aA && aA.bpm > 0 ? 60 / aA.bpm : 0.5 });
    return Object.assign(p, { style: "fade", endA: tA + X, inDur: X, outDur: X });
  }

  function compute() {
    M.plan = null;
    const a = cur();
    if (!a || S.repeat === "one" || !P.ctx) return;
    const n = nextPos(false);
    if (n < 0 || (n === 0 && S.shuffle)) return;
    const b = S.queue[S.order[n]];
    if (!b || b.id === a.id) return;
    const el = P.el();
    if (el.dataset.id !== a.id) return;
    const durA = isFinite(el.duration) && el.duration > 0 ? el.duration : a.dur;
    if (!durA || durA < 4) return;
    const p = planFor(a, b, durA);
    if (!p) return;
    p.n = n;
    M.plan = p;
  }

  /* ------------------------------------------------------------ Courbes */
  const CURVE = 64;
  function curve(from, to) {
    const c = new Float32Array(CURVE);
    for (let i = 0; i < CURVE; i++) {
      const x = i / (CURVE - 1);
      // puissance constante : sin / cos
      c[i] = from < to ? Math.sin((x * Math.PI) / 2) : Math.cos((x * Math.PI) / 2);
    }
    return c;
  }
  function setNow(param, v) {
    const t = P.ctx.currentTime;
    try { param.cancelScheduledValues(t); param.setValueAtTime(v, t); } catch (e) { try { param.value = v; } catch (e2) {} }
  }
  // rampe en puissance constante, en petits segments linéaires : aucun risque de chevauchement
  // d'automatisations (setValueCurveAtTime refuse certains enchaînements selon le navigateur)
  function ramp(param, from, to, at, dur) {
    const t = P.ctx.currentTime, t0 = t + Math.max(0, at);
    try {
      param.cancelScheduledValues(t);
      param.setValueAtTime(param.value, t);
      param.setValueAtTime(from, t0);
      if (dur <= 0.02) { param.setValueAtTime(to, t0 + 0.005); return; }
      const c = curve(from, to), n = 24;
      for (let i = 1; i <= n; i++) param.linearRampToValueAtTime(c[Math.round((i / n) * (CURVE - 1))], t0 + (i / n) * dur);
    } catch (e) {
      try { param.cancelScheduledValues(t); param.value = to; } catch (e2) {}
    }
  }
  function bass(k, db, at, dur) {
    const f = P.lows && P.lows[k];
    if (!f) return;
    const t = P.ctx.currentTime;
    f.gain.cancelScheduledValues(t);
    f.gain.setValueAtTime(f.gain.value, t);
    if (at > 0) f.gain.setValueAtTime(f.gain.value, t + at);
    f.gain.linearRampToValueAtTime(db, t + at + Math.max(0.02, dur));
  }
  function resetEl(k) {
    if (!P.ctx) return;
    if (P.fades && P.fades[k]) setNow(P.fades[k].gain, 1);
    if (P.lows && P.lows[k]) setNow(P.lows[k].gain, 0);
    P.els[k].playbackRate = 1;
  }

  /* ------------------------------------------------------------ Déroulement */
  // préparer la piste suivante quelques secondes avant : position de départ, tempo, volume à zéro
  function arm(p) {
    const B = P.other();
    if (B.dataset.id !== p.b.id || B.readyState < 1) { P.preloadNext(true); return; }
    p.armed = true;
    const k = 1 - P.i;
    B.preservesPitch = true;
    B.playbackRate = 1;
    if (Math.abs(B.currentTime - p.startB) > 0.05) B.currentTime = p.startB;
    if (P.fades && P.fades[k]) setNow(P.fades[k].gain, p.inDur > 0 ? 0 : 1);
  }
  function fire(p) {
    M.fireT = 0;
    if (M.act || M.plan !== p) return;
    const A = P.el(), B = P.other();
    const ka = P.i, kb = 1 - P.i;
    if (A.dataset.id !== p.a.id || B.dataset.id !== p.b.id || B.readyState < 2 || A.paused) { p.failed = true; return; }
    const late = Math.max(0, A.currentTime - p.tA);
    const n = nextPos(false);
    if (n !== p.n) { compute(); return; }
    // départ de B
    B.preservesPitch = true;
    B.playbackRate = p.rate;
    const want = p.startB + late * p.rate;
    if (Math.abs(B.currentTime - want) > 0.04) B.currentTime = want;
    const outDur = Math.max(0, p.outDur - late);
    if (p.inDur > 0) ramp(P.fades[kb].gain, 0, 1, 0, Math.max(0.05, p.inDur - late)); else setNow(P.fades[kb].gain, 1);
    if (p.style === "mix") {
      // échange des graves au milieu du mix (comme un DJ) : pas deux grosses caisses à la fois
      const mid = Math.max(0, p.ov / 2 - late), beat = p.beatA || 0.5;
      bass(kb, -26, 0, 0.02);
      bass(kb, 0, mid, beat);
      bass(ka, -26, mid, beat);
      ramp(P.fades[ka].gain, 1, 0, mid, Math.max(0.05, p.ov / 2));
    } else if (outDur > 0) {
      ramp(P.fades[ka].gain, 1, 0, 0, outDur);
    }
    P.i = kb;
    S.pos = n;
    const until = performance.now() + (p.style === "mix" ? Math.max(0, p.ov - late) : outDur) * 1000 + 60;
    M.act = { p, A, ka, kb, until, t0: performance.now(), late };
    M.plan = null;
    if (outDur <= 0 && p.style !== "mix") finishOut();
    B.play().catch(() => {});
    onTrackChange(p.b);
    afterQueueChange();
  }
  // fin de la piste qui sort : on l'arrête et on remet son lecteur à zéro
  function finishOut() {
    const a = M.act;
    if (!a) return;
    M.act = null;
    a.A.pause();
    resetEl(a.ka);
    if (a.p.rate !== 1) M.glide = { el: a.p.rate ? P.els[a.kb] : null, from: P.els[a.kb].playbackRate, t0: performance.now(), dur: 8000 };
    P.preloadNext();
    compute();
  }
  // tout arrêter (pause, saut, autre piste) : la piste qui sort s'arrête, la nouvelle reprend un son normal
  function abort() {
    clearTimeout(M.fireT); M.fireT = 0;
    if (M.act) {
      const a = M.act;
      M.act = null;
      a.A.pause();
      resetEl(a.ka);
      resetEl(a.kb);
      P.preloadNext();
    }
    if (M.glide) { M.glide.el && (M.glide.el.playbackRate = 1); M.glide = null; }
    if (M.plan && M.plan.armed) { resetEl(1 - P.i); M.plan.armed = false; }
  }
  const busy = (el) => !!(M.act && M.act.A === el);

  function tick() {
    if (!P.ctx || !P.fades) return;
    const now = performance.now();
    const a = M.act;
    if (a) {
      const B = a.p.b && P.el();
      // calage : la nouvelle piste suit la position attendue d'après l'ancienne
      if (a.p.style === "mix" && !a.A.paused && B && !B.paused) {
        const exp = a.p.startB + (a.A.currentTime - a.p.tA) * a.p.rate;
        const err = (B.currentTime - exp) / a.p.rate; // secondes réelles (positif : B en avance)
        let r = a.p.rate;
        if (Math.abs(err) > 0.006) r = a.p.rate * (1 - Math.max(-0.03, Math.min(0.03, err * 1.2)));
        if (Math.abs(B.playbackRate - r) > 0.0005) B.playbackRate = r;
      }
      if (now >= a.until || a.A.ended) finishOut();
    }
    if (M.glide) {
      const g = M.glide, x = Math.min(1, (now - g.t0) / g.dur);
      if (g.el) g.el.playbackRate = g.from + (1 - g.from) * (x * x * (3 - 2 * x));
      if (x >= 1) { if (g.el) g.el.playbackRate = 1; M.glide = null; }
    }
    const p = M.plan;
    if (!p || M.act || !P.playing || p.failed) return;
    const A = P.el();
    if (A.dataset.id !== p.a.id) { compute(); return; }
    const t = A.currentTime;
    if (!p.armed && t >= p.tA - 4) arm(p);
    if (p.armed && !M.fireT && t >= p.tA - 0.25 && t < p.endA + 1) {
      const wait = Math.max(0, (p.tA - t) / (A.playbackRate || 1)) * 1000;
      M.fireT = setTimeout(() => fire(p), wait);
    }
  }
  setInterval(tick, 50);

  /* ------------------------------------------------------------ Liens avec le lecteur */
  function onTrack(t) {
    if (!t) return;
    request([t, ...S.order.slice(S.pos + 1, S.pos + 4).map((i) => S.queue[i])]);
    compute();
    const el = P.el();
    if (!(isFinite(el.duration) && el.duration > 0)) el.addEventListener("loadedmetadata", compute, { once: true });
  }
  function onQueue() {
    if (M.act) return;
    if (M.plan && M.plan.armed) { resetEl(1 - P.i); }
    const c = cur();
    if (c) onTrack(c);
  }
  // la piste suivante doit être préchargée dès qu'une transition est prévue
  const wantsPreload = () => needed() && !!P.ctx;
  // qualité : texte du volume égal pour la ligne d'informations
  function levelLabel(t) {
    const g = levelGain(t);
    return g == null ? "" : `Volume égal ${nf(20 * Math.log10(g), 1).replace("-", "−")} dB`;
  }
  function setSettings() { compute(); const c = cur(); if (c) request([c, ...S.order.slice(S.pos + 1, S.pos + 3).map((i) => S.queue[i])]); P.applyRG(); }

  /* ------------------------------------------------------------ Tonalité */
  const KEY_FR = ["Do", "Do♯", "Ré", "Mi♭", "Mi", "Fa", "Fa♯", "Sol", "La♭", "La", "Si♭", "Si"];
  const KEY_ES = ["Do", "Do♯", "Re", "Mi♭", "Mi", "Fa", "Fa♯", "Sol", "La♭", "La", "Si♭", "Si"];
  const KEY_EN = ["C", "C♯", "D", "E♭", "E", "F", "F♯", "G", "A♭", "A", "B♭", "B"];
  const hasKey = (a) => !!(a && a.key >= 0 && a.key < 24 && a.keyConf > 0);
  // code Camelot (roue des DJ) : 8B = Do majeur, 8A = La mineur
  function camelot(k) {
    const pc = k % 12, major = k < 12;
    const n = ((((major ? pc : (pc + 3) % 12) * 7) % 12) + 7) % 12 + 1;
    return n + (major ? "B" : "A");
  }
  function keyText(a) {
    if (!hasKey(a)) return "";
    const pc = a.key % 12, minor = a.key >= 12, l = window.I18N && I18N.lang ? I18N.lang() : "fr";
    let name;
    if (l === "en") name = `${KEY_EN[pc]} ${minor ? "minor" : "major"}`;
    else if (l === "es") name = `${KEY_ES[pc]} ${minor ? "menor" : "mayor"}`;
    else if (l === "zh") name = `${KEY_EN[pc]} ${minor ? "小调" : "大调"}`;
    else name = `${KEY_FR[pc]} ${minor ? "mineur" : "majeur"}`;
    return `${name} (${camelot(a.key)})`;
  }
  // tonalités voisines sur la roue : même numéro, ±1, ou relative (A/B)
  function keysMatch(aA, aB) {
    if (!hasKey(aA) || !hasKey(aB)) return null;
    const ca = camelot(aA.key), cb = camelot(aB.key);
    const na = parseInt(ca, 10), nb = parseInt(cb, 10), d = Math.min((na - nb + 12) % 12, (nb - na + 12) % 12);
    return na === nb || (d === 1 && ca.slice(-1) === cb.slice(-1));
  }

  return { analysis, analyse, keyText, keysMatch, camelot, request, onReady, levelGain, levelLabel, planFor, transitionFor, tempoRatio, beatable, key, compute,
    abort, busy, onTrack, onQueue, wantsPreload, setSettings, sameAlbumNext, get plan() { return M.plan; }, get act() { return M.act; } };
})();

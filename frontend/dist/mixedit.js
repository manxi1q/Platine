"use strict";
/* Platine — éditeur de mix (comme celui de Spotify) : les formes d'onde de la fin d'une chanson et du
   début de la suivante, l'une sous l'autre. On glisse la suivante pour choisir où elle entre, on tire
   la poignée de fin pour la durée du chevauchement et la poignée d'entrée pour le point de départ.
   Les formes d'onde viennent de l'analyse que Platine garde dans ses données : rien n'est écrit dans
   les fichiers de musique. */
window.MixEdit = (() => {
  const waves = new Map(); // identifiant -> Uint8Array (40 points par seconde)
  const WAVE_RATE = 40;

  async function wave(t) {
    if (waves.has(t.id)) return waves.get(t.id);
    try {
      const b64 = await api().TrackWaveform(t.id);
      const bin = atob(b64 || "");
      const w = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) w[i] = bin.charCodeAt(i);
      waves.set(t.id, w);
      return w;
    } catch (e) { return null; }
  }

  // temps en m:ss (ou m:ss,d pour les petites valeurs)
  const mmss = (s, dec) => {
    s = Math.max(0, s);
    const m = Math.floor(s / 60), r = s - m * 60;
    const sec = dec ? nf(r, 1).replace(/^(\d)([.,])/, "0$1$2") : String(Math.floor(r)).padStart(2, "0");
    return `${m}:${dec && r < 10 && !/^0/.test(sec) ? "0" + sec : sec}`;
  };

  /* el : conteneur ; o : { A, B, aA, aB, st, onChange }
     st : { style: auto|fade|mix|cut, dur, at, in } — at > 0 : placé à la main */
  function mount(el, o) {
    const { A, B } = o;
    let aA = o.aA, aB = o.aB, wA = null, wB = null;
    const st = o.st;
    el.innerHTML = `<div class="mxe">
        <canvas class="mxe-cv" tabindex="0" aria-label="Formes d'onde de la transition"></canvas>
        <div class="mxe-load">Chargement des formes d'onde…</div>
      </div>
      <div class="mxe-info"><span class="mxe-read"></span><button class="btn btn-sm mxe-reset" hidden>Placement automatique</button></div>`;
    const cv = el.querySelector(".mxe-cv"), read = el.querySelector(".mxe-read"), reset = el.querySelector(".mxe-reset");
    const durA = () => A.dur || (aA ? aA.dur : 0) || (wA ? wA.length / WAVE_RATE : 0);
    const durB = () => B.dur || (aB ? aB.dur : 0) || (wB ? wB.length / WAVE_RATE : 0);
    let view = null; // [v0, v1] en secondes de la piste A
    let drag = null, hover = "", raf = 0, alive = true;

    // plan affiché : ce que Platine fera vraiment
    function plan() {
      const dA = durA();
      if (!dA) return null;
      let tr;
      if (st.style === "auto") tr = Mix.transitionFor(A, B, { general: true, playlist: true });
      else tr = { style: st.style, dur: st.dur, at: st.at, in: st.in };
      const p = tr ? Mix.planFor(A, B, dA, { tr }) : null;
      if (p) {
        const X = p.style === "mix" ? p.ov : p.style === "fade" ? p.inDur : 0;
        return { style: p.style, tA: p.tA, startB: p.startB, rate: p.rate || 1, X, outDur: p.style === "mix" ? p.ov / 2 : p.outDur || 0,
          outAt: p.style === "mix" ? p.tA + p.ov / 2 : p.tA + Math.max(0, (p.endA - p.tA) - (p.outDur || 0)), endA: p.endA, manual: !!p.manual };
      }
      return { style: "none", tA: dA, startB: 0, rate: 1, X: 0, outDur: 0, outAt: dA, endA: dA, manual: false };
    }
    const beatOK = () => !!(aA && aB && Mix.beatable(aA, aB));
    const snapOn = (e) => !(e && e.altKey) && (st.style === "mix" || (st.style === "auto" && plan() && plan().style === "mix")) && beatOK();

    function fitView(p) {
      const dA = durA();
      const v0 = Math.max(-1, p.tA - 12), v1 = Math.min(dA + Math.max(20, (durB() - p.startB) / p.rate), Math.max(p.endA, p.tA + 4) + 12);
      view = [v0, Math.max(v0 + 12, v1)];
    }

    /* ---------------------------------------------------------- dessin */
    const css = (n, d) => (getComputedStyle(document.documentElement).getPropertyValue(n) || "").trim() || d;
    function size() {
      const r = window.devicePixelRatio || 1;
      const w = Math.max(320, Math.round(cv.clientWidth || 760)), h = Math.max(120, Math.round(cv.clientHeight || 196));
      if (cv.width !== Math.round(w * r) || cv.height !== Math.round(h * r)) { cv.width = Math.round(w * r); cv.height = Math.round(h * r); }
      return { w, h, r };
    }
    const LANE = (h) => ({ ruler: 18, aTop: 22, aH: (h - 30) / 2, bTop: 26 + (h - 30) / 2, bH: (h - 30) / 2 });

    function bars(g, w8, t0, t1, x, y, h, color, from, rate, cut0, cut1, dimColor) {
      // w8 : forme d'onde ; t0..t1 : temps (piste A) visibles ; from/rate : temps de la piste dessinée = from + (T - t0Ref) * rate
      const [v0, v1] = view, W = x.w;
      const px = W / (v1 - v0);
      const step = Math.max(2, Math.round(px / WAVE_RATE * 3) / 3 > 3 ? 3 : 2);
      const mid = y + h / 2;
      for (let X = Math.max(0, Math.floor((t0 - v0) * px)); X < Math.min(W, (t1 - v0) * px); X += step) {
        const T = v0 + X / px;
        const tt = from(T);
        const i = Math.floor(tt * WAVE_RATE), j = Math.max(i + 1, Math.floor(from(T + step / px) * WAVE_RATE));
        if (i < 0 || i >= w8.length) continue;
        let m = 0;
        for (let k = i; k < Math.min(j, w8.length); k++) if (w8[k] > m) m = w8[k];
        const a = Math.max(1, (m / 255) * (h / 2 - 3));
        g.fillStyle = T < cut0 || T > cut1 ? dimColor : color;
        g.fillRect(X, mid - a, Math.max(1, step - 1), a * 2);
      }
    }

    function draw() {
      if (!alive) return;
      const { w, h, r } = size();
      const g = cv.getContext("2d");
      if (!g) return;
      g.setTransform(r, 0, 0, r, 0, 0);
      g.clearRect(0, 0, w, h);
      const p = plan();
      if (!p || !wA || !wB) return;
      if (!view) fitView(p);
      const [v0, v1] = view, px = w / (v1 - v0), X = (T) => (T - v0) * px;
      const L = LANE(h);
      const text = css("--text", "#f1f1f3"), text3 = css("--text-3", "rgba(241,241,243,.48)"), acc = css("--accent", "#4f8cff");
      const surf = css("--surface-2", "rgba(255,255,255,.06)");
      const fg = "rgba(128,128,140,.85)", dim = "rgba(128,128,140,.25)";
      // fonds des pistes
      g.fillStyle = surf;
      g.fillRect(0, L.aTop, w, L.aH);
      g.fillRect(0, L.bTop, w, L.bH);
      // règle
      g.fillStyle = text3; g.strokeStyle = text3; g.font = "10.5px system-ui, sans-serif"; g.textBaseline = "top";
      const span = v1 - v0, stepT = span > 90 ? 20 : span > 45 ? 10 : span > 20 ? 5 : 2;
      for (let T = Math.ceil(v0 / stepT) * stepT; T <= v1; T += stepT) {
        if (T < 0) continue;
        g.fillRect(X(T), 12, 1, 5);
        g.fillText(mmss(T), X(T) + 3, 2);
      }
      // zone de chevauchement
      const dA = durA(), dB = durB();
      const bT = (T) => p.startB + (T - p.tA) * p.rate; // temps de B au temps T de A
      const tOfB = (b) => p.tA + (b - p.startB) / p.rate;
      if (p.endA > p.tA) {
        g.fillStyle = hexA(acc, 0.14);
        g.fillRect(X(p.tA), L.aTop, X(p.endA) - X(p.tA), L.bTop + L.bH - L.aTop);
      }
      // formes d'onde
      bars(g, wA, Math.max(v0, 0), Math.min(v1, dA), { w }, L.aTop, L.aH, fg, (T) => T, 1, -1, p.endA, dim);
      bars(g, wB, Math.max(v0, tOfB(0)), Math.min(v1, tOfB(dB)), { w }, L.bTop, L.bH, fg, bT, p.rate, p.tA, 1e9, dim);
      // temps (mix)
      if (p.style === "mix" && beatOK()) {
        const pA = 60 / aA.bpm;
        g.fillStyle = hexA(acc, 0.55);
        for (let T = aA.beatOut + Math.ceil((v0 - aA.beatOut) / pA) * pA; T <= Math.min(v1, dA); T += pA) if (T >= 0) g.fillRect(X(T), L.aTop + L.aH - 5, 1, 5);
        const pB = 60 / aB.bpm;
        for (let b = aB.beatIn + Math.ceil((bT(v0) - aB.beatIn) / pB) * pB; tOfB(b) <= v1; b += pB) if (b >= 0 && b <= dB) g.fillRect(X(tOfB(b)), L.bTop + L.bH - 5, 1, 5);
      }
      // courbes de volume
      g.lineWidth = 2; g.strokeStyle = acc; g.lineJoin = "round";
      const env = (top, hh, f) => {
        g.beginPath();
        for (let x = 0; x <= w; x += 3) {
          const v = f(v0 + x / px);
          if (v == null) continue;
          const y = top + 3 + (1 - v) * (hh - 6);
          g.lineTo(x, y);
        }
        g.stroke();
      };
      env(L.aTop, L.aH, (T) => {
        if (T < 0 || T > dA) return null;
        if (T <= p.outAt) return 1;
        if (p.outDur <= 0 || T >= p.outAt + p.outDur) return 0;
        return Math.cos(((T - p.outAt) / p.outDur) * Math.PI / 2);
      });
      env(L.bTop, L.bH, (T) => {
        const b = bT(T);
        if (b < 0 || b > dB) return null;
        if (T < p.tA) return 0;
        const inDur = p.style === "mix" ? p.X / 2 : p.X;
        if (inDur <= 0 || T >= p.tA + inDur) return 1;
        return Math.sin(((T - p.tA) / inDur) * Math.PI / 2);
      });
      // poignées : entrée de B, fin du chevauchement
      const handle = (T, top, bottom, on) => {
        const x = Math.round(X(T)) + 0.5;
        g.strokeStyle = on ? text : acc; g.lineWidth = on ? 2 : 1.5;
        g.beginPath(); g.moveTo(x, top); g.lineTo(x, bottom); g.stroke();
        g.fillStyle = on ? text : acc;
        g.beginPath(); g.roundRect ? g.roundRect(x - 5, bottom - 14, 10, 14, 3) : g.rect(x - 5, bottom - 14, 10, 14); g.fill();
      };
      handle(p.tA, L.aTop, L.bTop + L.bH, hover === "in" || (drag && drag.kind === "in"));
      if (p.style !== "cut" && p.style !== "none" && p.endA > p.tA + 0.05) handle(p.endA, L.aTop, L.bTop + L.bH, hover === "end" || (drag && drag.kind === "end"));
      // titres
      g.font = "600 11.5px system-ui, sans-serif"; g.fillStyle = text; g.textBaseline = "top";
      const lab = (s, x, y) => { const t = s.length > 42 ? s.slice(0, 41) + "…" : s; g.fillText(t, Math.max(6, x), y); };
      lab(A.title || "", X(Math.max(v0, 0)) + 6, L.aTop + 5);
      lab(B.title || "", X(Math.max(v0, tOfB(0))) + 6, L.bTop + 5);
      // tempo et tonalité sous chaque titre
      g.font = "500 10.5px system-ui, sans-serif"; g.fillStyle = text3;
      const meta = (a) => [MixEdit.bpm(a), Mix.keyText(a)].filter(Boolean).join(" · ");
      const mA = meta(aA), mB = meta(aB);
      if (mA) g.fillText(mA, Math.max(6, X(Math.max(v0, 0)) + 6), L.aTop + 20);
      if (mB) g.fillText(mB, Math.max(6, X(Math.max(v0, tOfB(0))) + 6), L.bTop + 20);
      // tête de lecture pendant l'écoute
      const ph = playhead(p);
      if (ph != null && ph >= v0 && ph <= v1) {
        g.fillStyle = text;
        g.fillRect(Math.round(X(ph)), L.aTop - 4, 2, L.bTop + L.bH - L.aTop + 4);
      }
      readout(p);
    }
    function hexA(c, a) {
      const m = /^#?([0-9a-f]{6})$/i.exec(c);
      if (m) { const n = parseInt(m[1], 16); return `rgba(${n >> 16},${(n >> 8) & 255},${n & 255},${a})`; }
      const hs = /^hsla?\(\s*([^/)]+?)\s*(?:\/\s*[^)]*)?\)$/.exec(c);
      if (hs) return `hsl(${hs[1].replace(/,\s*[\d.]+%?\s*$/, (x) => (hs[1].split(",").length > 3 ? "" : x))} / ${a})`.replace(/^hsl\(([^,]+),([^,]+),([^,/]+?)\s*\/ /, "hsla($1,$2,$3, ").replace(/hsla\((.*) \/ ([\d.]+)\)/, "hsla($1, $2)");
      const r = /rgba?\(([^)]+)\)/.exec(c);
      if (r) { const v = r[1].split(",").slice(0, 3).join(","); return `rgba(${v},${a})`; }
      return c;
    }
    // position d'écoute (si l'écoute de cette transition est en cours)
    function playhead(p) {
      if (!S.queue || S.queue.length !== 2 || S.queue[0].id !== A.id || S.queue[1].id !== B.id || !P.playing) return null;
      const el = P.el(), c = cur();
      if (!c) return null;
      if (c.id === A.id) return el.currentTime;
      if (c.id === B.id) return p.tA + (el.currentTime - p.startB) / (p.rate || 1);
      return null;
    }
    function readout(p) {
      const parts = [];
      if (p.style === "none") parts.push("Pas de transition : les chansons s'enchaînent");
      else {
        parts.push(`Entrée à ${mmss(p.tA, true)}`);
        if (p.X > 0) parts.push(`Chevauchement ${nf(p.X, 1)} s`);
        if (p.startB > 0.05) parts.push(`La suivante part de ${mmss(p.startB, true)}`);
      }
      const s = parts.join(" · ");
      if (read.dataset.s !== s) { read.dataset.s = s; read.textContent = s; }
      reset.hidden = !(st.at > 0);
    }

    /* ---------------------------------------------------------- souris */
    function hit(e) {
      const p = plan();
      if (!p || !view) return { kind: "", p };
      const rc = cv.getBoundingClientRect(), w = rc.width || 760, h = rc.height || 196;
      const x = e.clientX - rc.left, y = e.clientY - rc.top;
      const px = w / (view[1] - view[0]), X = (T) => (T - view[0]) * px;
      const L = LANE(h);
      if (Math.abs(x - X(p.tA)) < 8) return { kind: "in", p, x, px };
      if (p.style !== "cut" && p.style !== "none" && Math.abs(x - X(p.endA)) < 8) return { kind: "end", p, x, px };
      if (y >= L.bTop) return { kind: "move", p, x, px };
      return { kind: "pan", p, x, px };
    }
    // passer au placement manuel, depuis ce que l'on voit
    function toManual(p) {
      if (st.at > 0) return;
      // en automatique sans fondu, glisser la suivante veut dire la faire chevaucher : fondu ou mix
      if (st.style === "auto") st.style = p.style === "none" || p.style === "cut" ? (beatOK() ? "mix" : "fade") : p.style;
      st.at = p.tA;
      st.in = p.startB;
      if (p.X > 0) st.dur = Math.round(p.X * 10) / 10;
      else if (!(st.dur > 0)) st.dur = 8;
    }
    function snapEntry(tA, startB, rate) {
      // aligne un temps de B sur un temps de A
      const pA = 60 / aA.bpm, d = (aB.beatIn - startB) / rate;
      return Math.round((tA + d - aA.beatOut) / pA) * pA + aA.beatOut - d;
    }
    cv.addEventListener("pointerdown", (e) => {
      const hh = hit(e);
      if (!hh.kind) return;
      e.preventDefault();
      cv.setPointerCapture && cv.setPointerCapture(e.pointerId);
      if (hh.kind !== "pan") toManual(hh.p);
      drag = { kind: hh.kind, x0: hh.x, px: hh.px, at: st.at, in: st.in, dur: st.dur, view: view.slice(), rate: hh.p.rate || 1 };
      draw();
    });
    cv.addEventListener("pointermove", (e) => {
      if (!drag) {
        const k = hit(e).kind;
        const h2 = k === "in" || k === "end" ? k : "";
        cv.style.cursor = k === "in" || k === "end" ? "ew-resize" : k === "move" ? "grab" : k === "pan" ? "default" : "";
        if (h2 !== hover) { hover = h2; draw(); }
        return;
      }
      const rc = cv.getBoundingClientRect();
      const dT = (e.clientX - rc.left - drag.x0) / drag.px;
      const dA = durA(), dB = durB(), snap = snapOn(e);
      if (drag.kind === "pan") {
        const span = drag.view[1] - drag.view[0];
        let v0 = Math.max(-2, Math.min(dA + 10 - span, drag.view[0] - dT));
        view = [v0, v0 + span];
      } else if (drag.kind === "move") {
        let at = drag.at + dT;
        if (snap) at = snapEntry(at, st.in, drag.rate);
        st.at = Math.max(0.5, Math.min(dA - 0.1, at));
      } else if (drag.kind === "in") {
        // la suivante reste en place : on choisit le moment où elle entre
        let inB = drag.in + dT * drag.rate;
        if (snap) { const pB = 60 / aB.bpm; inB = aB.beatIn + Math.round((inB - aB.beatIn) / pB) * pB; }
        inB = Math.max(0, Math.min(dB - 2, inB));
        const at = drag.at + (inB - drag.in) / drag.rate;
        if (at >= 0.5 && at <= dA - 0.1) { st.in = inB; st.at = at; }
      } else if (drag.kind === "end") {
        let x = drag.dur + dT;
        if (snap) { const pA = 60 / aA.bpm; x = Math.max(1, Math.round(x / pA)) * pA; }
        st.dur = Math.round(Math.max(0.5, Math.min(30, dA - st.at, x)) * 100) / 100;
      }
      draw();
    });
    const end = () => { if (!drag) return; const k = drag.kind; drag = null; draw(); if (k !== "pan") o.onChange && o.onChange(); };
    cv.addEventListener("pointerup", end);
    cv.addEventListener("pointercancel", end);
    cv.addEventListener("wheel", (e) => {
      if (!view) return;
      e.preventDefault();
      const span = view[1] - view[0], dA = durA();
      if (e.ctrlKey || e.metaKey) {
        const rc = cv.getBoundingClientRect(), f = (e.clientX - rc.left) / (rc.width || 760);
        const T = view[0] + f * span, ns = Math.max(8, Math.min(240, span * Math.exp(e.deltaY * 0.002)));
        view = [T - f * ns, T - f * ns + ns];
      } else {
        const d = ((Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY) / (rc0().width || 760)) * span;
        const v0 = Math.max(-2, Math.min(dA + 10 - span, view[0] + d));
        view = [v0, v0 + span];
      }
      draw();
    }, { passive: false });
    const rc0 = () => cv.getBoundingClientRect();
    // clavier : flèches = déplacer l'entrée (Maj : la durée), d'un temps en mix, sinon d'un dixième de seconde
    cv.addEventListener("keydown", (e) => {
      const k = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
      if (!k) return;
      e.preventDefault(); e.stopPropagation();
      const p = plan();
      if (!p) return;
      toManual(p);
      const unit = snapOn() ? 60 / aA.bpm : 0.1;
      if (e.shiftKey) st.dur = Math.round(Math.max(0.5, Math.min(30, durA() - st.at, (st.dur || p.X || 0) + k * unit)) * 100) / 100;
      else st.at = Math.max(0.5, Math.min(durA() - 0.1, st.at + k * unit));
      draw();
      o.onChange && o.onChange();
    });
    reset.onclick = () => { st.at = 0; st.in = 0; view = null; draw(); o.onChange && o.onChange(); };

    function loop() {
      if (!alive) return;
      if (playhead(plan() || {}) != null) draw();
      raf = requestAnimationFrame(loop);
    }

    // chargement
    (async () => {
      [wA, wB] = await Promise.all([wave(A), wave(B)]);
      if (!alive) return;
      const ld = el.querySelector(".mxe-load");
      if (!wA || !wB) { if (ld) ld.textContent = "Formes d'onde indisponibles pour ces fichiers."; return; }
      if (ld) ld.remove();
      draw();
      raf = requestAnimationFrame(loop);
    })();
    const ro = window.ResizeObserver ? new ResizeObserver(() => draw()) : null;
    ro && ro.observe(cv);

    return {
      redraw() { draw(); },
      refit() { view = null; draw(); },
      setAnalyses(x, y) { aA = x; aB = y; draw(); },
      plan,
      destroy() { alive = false; cancelAnimationFrame(raf); ro && ro.disconnect(); },
    };
  }

  // tempo affiché : « ≈ » quand la grille de temps est peu fiable
  const bpm = (a) => (a && a.bpm > 0 ? `${a.beatConf >= 0.25 ? "" : "≈ "}${Math.round(a.bpm)} BPM` : "");
  return { mount, wave, bpm };
})();

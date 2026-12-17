"use strict";
/* Platine — section Playlists.
   Une playlist retient seulement le chemin des pistes, dans les données de Platine.
   Rien ici n'écrit dans les fichiers de musique ni dans leurs dossiers : on ne les modifie,
   ne les déplace, ne les renomme et ne les supprime jamais. */
window.Pl = (() => {
  const L = { list: [], cur: null, detail: null, booted: false, editing: null };
  const A = () => api();
  const A_ = A;
  const errMsg = (e) => (e && e.message ? e.message : String(e || ""));

  /* ------------------------------------------------------------ Fenêtre */
  let mres = null, mbuttons = [];
  function modal(title, body, buttons, onOpen) {
    $("#pl-modal-title").textContent = title;
    $("#pl-modal-body").innerHTML = body;
    const f = $("#pl-modal-foot");
    f.innerHTML = "";
    mbuttons = buttons;
    let focus = null;
    buttons.forEach((b) => {
      const el = document.createElement("button");
      el.className = "btn" + (b.primary ? " btn-primary" : "") + (b.danger ? " btn-danger" : "");
      el.textContent = b.label;
      el.onclick = () => press(b);
      f.appendChild(el);
      if (b.focus) focus = el;
    });
    hydrate($("#pl-modal"));
    $("#pl-modal").hidden = false;
    setTimeout(() => {
      const first = $("#pl-modal-body input, #pl-modal-body textarea");
      (focus || first || f.firstChild).focus();
      if (first && first.select) first.select();
    }, 30);
    if (onOpen) onOpen();
    return new Promise((r) => (mres = r));
  }
  async function press(b) {
    let v = b.value;
    if (b.run) { v = await b.run(); if (v === false) return; }
    closeModal(v);
  }
  function closeModal(v) { $("#pl-modal").hidden = true; L.editing = null; if (mres) { const r = mres; mres = null; r(v); } }
  $("#pl-modal").addEventListener("mousedown", (e) => { if (e.target.id === "pl-modal") closeModal(undefined); });
  $("#pl-modal").addEventListener("keydown", (e) => {
    if (e.key === "Escape") { e.preventDefault(); closeModal(undefined); }
    else if (e.key === "Enter" && !e.target.closest("textarea") && !e.target.closest("button")) {
      const p = mbuttons.find((b) => b.primary);
      if (p) { e.preventDefault(); press(p); }
    }
  });
  const modalOpen = () => !$("#pl-modal").hidden;

  /* ------------------------------------------------------------ Pochettes */
  // pochette choisie, sinon mosaïque des albums (2 × 2), sinon disque vide
  function coverHTML(p, size, extra = "") {
    if (p.cover) return `<div class="acover plcover ${extra}" style="background-image:url('${coverURL(p.cover, size)}')"></div>`;
    const m = p.mosaic || [];
    if (m.length >= 4) return `<div class="acover plcover mosaic ${extra}">${m.slice(0, 4).map((k) => `<span style="background-image:url('${coverURL(k, Math.ceil(size / 2))}')"></span>`).join("")}</div>`;
    if (m.length) return `<div class="acover plcover ${extra}" style="background-image:url('${coverURL(m[0], size)}')"></div>`;
    return `<div class="acover plcover none plnone ${extra}"><i data-icon="playlist"></i></div>`;
  }

  /* ------------------------------------------------------------ Données */
  async function load() {
    try { L.list = (await A().GetPlaylists()) || []; } catch (e) { L.list = []; }
    $("#cnt-pl").textContent = L.list.length || "";
  }
  async function loadDetail() {
    if (!L.cur) { L.detail = null; return; }
    try { L.detail = await A().GetPlaylist(L.cur); } catch (e) { L.detail = null; L.cur = null; }
  }
  async function refresh() {
    await load();
    if (S.view === "playlists") renderList();
    if (L.cur) { await loadDetail(); if (S.view === "playlist") L.detail ? renderDetail() : setView("playlists"); }
  }
  const refreshSoon = debounce(refresh, 120);
  const byId = (id) => L.list.find((p) => p.id === id);

  /* ------------------------------------------------------------ Liste des playlists */
  function renderList() {
    const q = query();
    const sort = $("#pl-sort").value;
    let ls = L.list.filter((p) => !q || norm(p.name + " " + p.description).includes(q));
    ls = [...ls].sort(sort === "name" ? (a, b) => a.name.localeCompare(b.name, I18N.locale(), { numeric: true }) : (a, b) => b.updated - a.updated);
    $("#pl-grid").innerHTML = ls.map((p) => `<div class="acard pcard" data-id="${esc(p.id)}">
      ${coverHTML(p, 360).replace("</div>", `<button class="aplay" title="Lire la playlist">${icon("play")}</button></div>`)}
      <h5 data-notr title="${esc(p.name)}">${esc(p.name)}</h5><div class="pmeta">${plural(p.count, "piste")}${p.dur ? " · " + fmtLong(p.dur) : ""}</div></div>`).join("");
    hydrate($("#pl-grid"));
    const n = L.list.length;
    $("#pl-sub").textContent = n ? `${plural(n, "playlist")}${q ? ` · ${plural(ls.length, "résultat")}` : ""}` : "";
    $("#pl-empty").hidden = n > 0;
    $("#pl-grid").hidden = n === 0;
  }
  $("#pl-sort").onchange = renderList;
  $("#pl-new").onclick = () => create([]);
  $("#pl-empty-new").onclick = () => create([]);
  $("#pl-grid").addEventListener("click", (e) => {
    const c = e.target.closest(".pcard");
    if (!c) return;
    if (e.target.closest(".aplay")) return play(c.dataset.id);
    open(c.dataset.id);
  });
  $("#pl-grid").addEventListener("contextmenu", (e) => {
    const c = e.target.closest(".pcard");
    if (!c) return;
    const id = c.dataset.id;
    contextMenu(e, [
      { icon: "play", label: "Lire la playlist", fn: () => play(id) },
      { icon: "shuffle", label: "Lire en aléatoire", fn: () => play(id, true) },
      { icon: "queue", label: "Ajouter à la file d'attente", fn: () => queueAll(id) },
      "-",
      { icon: "edit", label: "Modifier les infos…", fn: () => edit(id) },
      { icon: "copy", label: "Dupliquer", fn: () => duplicate(id) },
      "-",
      { icon: "trash", label: "Supprimer la playlist…", fn: () => remove(id) },
    ]);
  });

  /* ------------------------------------------------------------ Une playlist */
  async function open(id) {
    L.cur = id;
    await loadDetail();
    if (!L.detail) return toast("Cette playlist n'existe plus.", "err");
    setView("playlist");
    $("#pl-detail-scroll").scrollTop = 0;
  }
  const playable = (d) => d.tracks.filter((t, i) => !d.missing[i]);
  async function tracksOf(id) {
    const d = id === L.cur && L.detail ? L.detail : await A().GetPlaylist(id);
    return d ? playable(d) : [];
  }
  async function play(id, shuffle = false) {
    const d = id === L.cur && L.detail ? L.detail : await A().GetPlaylist(id);
    const ts = d ? playable(d) : [];
    if (!ts.length) return toast("Cette playlist est vide.", "err");
    playList(ts, shuffle ? Math.floor(Math.random() * ts.length) : 0, { shuffle, source: "playlist", plId: id, mix: mixOf(d) });
  }
  async function queueAll(id) { const ts = await tracksOf(id); if (ts.length) enqueue(ts); }

  function renderDetail() {
    const d = L.detail;
    if (!d) return;
    const n = d.tracks.length, miss = d.missing.filter(Boolean).length;
    $("#pl-hero").innerHTML = `
      <button class="plcover-btn" id="pl-cover" title="Changer la pochette">${coverHTML(d, 600)}<span class="plcover-edit">${icon("image")}</span></button>
      <div style="min-width:0">
        <button class="btn btn-sm back" id="pl-back"><i data-icon="back"></i>Retour</button>
        <div class="k">Playlist</div>
        <h2>${esc(d.name)}</h2>
        ${d.description ? `<p class="pl-desc" data-notr>${esc(d.description)}</p>` : ""}
        <div class="meta">${[plural(n, "piste"), d.dur ? fmtLong(d.dur) : "", miss ? plural(miss, "fichier introuvable", "fichiers introuvables") : ""].filter(Boolean).join(" · ")}</div>
        <div class="row-btns">
          <button class="btn btn-primary" id="pl-play"${n - miss ? "" : " disabled"}><i data-icon="play"></i>Lire</button>
          <button class="btn" id="pl-shuffle"${n - miss ? "" : " disabled"}><i data-icon="shuffle"></i>Aléatoire</button>
          <button class="btn" id="pl-queue"${n - miss ? "" : " disabled"}><i data-icon="queue"></i>Ajouter à la file</button>
          <button class="btn" id="pl-edit"><i data-icon="edit"></i>Modifier</button>
          <button class="btn gicon" id="pl-more" title="Plus d'actions"><i data-icon="more"></i></button>
        </div>
      </div>`;
    hydrate($("#pl-hero"));
    $("#pl-back").onclick = () => setView("playlists");
    $("#pl-play").onclick = () => play(d.id);
    $("#pl-shuffle").onclick = () => play(d.id, true);
    $("#pl-queue").onclick = () => queueAll(d.id);
    $("#pl-edit").onclick = () => edit(d.id);
    $("#pl-cover").onclick = () => edit(d.id);
    $("#pl-more").onclick = (e) => {
      const r = e.currentTarget.getBoundingClientRect();
      contextMenu({ preventDefault() {}, clientX: r.left, clientY: r.bottom + 6 }, [
        { icon: "image", label: "Changer la pochette…", fn: () => pickCover(d.id) },
        ...(d.cover ? [{ icon: "grid", label: "Revenir à la mosaïque des albums", fn: () => clearCover(d.id) }] : []),
        { icon: "copy", label: "Dupliquer", fn: () => duplicate(d.id) },
        "-",
        { icon: "trash", label: "Supprimer la playlist…", fn: () => remove(d.id) },
      ]);
    };
    renderRows();
  }

  /* ------------------------------------------------------------ Transitions réglées */
  // clé d'une transition : les deux chemins, comme dans Platine (playlists.go)
  const trKey = (a, b) => String(a || "").toLowerCase() + "\n" + String(b || "").toLowerCase();
  // transitions de la playlist, indexées par les chemins des pistes (comme Mix.key)
  function mixOf(d) {
    if (!d || !d.mix) return null;
    const out = {};
    for (let i = 0; i + 1 < d.tracks.length; i++) {
      const o = d.mix[trKey(d.paths[i], d.paths[i + 1])];
      if (o) out[Mix.key(d.tracks[i], d.tracks[i + 1])] = o;
    }
    return Object.keys(out).length ? out : null;
  }
  const trOf = (d, i) => (d.mix && i + 1 < d.paths.length ? d.mix[trKey(d.paths[i], d.paths[i + 1])] || null : null);
  const STYLE_LABEL = { fade: "Fondu", mix: "Mix calé sur le tempo", cut: "Sans fondu" };
  function trxBtn(d, i) {
    if (i >= d.tracks.length - 1 || d.missing[i] || d.missing[i + 1]) return "<span></span>";
    const o = trOf(d, i);
    const tip = o ? `${STYLE_LABEL[o.style] || "Fondu"}${o.style !== "cut" && o.dur ? ` · ${nf(o.dur, 1)} s` : ""}${o.at ? " · placée à la main" : ""}` : "Transition vers la suivante";
    return `<button class="ib trx${o ? " on" : ""}" title="${esc(tip)}">${icon("xfade")}</button>`;
  }
  const bpmText = (a) => [MixEdit.bpm(a), Mix.keyText(a)].filter(Boolean).join(" · ");

  async function editTransition(i) {
    const d = L.detail;
    if (!d || i >= d.tracks.length - 1) return;
    const A = d.tracks[i], B = d.tracks[i + 1];
    const was = trOf(d, i);
    const st = { style: was ? was.style : "auto", dur: was && was.dur ? was.dur : 8, at: was ? +was.at || 0 : 0, in: was ? +was.in || 0 : 0 };
    const side = (t, id) => `<div class="trx-side"><span class="th${t.cover ? "" : " none"}" style="${t.cover ? `background-image:url('${coverURL(t.cover, 96)}')` : ""}"></span>
      <div style="min-width:0"><b data-notr>${esc(t.title)}</b><small data-notr>${esc(t.artist || t.albumArtist)}</small><small class="trx-bpm" id="${id}" data-notr></small></div></div>`;
    const body = `
      <div class="trx-pair">${side(A, "trx-bpm-a")}<span class="trx-arrow">${icon("next")}</span>${side(B, "trx-bpm-b")}</div>
      <div class="seg" id="trx-style"><button data-v="auto">Automatique</button><button data-v="fade">Fondu</button><button data-v="mix">Mix calé sur le tempo</button><button data-v="cut">Sans fondu</button></div>
      <div id="trx-editor"></div>
      <p class="trx-note" id="trx-note"></p>
      <p class="trx-hint">Glissez la chanson du bas pour choisir où elle entre. Tirez les poignées pour changer le point d'entrée et la durée du chevauchement. Barre d'espace : écouter ou mettre en pause.</p>`;
    let aA = null, aB = null, analysing = true, ed = null, previewing = false;
    const note = () => {
      const el = $("#trx-note");
      if (!el) return;
      const m = [];
      if (st.style === "auto") m.push("Suit vos réglages de transition (Paramètres → Transitions).");
      else if (st.style === "cut") m.push(st.at > 0 ? "La suivante commence au point choisi, sans fondu." : "La suivante commence tout de suite, sans les silences du début et de la fin.");
      else if (st.style === "fade") m.push("Les deux chansons se croisent en douceur.");
      else if (analysing) m.push("Analyse du tempo…");
      else if (Mix.beatable(aA, aB)) {
        m.push("Les temps des deux chansons seront alignés.");
        const pc = Math.round((Mix.tempoRatio(aA, aB) - 1) * 1000) / 10;
        if (Math.abs(pc) >= 0.1) m.push(`La suivante joue d'abord ${nf(Math.abs(pc), 1)} % plus ${pc > 0 ? "vite" : "lentement"}, puis revient à sa vitesse normale.`);
      } else m.push(st.at > 0 ? "Tempos trop différents pour les aligner : les basses seront quand même échangées au milieu." : "Tempos trop différents pour les aligner : ce sera un fondu.");
      if (st.style === "mix" || st.style === "fade") {
        const km = analysing ? null : Mix.keysMatch(aA, aB);
        if (km === true) m.push("Tonalités compatibles : les deux chansons sonneront bien ensemble.");
        else if (km === false) m.push("Tonalités éloignées : gardez le chevauchement court, ou choisissez un passage sans mélodie.");
      }
      el.innerHTML = m.map((x) => `<span data-notr>${esc(I18N.t(x))}</span>`).join("");
    };
    const renderStyle = () => { $$("#trx-style button").forEach((b) => b.classList.toggle("on", b.dataset.v === st.style)); note(); if (ed) ed.redraw(); };
    const chosen = () => (st.style === "auto" ? null
      : Object.assign({ style: st.style, dur: st.style === "cut" ? 0 : Math.round(st.dur * 100) / 100 }, st.at > 0 ? { at: Math.round(st.at * 1000) / 1000, in: Math.round(st.in * 1000) / 1000 } : {}));
    // écouter : la fin de A puis le début de B, avec ce réglage (sans l'enregistrer)
    const listen = () => {
      const mix = Object.assign({}, mixOf(d) || {});
      const k = Mix.key(A, B), tr = chosen();
      if (tr) mix[k] = tr; else delete mix[k];
      const p = ed && ed.plan();
      const durA = A.dur || (aA ? aA.dur : 0);
      const at = Math.max(0, (p ? p.tA : durA) - 6);
      playList([A, B], 0, { source: "playlist", plId: d.id, mix, at });
      previewing = true;
      return false;
    };
    // l'écoute en cours est-elle celle de cette transition ?
    const isPreview = () => previewing && S.queue && S.queue.length === 2 && S.queue[0].id === A.id && S.queue[1].id === B.id;
    // barre d'espace : écouter, ou mettre en pause / reprendre l'écoute
    const onKey = (e) => {
      if (e.key !== " " || e.target.closest("input, textarea, select")) return;
      e.preventDefault(); e.stopPropagation();
      if (isPreview() && cur()) P.toggle(); else listen();
    };
    const box = () => $("#pl-modal .gmodal");
    const res = modal(I18N.t("Transition"), body, [
      { label: I18N.t("Écouter"), run: listen },
      { label: I18N.t("Annuler") },
      { label: I18N.t("Enregistrer"), primary: true, focus: true, value: "save" },
    ], () => {
      box().classList.add("wide");
      $("#pl-modal").addEventListener("keydown", onKey, true);
      renderStyle();
      $$("#trx-style button").forEach((b) => (b.onclick = () => {
        st.style = b.dataset.v;
        if (st.style === "auto") { st.at = 0; st.in = 0; }
        if (st.style !== "cut" && !(st.dur > 0)) st.dur = 8;
        renderStyle();
      }));
      ed = MixEdit.mount($("#trx-editor"), { A, B, aA: null, aB: null, st, onChange: () => renderStyle() });
      Promise.all([Mix.analyse(A), Mix.analyse(B)]).then(([x, y]) => {
        aA = x; aB = y; analysing = false;
        if ($("#trx-bpm-a")) $("#trx-bpm-a").textContent = bpmText(x);
        if ($("#trx-bpm-b")) $("#trx-bpm-b").textContent = bpmText(y);
        if (ed) { ed.setAnalyses(x, y); ed.refit(); }
        note();
      });
    });
    const out = await res;
    $("#pl-modal").removeEventListener("keydown", onKey, true);
    if (isPreview() && P.playing) P.pause(); // fermer la fenêtre arrête l'écoute
    if (ed) ed.destroy();
    if (box()) box().classList.remove("wide");
    if (out !== "save") return;
    const tr = chosen();
    try {
      await A_().SetPlaylistTransition(d.id, d.paths[i], d.paths[i + 1], tr ? tr.style : "auto", tr ? tr.dur : 0, tr && tr.at ? tr.at : 0, tr && tr.at ? tr.in : 0);
    } catch (e) { return toast(errMsg(e), "err"); }
    const k = trKey(d.paths[i], d.paths[i + 1]);
    d.mix = Object.assign({}, d.mix || {});
    if (tr) d.mix[k] = tr; else delete d.mix[k];
    if (S.source === "playlist" && S.plId === d.id) { S.plMix = mixOf(d); Mix.onQueue(); }
    renderRows();
    toast(I18N.t("Transition enregistrée"));
  }

  function renderRows() {
    const d = L.detail, c = cur();
    const box = $("#pl-tracks");
    if (!d.tracks.length) {
      box.innerHTML = `<div class="empty-note pl-emptynote">Cette playlist est vide. Faites un clic droit sur une piste ou un album, puis « Ajouter à une playlist ». Vous pouvez aussi glisser des fichiers ici.</div>`;
      return;
    }
    box.innerHTML = d.tracks.map((t, i) => {
      const miss = d.missing[i], qq = quality(t);
      return `<div class="tr pltr${miss ? " missing" : ""}${!miss && c && c.id === t.id ? " cur" : ""}" data-i="${i}" draggable="true">
        <span class="grip" title="Glisser pour déplacer">${icon("grip")}</span>
        <span class="n"><span class="num">${i + 1}</span>${miss ? "" : `<span class="pb">${icon("play")}</span>`}</span>
        <span class="th${t.cover ? "" : " none"}" style="${t.cover ? `background-image:url('${coverURL(t.cover, 96)}')` : ""}"></span>
        <div style="min-width:0"><b>${esc(t.title)}</b><small>${esc(t.artist || t.albumArtist)}</small>${miss ? `<em class="miss">Fichier introuvable</em>` : ""}</div>
        <span class="al" data-notr>${esc(t.album)}</span>
        <span class="q${qq.hi ? " hi" : ""}">${miss ? "" : esc(qq.short)}</span>
        <span class="d">${miss ? "" : fmtTime(t.dur)}</span>
        ${trxBtn(d, i)}
        <button class="ib x" title="Retirer de la playlist">${icon("x")}</button></div>`;
    }).join("");
  }
  // position dans la playlist → index dans la liste jouable
  function playAt(i) {
    const d = L.detail;
    if (d.missing[i]) return;
    const ts = playable(d);
    const k = d.missing.slice(0, i).filter((m) => !m).length;
    playList(ts, k, { source: "playlist", plId: d.id, mix: mixOf(d) });
  }
  const box = $("#pl-tracks");
  box.addEventListener("click", (e) => {
    const r = e.target.closest(".pltr");
    if (!r) return;
    const i = +r.dataset.i;
    if (e.target.closest(".x")) return removeAt([i]);
    if (e.target.closest(".trx")) return editTransition(i);
    if (e.target.closest(".n")) playAt(i);
  });
  box.addEventListener("dblclick", (e) => { const r = e.target.closest(".pltr"); if (r && !e.target.closest(".x, .grip, .trx")) playAt(+r.dataset.i); });
  box.addEventListener("contextmenu", (e) => {
    const r = e.target.closest(".pltr");
    if (!r) return;
    const d = L.detail, i = +r.dataset.i;
    const rm = { icon: "x", label: "Retirer de la playlist", fn: () => removeAt([i]) };
    if (d.missing[i]) { contextMenu(e, [rm]); return; }
    const ts = playable(d);
    const k = d.missing.slice(0, i).filter((m) => !m).length;
    const tx = i < d.tracks.length - 1 && !d.missing[i + 1] ? [{ icon: "xfade", label: "Transition vers la suivante…", fn: () => editTransition(i) }] : [];
    trackMenu(e, ts, k, [...tx, rm], { source: "playlist", plId: d.id, mix: mixOf(d) });
  });
  // glisser pour changer l'ordre
  let dragI = -1;
  box.addEventListener("dragstart", (e) => {
    const r = e.target.closest(".pltr");
    if (!r) return;
    dragI = +r.dataset.i;
    r.classList.add("dragging");
    e.dataTransfer.effectAllowed = "move";
    e.dataTransfer.setData("text/plain", "platine-pl");
  });
  box.addEventListener("dragover", (e) => {
    if (dragI < 0) return;
    e.preventDefault();
    $$(".pltr.over, .pltr.over-after", box).forEach((x) => x.classList.remove("over", "over-after"));
    const r = e.target.closest(".pltr");
    if (!r) return;
    const after = e.clientY > r.getBoundingClientRect().top + r.offsetHeight / 2;
    r.classList.add(after ? "over-after" : "over");
  });
  box.addEventListener("drop", async (e) => {
    if (dragI < 0) return;
    e.preventDefault(); e.stopPropagation();
    const r = e.target.closest(".pltr");
    const from = dragI;
    dragI = -1;
    if (!r) return renderRows();
    let to = +r.dataset.i + (e.clientY > r.getBoundingClientRect().top + r.offsetHeight / 2 ? 1 : 0);
    if (to > from) to--;
    if (to === from) return renderRows();
    const d = L.detail;
    const order = [...d.paths.keys()];
    const [x] = order.splice(from, 1);
    order.splice(to, 0, x);
    await reorder(order);
  });
  box.addEventListener("dragend", () => { if (dragI >= 0) { dragI = -1; renderRows(); } });

  // applique un nouvel ordre (indices des positions actuelles)
  async function reorder(order) {
    const d = L.detail;
    const perm = (a) => order.map((k) => a[k]);
    const paths = perm(d.paths);
    d.tracks = perm(d.tracks); d.missing = perm(d.missing); d.paths = paths;
    renderRows();
    try { await A().ReorderPlaylist(d.id, paths); } catch (e) { toast(errMsg(e), "err"); }
    refreshSoon();
  }

  async function removeAt(idx) {
    const d = L.detail;
    const before = [...d.paths];
    const gone = idx.map((i) => d.paths[i]);
    try { await A().RemoveFromPlaylist(d.id, idx); } catch (e) { return toast(errMsg(e), "err"); }
    await refresh();
    const name = d.name;
    toast(idx.length > 1 ? `${plural(idx.length, "piste retirée", "pistes retirées")} de « ${esc(name)} »` : `Piste retirée de « ${esc(name)} »`, "", {
      label: "Annuler",
      fn: async () => {
        try {
          await A().AddPathsToPlaylist(d.id, gone);
          await A().ReorderPlaylist(d.id, before);
        } catch (e) { toast(errMsg(e), "err"); }
        refresh();
      },
    });
  }

  /* ------------------------------------------------------------ Créer, modifier, supprimer */
  function formHTML(name, desc) {
    return `<div class="plform">
      <label class="gfield"><span>Nom</span><input class="ginput" id="pl-f-name" maxlength="120" spellcheck="false" placeholder="Ma playlist" value="${esc(name)}"></label>
      <label class="gfield"><span>Description <small>(facultative)</small></span><textarea class="ginput" id="pl-f-desc" rows="3" maxlength="2000" placeholder="Pour quelle occasion, quelle ambiance…">${esc(desc)}</textarea></label>
      <p class="pl-err" id="pl-f-err" hidden></p>
    </div>`;
  }
  const formErr = (m) => { const el = $("#pl-f-err"); el.textContent = m; el.hidden = !m; };

  // tracks : pistes à mettre dans la nouvelle playlist (peut être vide)
  async function create(tracks = [], then) {
    const ids = tracks.map((t) => t.id).filter(Boolean);
    const lock = `<p class="gm-lock">${icon("lock")}<span>Vos fichiers de musique ne sont pas touchés : la playlist retient seulement où ils sont.</span></p>`;
    const res = await modal("Nouvelle playlist", formHTML("", "") + (ids.length ? `<p class="pl-count">${plural(ids.length, "piste")}</p>` : "") + lock, [
      { label: "Annuler", value: null },
      { label: "Créer", primary: true, run: async () => {
        const name = $("#pl-f-name").value.trim();
        if (!name) { formErr("Donnez un nom à la playlist."); $("#pl-f-name").focus(); return false; }
        try { return await A().CreatePlaylist(name, $("#pl-f-desc").value, ids); } catch (e) { formErr(errMsg(e)); return false; }
      } },
    ]);
    if (!res) return null;
    await refresh();
    if (then) then(res);
    else if (ids.length) toast(`Playlist « ${esc(res.name)} » créée avec ${plural(ids.length, "piste")}`, "", { label: "Ouvrir", fn: () => open(res.id) });
    else open(res.id);
    return res;
  }

  async function edit(id) {
    const p = (L.detail && L.detail.id === id ? L.detail : null) || byId(id);
    if (!p) return;
    L.editing = id;
    const coverBlock = () => {
      const q = byId(id) || p;
      return `<div class="pl-ecover">${coverHTML(q, 360)}<div class="pl-ecover-btns">
        <button class="btn btn-sm" id="pl-f-cover"><i data-icon="image"></i>Changer la pochette</button>
        ${q.cover ? `<button class="btn btn-sm" id="pl-f-mosaic"><i data-icon="grid"></i>Mosaïque des albums</button>` : ""}
        <small>Ou glissez une image dans la fenêtre. Elle est copiée dans Platine : l'image d'origine n'est pas touchée.</small></div></div>`;
    };
    const bindCover = () => {
      hydrate($("#pl-ecover-wrap"));
      $("#pl-f-cover").onclick = async () => { await pickCover(id); };
      const m = $("#pl-f-mosaic");
      if (m) m.onclick = async () => { await clearCover(id); };
    };
    L.redrawCover = () => { const w = $("#pl-ecover-wrap"); if (w && L.editing === id) { w.innerHTML = coverBlock(); bindCover(); } };
    const ok = await modal("Modifier la playlist", `<div id="pl-ecover-wrap">${coverBlock()}</div>` + formHTML(p.name, p.description), [
      { label: "Annuler", value: false },
      { label: "Enregistrer", primary: true, run: async () => {
        const name = $("#pl-f-name").value.trim();
        if (!name) { formErr("Donnez un nom à la playlist."); $("#pl-f-name").focus(); return false; }
        try { await A().UpdatePlaylistInfo(id, name, $("#pl-f-desc").value); return true; } catch (e) { formErr(errMsg(e)); return false; }
      } },
    ], bindCover);
    L.redrawCover = null;
    if (ok) { await refresh(); toast("Playlist enregistrée"); }
  }

  async function pickCover(id) {
    try {
      const k = await A().ChoosePlaylistCover(id);
      if (k) { await refresh(); L.redrawCover && L.redrawCover(); toast("Pochette changée"); }
    } catch (e) { toast("Impossible d'utiliser cette image : " + esc(errMsg(e)), "err"); }
  }
  async function setCoverPath(id, path) {
    try {
      await A().SetPlaylistCoverPath(id, path);
      await refresh(); L.redrawCover && L.redrawCover();
      toast("Pochette changée");
    } catch (e) { toast("Impossible d'utiliser cette image : " + esc(errMsg(e)), "err"); }
  }
  async function clearCover(id) {
    try { await A().ClearPlaylistCover(id); await refresh(); L.redrawCover && L.redrawCover(); } catch (e) { toast(errMsg(e), "err"); }
  }

  async function duplicate(id) {
    const p = byId(id);
    if (!p) return;
    try {
      const x = await A().DuplicatePlaylist(id, I18N.t("{name} (copie)", { name: p.name }));
      await refresh();
      toast(`Playlist « ${esc(x.name)} » créée`, "", { label: "Ouvrir", fn: () => open(x.id) });
    } catch (e) { toast(errMsg(e), "err"); }
  }

  async function remove(id) {
    const p = byId(id);
    if (!p) return;
    const ok = await modal(`Supprimer « ${p.name} » ?`, `<p>La playlist et sa pochette choisie seront oubliées.</p><p class="gm-lock">${icon("lock")}<span>Vos fichiers de musique ne sont pas touchés : rien n'est effacé de votre ordinateur.</span></p>`, [
      { label: "Annuler", value: false, focus: true },
      { label: "Supprimer", primary: true, value: true },
    ]);
    if (!ok) return;
    try { await A().DeletePlaylist(id); } catch (e) { return toast(errMsg(e), "err"); }
    if (L.cur === id) { L.cur = null; L.detail = null; }
    await refresh();
    if (S.view === "playlist") setView("playlists");
    toast(`Playlist « ${esc(p.name)} » supprimée`);
  }

  /* ------------------------------------------------------------ Ajouter à une playlist */
  async function addTo(tracks) {
    const ids = tracks.map((t) => t.id).filter(Boolean);
    if (!ids.length) return;
    await load();
    const rows = L.list.slice().sort((a, b) => b.updated - a.updated).map((p) => `<button class="pl-pick" data-id="${esc(p.id)}">
      ${coverHTML(p, 96, "sm")}<span><b data-notr>${esc(p.name)}</b><small>${plural(p.count, "piste")}</small></span></button>`).join("");
    const id = await modal(ids.length > 1 ? `Ajouter ${ids.length} pistes à une playlist` : "Ajouter à une playlist",
      `<div class="pl-picker"><button class="pl-pick new" data-id=""><span class="acover plcover plnew"><i data-icon="plus"></i></span><span><b>Nouvelle playlist…</b></span></button>${rows}</div>`,
      [{ label: "Annuler", value: undefined }],
      () => { $$(".pl-pick", $("#pl-modal")).forEach((b) => (b.onclick = () => closeModal(b.dataset.id))); });
    if (id === undefined || id === null) return;
    if (id === "") return create(tracks);
    const p = byId(id);
    try {
      const n = await A().AddToPlaylist(id, ids);
      await refresh();
      const name = p ? p.name : "";
      if (!n) toast(ids.length > 1 ? `Ces pistes sont déjà dans « ${esc(name)} »` : `Déjà dans « ${esc(name)} »`);
      else toast(`${plural(n, "piste ajoutée", "pistes ajoutées")} à « ${esc(name)} »`, "", { label: "Ouvrir", fn: () => open(id) });
    } catch (e) { toast(errMsg(e), "err"); }
  }

  /* ------------------------------------------------------------ Glisser des fichiers */
  // fenêtre de modification ouverte, ou page d'une playlist
  const dropTarget = () => (modalOpen() ? L.editing : S.view === "playlist" && L.cur ? L.cur : null);
  const IMG = /\.(png|jpe?g|webp|bmp)$/i;
  async function dropPaths(paths) {
    const id = dropTarget();
    if (!id) return;
    if (paths.length === 1 && IMG.test(paths[0])) return setCoverPath(id, paths[0]);
    try {
      const n = await A().AddPathsToPlaylist(id, paths);
      await refresh();
      const p = byId(id);
      toast(n ? `${plural(n, "piste ajoutée", "pistes ajoutées")} à « ${esc(p ? p.name : "")} »` : "Aucune nouvelle piste à ajouter.", n ? "" : "err");
    } catch (e) { toast(errMsg(e), "err"); }
  }

  async function boot() {
    await load();
    L.booted = true;
    rt().EventsOn("playlists:changed", refreshSoon);
  }

  return {
    boot, renderList, renderDetail, open, addTo, create, modalOpen, dropTarget, dropPaths,
    current: () => L.cur,
    libraryChanged: () => { if (L.booted) refreshSoon(); },
  };
})();

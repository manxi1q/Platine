"use strict";
/* Platine — section Gravure : copies converties et étiquettes des copies.
   Les fichiers d'origine sont verrouillés : rien ici ne peut les modifier, les déplacer ni les supprimer. */
window.Grav = (() => {
  const G = {
    formats: [], norms: [], cfg: {}, cpus: 4,
    items: new Map(), order: [], sel: new Set(), anchor: null,
    running: false, batch: new Set(), last: null, engine: false,
    msel: new Set(), manchor: null, meta: new Map(),
    tab: "copies", outErr: "",
  };
  const A = () => api();
  const debounce = (fn, ms) => { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); }; };
  const saveCfg = debounce(() => A().GravSaveConfig(G.cfg), 300);
  const base = (p) => String(p || "").split(/[\\/]/).pop();
  const stem = (n) => n.replace(/\.[^.]+$/, "");
  const plural = (n, s, p) => `${n} ${n > 1 ? (p || s + "s") : s}`;
  const fmtDur = (d) => { if (!d || d <= 0) return ""; const t = Math.round(d), h = Math.floor(t / 3600), m = Math.floor((t % 3600) / 60), s = t % 60; return h ? `${h}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}` : `${m}:${String(s).padStart(2, "0")}`; };
  const fmtLong = (d) => { const t = Math.round(d || 0), h = Math.floor(t / 3600), m = Math.round((t % 3600) / 60); return h ? `${h} h ${String(m).padStart(2, "0")}` : t >= 60 ? `${Math.round(t / 60)} min` : `${t} s`; };
  const fmtSize = (b) => { if (!b) return ""; const u = ["o", "Ko", "Mo", "Go"]; let i = 0; while (b >= 1024 && i < 3) { b /= 1024; i++; } return `${b.toFixed(i >= 2 ? 1 : 0).replace(".", ",")} ${u[i]}`; };
  const khz = (r) => (r / 1000).toLocaleString(I18N.locale()) + " kHz";

  /* ------------------------------------------------------------ Fenêtre de confirmation */
  let mres = null;
  function modal(title, body, buttons) {
    $("#g-modal-title").textContent = title;
    $("#g-modal-body").innerHTML = body;
    const f = $("#g-modal-foot");
    f.innerHTML = "";
    let safe = null;
    buttons.forEach((b) => {
      const el = document.createElement("button");
      el.className = "btn" + (b.primary ? " btn-primary" : "");
      el.textContent = b.label;
      el.onclick = () => closeModal(b.value);
      f.appendChild(el);
      if (b.safe) safe = el;
    });
    hydrate($("#g-modal"));
    $("#g-modal").hidden = false;
    setTimeout(() => (safe || f.firstChild).focus(), 30); // le bouton prudent a le focus : Entrée ne lance rien par accident
    return new Promise((r) => (mres = r));
  }
  function closeModal(v) { $("#g-modal").hidden = true; if (mres) { const r = mres; mres = null; r(v); } }
  $("#g-modal").addEventListener("mousedown", (e) => { if (e.target.id === "g-modal") closeModal(undefined); });
  const modalOpen = () => !$("#g-modal").hidden;

  /* ------------------------------------------------------------ Onglets */
  function setTab(t) {
    G.tab = t;
    $$("#g-tabs button").forEach((b) => b.classList.toggle("on", b.dataset.t === t));
    $("#g-copies").classList.toggle("on", t === "copies");
    $("#g-tags").classList.toggle("on", t === "tags");
    if (t === "tags") { if (!G.msel.size && G.sel.size) G.msel = new Set(G.sel); renderMList(); loadEditor(); }
  }
  $$("#g-tabs button").forEach((b) => (b.onclick = () => setTab(b.dataset.t)));

  /* ------------------------------------------------------------ Format */
  const GROUPS = ["Avec perte", "Sans perte", "Non compressé", "Voix et téléphonie", "Spécial"];
  const CHIPS = ["MP3", "AAC", "FLAC", "WAV", "OGG", "Opus", "ALAC", "AIFF"];
  const fmtIdx = () => { const i = G.formats.findIndex((f) => f.name === G.cfg.format && !f.missing); return i >= 0 ? i : Math.max(0, G.formats.findIndex((f) => !f.missing)); };
  const curFmt = () => G.formats[fmtIdx()];

  function buildFormatUI() {
    const sel = $("#g-format");
    sel.innerHTML = GROUPS.map((g) => {
      const o = G.formats.map((f, i) => (f.group === g && !f.missing ? `<option value="${i}">${esc(f.name)}</option>` : "")).join("");
      return o ? `<optgroup label="${g}">${o}</optgroup>` : "";
    }).join("");
    sel.onchange = () => setFormat(+sel.value);
    $("#g-chips").innerHTML = CHIPS.map((c) => { const i = G.formats.findIndex((f) => f.short === c && !f.missing); return i < 0 ? "" : `<button data-i="${i}">${c}</button>`; }).join("");
    $$("#g-chips button").forEach((b) => (b.onclick = () => setFormat(+b.dataset.i)));
    $("#g-norm").innerHTML = G.norms.map((n, i) => `<option value="${i}">${esc(i === 0 ? "Inchangé" : n)}</option>`).join("");
    $("#g-quality").onchange = (e) => { G.cfg.quality = +e.target.value; saveCfg(); updateRun(); };
    $("#g-depth").onchange = (e) => { G.cfg.depth = +e.target.value; saveCfg(); };
    $("#g-rate").onchange = (e) => { G.cfg.rate = +e.target.value; saveCfg(); };
    $("#g-ch").onchange = (e) => { G.cfg.channels = +e.target.value; saveCfg(); };
    $("#g-norm").onchange = (e) => { G.cfg.norm = +e.target.value; saveCfg(); };
    $("#g-keepmeta").onchange = (e) => { G.cfg.keepMeta = e.target.checked; saveCfg(); };
    $("#g-byalbum").onchange = (e) => { G.cfg.byAlbum = e.target.checked; saveCfg(); renderDest(); };
    $$("#g-exists button").forEach((b) => (b.onclick = () => { G.cfg.exists = b.dataset.v; saveCfg(); renderDest(); }));
    $("#g-outdir").onclick = pickOutDir;
  }
  function setFormat(i) {
    const f = G.formats[i];
    if (!f) return;
    if (f.name !== G.cfg.format) { G.cfg.format = f.name; G.cfg.quality = -1; G.cfg.depth = -1; saveCfg(); }
    renderFormat();
  }
  function renderFormat() {
    const i = fmtIdx(), f = G.formats[i];
    if (!f) return;
    $("#g-format").value = i;
    $$("#g-chips button").forEach((b) => b.classList.toggle("on", +b.dataset.i === i));
    $("#g-fmt-desc").textContent = f.desc || "";
    const show = (id, on) => ($(id).hidden = !on);
    show("#g-row-quality", !!f.quality);
    if (f.quality) {
      $("#g-quality").innerHTML = f.quality.map((q, k) => `<option value="${k}">${esc(q)}</option>`).join("");
      $("#g-quality").value = G.cfg.quality >= 0 && G.cfg.quality < f.quality.length ? G.cfg.quality : f.defQ;
    }
    show("#g-row-depth", !!f.depth);
    if (f.depth) {
      $("#g-depth").innerHTML = f.depth.map((q, k) => `<option value="${k}">${esc(q)}</option>`).join("");
      $("#g-depth").value = G.cfg.depth >= 0 && G.cfg.depth < f.depth.length ? G.cfg.depth : f.defDepth;
    }
    const rateOk = !f.copy && !f.fixedRate, chOk = !f.copy && !f.mono;
    show("#g-row-rate", rateOk);
    if (rateOk) {
      const rates = f.rates || [];
      $("#g-rate").innerHTML = `<option value="0">Originale</option>` + rates.map((r) => `<option value="${r}">${khz(r)}</option>`).join("");
      $("#g-rate").value = rates.includes(G.cfg.rate) ? G.cfg.rate : 0;
    }
    show("#g-row-ch", chOk);
    $("#g-ch").value = String(G.cfg.channels || 0);
    $("#g-pair").hidden = !rateOk && !chOk;
    $("#g-pair").classList.toggle("one", !(rateOk && chOk));
    show("#g-row-norm", !f.copy);
    $("#g-norm").value = String(G.cfg.norm || 0);
    const note = $("#g-note");
    note.textContent = f.copy ? "Aucun réencodage : l'audio est copié tel quel, l'extension suit le codec d'origine." : f.fixedRate ? `Ce format impose ${khz(f.fixedRate)} en mono.` : "";
    note.hidden = !note.textContent;
    $("#g-keepmeta").checked = !!G.cfg.keepMeta;
    renderDest();
    updateRun();
  }

  /* ------------------------------------------------------------ Destination (jamais dans la bibliothèque) */
  async function checkOut() {
    G.outErr = G.cfg.outDir ? await A().GravCheckOutDir(G.cfg.outDir) : "Choisissez où enregistrer les copies.";
    renderDest();
  }
  function renderDest() {
    const p = G.cfg.outDir || "";
    $("#g-outdir-name").textContent = p ? base(p) || p : "Choisir un dossier…";
    $("#g-outdir-path").innerHTML = p ? `<span data-notr>${esc(p)}</span>${G.cfg.byAlbum ? "\\<span>Artiste - Album</span>" : ""}` : "";
    $("#g-outdir").title = p;
    $("#g-outdir").classList.toggle("bad", !!G.outErr);
    $("#g-outdir-err").textContent = G.outErr;
    $("#g-outdir-err").hidden = !G.outErr || !p;
    $("#g-byalbum").checked = !!G.cfg.byAlbum;
    $$("#g-exists button").forEach((b) => b.classList.toggle("on", b.dataset.v === (G.cfg.exists === "skip" ? "skip" : "rename")));
    updateRun();
  }
  async function pickOutDir() {
    const r = await A().GravChooseFolder(G.cfg.outDir || "");
    if (!r || !r.path) return;
    if (r.error) {
      await modal("Ce dossier n'est pas permis", `<p>${esc(r.error)}</p><p class="gm-lock">${icon("lock")}<span>Les copies ne vont jamais dans votre bibliothèque ni à côté des originaux. Choisissez un autre dossier, par exemple sur une clé USB ou dans « Musique\\Conversions Platine ».</span></p>`, [{ label: "OK", primary: true, value: true }]);
      return;
    }
    G.cfg.outDir = r.path;
    saveCfg();
    checkOut();
  }

  /* ------------------------------------------------------------ Liste des copies à graver */
  const HUE = { mp3: 340, flac: 205, wav: 150, m4a: 25, aac: 25, ogg: 270, opus: 290, wma: 195, aiff: 165, aif: 165, mp4: 8, mkv: 230, ape: 55, wv: 180, dsf: 100, dff: 100 };
  const badge = (ext) => `<span class="gbadge" style="--h:${HUE[ext] ?? 210}">${esc((ext || "?").slice(0, 4))}</span>`;
  function subHTML(it) {
    if (it.state === "done" && it.out) return `<span class="gok">Copie : ${esc(base(it.out))}</span>`;
    if (it.state === "error") return `<span class="gbad">${esc(it.err)}</span>`;
    if (it.state === "skipped") return esc(it.err);
    if (!it.probed) return `<span class="gshim"></span>`;
    if (it.err && it.info === "Fichier illisible") return `<span class="gbad">Fichier illisible ou format non reconnu</span>`;
    return [esc(it.info), fmtSize(it.size), it.video ? "piste audio d'une vidéo" : ""].filter(Boolean).join(" · ");
  }
  function statusHTML(it) {
    switch (it.state) {
      case "running": { const p = Math.floor((it.progress || 0) * 100); return `<span class="gmini"><span>${p} %</span><i><b style="width:${p}%"></b></i></span>`; }
      case "done": return `<span class="gst ok">${icon("check")}Convertie</span>`;
      case "error": return `<span class="gst bad">Erreur</span>`;
      case "skipped": return `<span class="gst">Pas convertie</span>`;
      case "cancelled": return `<span class="gst">Annulée</span>`;
      default: return G.running && G.batch.has(it.id) ? `<span class="gst">En attente</span>` : "";
    }
  }
  function rowHTML(it) {
    return `${badge(it.ext)}
      <div class="gr-main"><div class="gr-name"><span title="${esc(it.path)}">${esc(it.name)}</span>${it.edited ? `<span class="gpill">${icon("tag")}Étiquettes</span>` : ""}</div><div class="gr-sub">${subHTML(it)}</div></div>
      <div class="gr-end">${statusHTML(it)}<span class="gr-dur">${fmtDur(it.dur)}</span>
        <span class="gr-act">
          ${it.state === "done" && it.out ? `<button class="ib" data-a="out" title="Afficher la copie">${icon("external")}</button>` : `<button class="ib" data-a="src" title="Afficher l'original">${icon("external")}</button>`}
          <button class="ib" data-a="rm" title="Retirer de la liste (le fichier n'est pas touché)" ${it.state === "running" ? "disabled" : ""}>${icon("x")}</button>
        </span></div>`;
  }
  const rowEls = new Map();
  function renderRows() {
    const box = $("#g-rows");
    box.innerHTML = "";
    rowEls.clear();
    for (const id of G.order) {
      const it = G.items.get(id), el = document.createElement("div");
      el.className = "grow" + (G.sel.has(id) ? " sel" : "");
      el.dataset.id = id;
      el.innerHTML = rowHTML(it);
      box.appendChild(el);
      rowEls.set(id, el);
    }
    $("#g-listcard").classList.toggle("has", G.order.length > 0);
    counts();
  }
  function updateRow(id) {
    const el = rowEls.get(id), it = G.items.get(id);
    if (!el || !it) return;
    const mp = el.querySelector(".gmini");
    if (it.state === "running" && mp) {
      const p = Math.floor((it.progress || 0) * 100);
      mp.firstChild.textContent = p + " %";
      mp.querySelector("b").style.width = p + "%";
      return;
    }
    el.innerHTML = rowHTML(it);
  }
  function counts() {
    const n = G.order.length;
    $("#cnt-grav").textContent = n || "";
    $("#g-edited").hidden = !G.order.some((id) => G.items.get(id).edited);
    let dur = 0, size = 0;
    G.order.forEach((id) => { const it = G.items.get(id); dur += it.dur || 0; size += it.size || 0; });
    $("#g-sub").textContent = n ? `${plural(n, "fichier")} · ${fmtLong(dur)} · ${fmtSize(size)}` : "Des copies de votre musique, dans le format de votre choix.";
    updateRun();
  }
  function select(id, e) {
    if (e && e.shiftKey && G.anchor && G.order.includes(G.anchor)) {
      const a = G.order.indexOf(G.anchor), b = G.order.indexOf(id);
      if (!modKey(e)) G.sel.clear();
      G.order.slice(Math.min(a, b), Math.max(a, b) + 1).forEach((x) => G.sel.add(x));
    } else if (e && modKey(e)) { G.sel.has(id) ? G.sel.delete(id) : G.sel.add(id); G.anchor = id; }
    else { G.sel = new Set([id]); G.anchor = id; }
    rowEls.forEach((el, k) => el.classList.toggle("sel", G.sel.has(k)));
  }
  $("#g-rows").addEventListener("click", (e) => {
    const row = e.target.closest(".grow");
    if (!row) return;
    const it = G.items.get(row.dataset.id), a = e.target.closest("[data-a]");
    if (a) {
      if (a.dataset.a === "out") A().GravReveal(it.out);
      if (a.dataset.a === "src") A().GravReveal(it.path);
      if (a.dataset.a === "rm") removeItems([it.id]);
      return;
    }
    select(it.id, e);
  });
  $("#g-rows").addEventListener("dblclick", (e) => {
    const row = e.target.closest(".grow");
    if (!row || e.target.closest("[data-a]")) return;
    const it = G.items.get(row.dataset.id);
    if (it.state === "error") return showError(it);
    if (it.state === "done" && it.out) return A().GravReveal(it.out);
    G.msel = new Set([it.id]); setTab("tags");
  });
  $("#g-rows").addEventListener("contextmenu", (e) => {
    const row = e.target.closest(".grow");
    if (!row) return;
    if (!G.sel.has(row.dataset.id)) select(row.dataset.id, null);
    const ids = [...G.sel], it = G.items.get(row.dataset.id);
    contextMenu(e, [
      { icon: "tag", label: ids.length > 1 ? `Étiquettes des ${ids.length} copies` : "Étiquettes de la copie", fn: () => { G.msel = new Set(ids); setTab("tags"); } },
      ...(it.state === "done" && it.out ? [{ icon: "external", label: "Afficher la copie", fn: () => A().GravReveal(it.out) }] : []),
      { icon: "external", label: "Afficher l'original", fn: () => A().GravReveal(it.path) },
      ...(it.state === "error" ? [{ icon: "alert", label: "Voir l'erreur", fn: () => showError(it) }] : []),
      "-",
      { icon: "x", label: ids.length > 1 ? `Retirer ${ids.length} fichiers de la liste` : "Retirer de la liste", fn: () => removeItems(ids) },
    ]);
  });
  function showError(it) {
    modal("La conversion de cette copie a échoué", `<p><b>${esc(it.name)}</b><br>${esc(it.err)}</p>${it.detail ? `<pre>${esc(it.detail)}</pre>` : ""}<p class="gm-lock">${icon("lock")}<span>L'original n'a pas été touché.</span></p>`, [{ label: "Fermer", primary: true }]);
  }
  async function removeItems(ids) {
    ids = ids.filter((id) => G.items.get(id) && G.items.get(id).state !== "running");
    if (!ids.length) return;
    await A().GravRemove(ids);
    ids.forEach((id) => { G.items.delete(id); G.sel.delete(id); G.msel.delete(id); G.meta.delete(id); G.batch.delete(id); });
    G.order = G.order.filter((id) => G.items.has(id));
    renderRows();
    if (G.tab === "tags") { renderMList(); loadEditor(); }
  }
  async function clearAll() {
    if (!G.order.length) return;
    const edited = G.order.filter((id) => G.items.get(id).edited).length;
    const ok = await modal("Vider la liste ?", `<p>Les ${plural(G.order.length, "fichier")} sont seulement retirés de la liste de conversion. Rien n'est effacé de votre ordinateur.</p>` +
      (edited ? `<p>Les changements d'étiquettes préparés pour ${plural(edited, "fichier")} seront perdus.</p>` : ""),
      [{ label: "Annuler", value: false, safe: true }, { label: "Vider la liste", primary: true, value: true }]);
    if (ok) removeItems([...G.order]);
  }
  $("#g-more").onclick = (e) => {
    const r = e.currentTarget.getBoundingClientRect();
    contextMenu({ preventDefault() {}, clientX: r.left, clientY: r.bottom + 6 }, [
      { icon: "x", label: "Retirer la sélection de la liste", fn: () => (G.sel.size ? removeItems([...G.sel]) : toast("Sélectionnez d'abord des fichiers dans la liste.")) },
      { icon: "check", label: "Retirer les copies converties", fn: () => removeItems(G.order.filter((id) => ["done", "skipped"].includes(G.items.get(id).state))) },
      { icon: "trash", label: "Vider la liste", fn: clearAll },
    ]);
  };
  $("#g-add-files").onclick = $("#g-empty-files").onclick = () => A().GravAddFiles();
  $("#g-add-folder").onclick = $("#g-empty-folder").onclick = () => A().GravAddFolder();

  /* ------------------------------------------------------------ Lancer la gravure (avec confirmation) */
  function updateRun() {
    const btn = $("#g-go"), bar = $("#g-run-bar");
    if (!btn) return;
    const items = G.order.map((id) => G.items.get(id));
    bar.parentNode.classList.remove("done");
    if (G.running) {
      const b = [...G.batch].map((id) => G.items.get(id)).filter(Boolean);
      const fin = b.filter((it) => ["done", "error", "skipped"].includes(it.state));
      const errs = b.filter((it) => it.state === "error").length;
      const p = b.length ? b.reduce((s, it) => s + (["done", "error", "skipped"].includes(it.state) ? 1 : it.state === "running" ? it.progress || 0 : 0), 0) / b.length : 0;
      $("#g-run-title").textContent = `Conversion en cours · ${Math.floor(p * 100)} %`;
      $("#g-run-detail").textContent = `${fin.length} sur ${b.length}` + (errs ? ` · ${plural(errs, "erreur")}` : "");
      bar.style.width = p * 100 + "%";
      btn.className = "btn gbig stop";
      btn.innerHTML = `${icon("stop")}<span>Arrêter</span>`;
      btn.disabled = false;
      return;
    }
    btn.className = "btn btn-primary gbig";
    const todo = items.filter((it) => it.state !== "done").length;
    if (!items.length) {
      $("#g-run-title").textContent = "Prêt";
      $("#g-run-detail").textContent = G.engine ? "Ajoutez des fichiers à convertir" : "Préparation du moteur audio…";
      bar.style.width = "0";
      btn.innerHTML = `${icon("lathe")}<span>Convertir</span>`;
      btn.disabled = true;
      return;
    }
    btn.disabled = !G.engine || !!G.outErr;
    if (G.last && todo === 0) { bar.parentNode.classList.add("done"); bar.style.width = "100%"; } else if (!G.last) bar.style.width = "0";
    if (G.last) {
      const s = G.last;
      $("#g-run-title").textContent = s.errors ? "Terminé, avec des erreurs" : s.cancelled ? "Conversion arrêtée" : "Copies converties";
      const parts = [plural(s.ok, "copie")];
      if (s.errors) parts.push(plural(s.errors, "erreur"));
      if (s.skipped) parts.push(plural(s.skipped, "pas convertie", "pas converties"));
      if (s.cancelled) parts.push(plural(s.cancelled, "annulée"));
      $("#g-run-detail").textContent = parts.join(" · ");
    } else {
      const f = curFmt();
      $("#g-run-title").textContent = G.outErr ? "Destination à choisir" : "Prêt";
      $("#g-run-detail").textContent = `${f ? f.short : ""} · vers ${base(G.cfg.outDir || "") || "…"}`;
    }
    btn.innerHTML = todo ? `${icon("lathe")}<span>Convertir ${todo > 1 ? todo + " copies" : "1 copie"}</span>` : `${icon("lathe")}<span>Convertir de nouveau</span>`;
  }

  $("#g-go").onclick = async () => {
    if (G.running) {
      const stop = await modal("Arrêter la conversion ?", `<p>Les copies déjà converties sont gardées. La copie en cours est effacée (c'est une copie inachevée, jamais un original).</p>`,
        [{ label: "Continuer", value: false, safe: true }, { label: "Arrêter", primary: true, value: true }]);
      if (stop && G.running) { $("#g-go").disabled = true; $("#g-run-title").textContent = "Arrêt en cours…"; A().GravCancel(); }
      return;
    }
    if (!G.cfg.outDir) { await pickOutDir(); if (!G.cfg.outDir) return; }
    await checkOut();
    if (G.outErr) return toast(esc(G.outErr), "err");
    const todoIds = G.order.filter((id) => G.items.get(id).state !== "done");
    const all = todoIds.length === 0;
    const n = all ? G.order.length : todoIds.length;
    const f = curFmt();
    const q = f.quality ? ` · ${$("#g-quality").selectedOptions[0]?.textContent || ""}` : f.depth ? ` · ${$("#g-depth").selectedOptions[0]?.textContent || ""}` : "";
    const edited = (all ? G.order : todoIds).filter((id) => G.items.get(id).edited).length;
    const norm = +($("#g-norm").value || 0);
    const body = `<div class="gm-rows">
        <span>Format</span><b>${esc(f.name)}${esc(q)}</b>
        ${norm && !f.copy ? `<span>Volume</span><b>${esc(G.norms[norm])}</b>` : ""}
        <span>Destination</span><b class="gm-path"><span data-notr>${esc(G.cfg.outDir)}</span>${G.cfg.byAlbum ? "\\<i>Artiste - Album</i>" : ""}</b>
        <span>Étiquettes</span><b>${G.cfg.keepMeta ? "gardées" : "retirées"}${edited ? ` · changements sur ${plural(edited, "fichier")}` : ""}</b>
        <span>Nom déjà pris</span><b>${G.cfg.exists === "skip" ? "la copie n'est pas convertie" : "« (1) » est ajouté au nom"}</b>
      </div>
      <p class="gm-lock">${icon("lock")}<span>${n > 1 ? `Les ${n} fichiers d'origine restent verrouillés` : "Le fichier d'origine reste verrouillé"} : ni modifiés, ni déplacés, ni supprimés. Aucun fichier existant ne sera remplacé.</span></p>`;
    const ok = await modal(n > 1 ? `Convertir ${n} copies ?` : "Convertir 1 copie ?", body,
      [{ label: "Annuler", value: false, safe: true }, { label: n > 1 ? `Convertir ${n} copies` : "Convertir la copie", primary: true, value: true }]);
    if (!ok) return;
    const opts = {
      format: fmtIdx(), quality: +($("#g-quality").value || -1), depth: +($("#g-depth").value || -1),
      rate: +($("#g-rate").value || 0), channels: +($("#g-ch").value || 0), norm,
      keepMeta: !!G.cfg.keepMeta, byAlbum: !!G.cfg.byAlbum, outDir: G.cfg.outDir || "", all,
    };
    try { await A().GravStart(opts); } catch (err) { toast(esc(err), "err"); }
  };

  function chime(bad) {
    try {
      const ctx = new AudioContext(), t = ctx.currentTime;
      (bad ? [660, 520] : [660, 880, 1320]).forEach((fq, i) => {
        const o = ctx.createOscillator(), g = ctx.createGain();
        o.type = "sine"; o.frequency.value = fq;
        g.gain.setValueAtTime(0, t + i * 0.12); g.gain.linearRampToValueAtTime(0.12, t + i * 0.12 + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t + i * 0.12 + 0.5);
        o.connect(g).connect(ctx.destination); o.start(t + i * 0.12); o.stop(t + i * 0.12 + 0.55);
      });
      setTimeout(() => ctx.close(), 1500);
    } catch (e) {}
  }

  /* ------------------------------------------------------------ Étiquettes : liste */
  function mrowHTML(it) {
    const m = G.meta.get(it.id);
    const th = m && m.cover ? `<img src="${m.cover}" alt="">` : badge(it.ext);
    let sub = it.info || "", user = false;
    if (m && (m.tags.artist || m.tags.title)) { sub = [m.tags.artist, m.tags.title].filter(Boolean).join(" — "); user = true; }
    return `<label class="gcheck"><input type="checkbox" ${G.msel.has(it.id) ? "checked" : ""}><span></span></label><span class="gm-th">${th}</span>
      <div class="gm-tx"><div class="gm-nm"><span>${esc(it.name)}</span>${it.edited ? '<i class="gdot" title="Changements préparés"></i>' : ""}</div><div class="gm-sb"${user ? " data-notr" : ""}>${esc(sub)}</div></div>`;
  }
  function renderMList() {
    const box = $("#g-mrows");
    box.innerHTML = G.order.length ? "" : `<p class="gm-none">Ajoutez d'abord des fichiers dans l'onglet Copies.</p>`;
    for (const id of G.order) {
      const el = document.createElement("div");
      el.className = "gmrow" + (G.msel.has(id) ? " sel" : "");
      el.dataset.id = id;
      el.innerHTML = mrowHTML(G.items.get(id));
      box.appendChild(el);
    }
    mhead();
  }
  const updateMRow = (id) => { const el = $(`.gmrow[data-id="${id}"]`); if (el) el.innerHTML = mrowHTML(G.items.get(id)); };
  function mhead() {
    const n = G.msel.size, all = $("#g-mall");
    all.checked = n > 0 && n === G.order.length;
    all.indeterminate = n > 0 && n < G.order.length;
    $("#g-mcount").textContent = n ? `${plural(n, "sélectionné")} sur ${G.order.length}` : plural(G.order.length, "fichier");
    $("#g-mreset").disabled = ![...G.msel].some((id) => G.items.get(id)?.edited);
  }
  $("#g-mrows").addEventListener("click", (e) => {
    const row = e.target.closest(".gmrow");
    if (!row) return;
    const id = row.dataset.id;
    if (e.target.closest(".gcheck")) { e.preventDefault(); G.msel.has(id) ? G.msel.delete(id) : G.msel.add(id); G.manchor = id; }
    else if (e.shiftKey && G.manchor) {
      const a = G.order.indexOf(G.manchor), b = G.order.indexOf(id);
      if (!modKey(e)) G.msel.clear();
      G.order.slice(Math.min(a, b), Math.max(a, b) + 1).forEach((x) => G.msel.add(x));
    } else if (modKey(e)) { G.msel.has(id) ? G.msel.delete(id) : G.msel.add(id); G.manchor = id; }
    else { G.msel = new Set([id]); G.manchor = id; }
    $$(".gmrow").forEach((r) => { r.classList.toggle("sel", G.msel.has(r.dataset.id)); const c = r.querySelector("input"); if (c) c.checked = G.msel.has(r.dataset.id); });
    mhead();
    loadEditor();
  });
  $("#g-mall").onchange = (e) => { G.msel = e.target.checked ? new Set(G.order) : new Set(); renderMList(); loadEditor(); };
  $("#g-mreset").onclick = async () => { const ids = [...G.msel]; await A().GravResetMetadata(ids); refetch(ids); };

  /* ------------------------------------------------------------ Étiquettes : éditeur */
  const FIELDS = [
    ["title", "Titre", 6], ["artist", "Artiste", 3], ["album_artist", "Artiste de l'album", 3],
    ["album", "Album", 4], ["date", "Année", 2],
    ["genre", "Genre", 2], ["track", "Piste", 1, "ex. 3/12"], ["disc", "Disque", 1, "ex. 1/2"], ["bpm", "BPM", 1], ["language", "Langue", 1, "fre"],
    ["composer", "Compositeur", 3], ["publisher", "Éditeur / étiquette", 3],
    ["copyright", "Copyright", 2], ["isrc", "ISRC", 2], ["encoded_by", "Encodé par", 2],
    ["comment", "Commentaire", 6, "", true], ["lyrics", "Paroles", 6, "", true],
  ];
  const FKEYS = new Set(FIELDS.map((f) => f[0]));
  const selMeta = () => [...G.msel].filter((id) => G.items.has(id)).map((id) => G.meta.get(id)).filter(Boolean);
  const common = (ms, fn) => { const v = ms.map(fn), f = v[0]; return v.every((x) => x === f) ? { value: f, mixed: false } : { value: "", mixed: true }; };
  let etok = 0;
  async function loadEditor() {
    const ids = [...G.msel].filter((id) => G.items.has(id));
    const tok = ++etok;
    $("#g-mempty").hidden = ids.length > 0;
    $("#g-mbody").hidden = !ids.length;
    mhead();
    if (!ids.length) return;
    const miss = ids.filter((id) => !G.meta.has(id));
    if (miss.length) {
      $("#g-mbody").style.opacity = ".5";
      await Promise.all(miss.map((id) => A().GravGetMetadata(id).then((m) => G.meta.set(id, m)).catch(() => {})));
      if (tok !== etok) return;
      $("#g-mbody").style.opacity = "";
      miss.forEach(updateMRow);
    }
    renderEditor();
  }
  function renderEditor() {
    const ms = selMeta();
    if (!ms.length) { $("#g-mbody").hidden = true; $("#g-mempty").hidden = false; return; }
    const single = ms.length === 1;
    headline(); cover();
    const grid = $("#g-form");
    grid.innerHTML = FIELDS.map(([k, label, span, ph, area]) => {
      const c = common(ms, (m) => m.tags[k] || "");
      const ch = ms.some((m) => (m.tags[k] || "") !== (m.source[k] || ""));
      const cls = `ginput${c.mixed ? " mixed" : ""}${ch ? " changed" : ""}`;
      const pl = c.mixed ? "Plusieurs valeurs" : ph || "";
      const ctl = area ? `<textarea class="${cls}" data-k="${k}" rows="${k === "lyrics" ? 4 : 2}" placeholder="${esc(pl)}">${esc(c.value)}</textarea>`
        : `<input class="${cls}" data-k="${k}" value="${esc(c.value)}" placeholder="${esc(pl)}" spellcheck="false">`;
      return `<div class="gf s${span}"><div class="gf-l"><label>${label}</label><button class="grev${ch ? " show" : ""}" data-rev="${k}" tabindex="-1">Rétablir</button></div>${ctl}</div>`;
    }).join("");
    $$("[data-k]", grid).forEach((el) => {
      const send = debounce(() => setField(el.dataset.k, el.value), 350);
      el.addEventListener("input", () => { el.classList.remove("mixed"); el.placeholder = ""; send(); });
    });
    $$("[data-rev]", grid).forEach((b) => (b.onclick = () => revert(b.dataset.rev)));
    const kv = $("#g-kv");
    $("#g-kv-add").hidden = !single;
    if (!single) kv.innerHTML = `<p class="gm-none">Les autres étiquettes s'affichent quand un seul fichier est sélectionné.</p>`;
    else {
      const m = ms[0], keys = Object.keys(m.tags).filter((k) => !FKEYS.has(k)).sort();
      kv.innerHTML = keys.length ? keys.map((k) => kvHTML(k, m.tags[k], (m.tags[k] || "") !== (m.source[k] || ""))).join("") : `<p class="gm-none">Aucune autre étiquette dans ce fichier.</p>`;
      bindKv();
    }
    tech(ms);
    $("#g-loud").innerHTML = "";
    $(".gloud").style.display = single ? "" : "none";
  }
  function headline() {
    const ms = selMeta();
    if (!ms.length) return;
    const it = G.items.get(ms[0].id);
    if (ms.length === 1) {
      $("#g-mkicker").textContent = it.info || "";
      $("#g-mtitle").textContent = ms[0].tags.title || stem(it.name);
      $("#g-martist").textContent = [ms[0].tags.artist, ms[0].tags.album].filter(Boolean).join(" — ") || "Artiste inconnu";
    } else {
      $("#g-mkicker").textContent = `${ms.length} fichiers sélectionnés`;
      const t = common(ms, (m) => m.tags.album || ""), a = common(ms, (m) => m.tags.artist || m.tags.album_artist || "");
      $("#g-mtitle").textContent = !t.mixed && t.value ? t.value : "Changement groupé";
      $("#g-martist").textContent = !a.mixed && a.value ? a.value : "Seuls les champs que vous modifiez changent.";
    }
  }
  function cover() {
    const ms = selMeta(), c = common(ms, (m) => m.cover || ""), st = common(ms, (m) => m.coverState);
    const box = $("#g-cover"), img = $("#g-cover-img");
    if (!c.mixed && c.value) { img.src = c.value; box.classList.add("has"); } else { img.removeAttribute("src"); box.classList.remove("has"); }
    $("#g-cover-empty").textContent = c.mixed ? "Pochettes différentes" : st.value === "removed" ? "Sans pochette" : "Aucune pochette";
    const b = $("#g-cover-badge");
    b.hidden = st.mixed || !["replaced", "removed"].includes(st.value);
    b.textContent = st.value === "replaced" ? "Nouvelle" : "Retirée";
    $("#g-cover-keep").hidden = !ms.some((m) => m.coverState === "replaced" || m.coverState === "removed");
    $("#g-cover-remove").disabled = ms.every((m) => m.coverState === "none" || m.coverState === "removed");
  }
  function tech(ms) {
    const t = $("#g-tech");
    if (ms.length > 1) {
      const dur = ms.reduce((s, m) => s + (m.tech.duration || 0), 0), size = ms.reduce((s, m) => s + (m.tech.size || 0), 0);
      t.innerHTML = [["Fichiers", ms.length], ["Durée totale", fmtLong(dur)], ["Taille totale", fmtSize(size)]].map(([k, v]) => `<div><small>${k}</small><b>${esc(v)}</b></div>`).join("");
      return;
    }
    const x = ms[0].tech;
    t.innerHTML = [["Conteneur", x.container], ["Codec", x.codec], ["Type", x.lossless ? "Sans perte" : "Avec perte"], ["Fréquence", x.rate], ["Canaux", x.channels],
      ["Résolution", x.bits], ["Débit", x.bitrate], ["Durée", fmtDur(x.duration)], ["Taille", fmtSize(x.size)]]
      .map(([k, v]) => `<div><small>${k}</small><b title="${esc(v || "")}">${esc(v || "—")}</b></div>`).join("") + `<div class="wide"><small>Original</small><b>${esc(x.path)}</b></div>`;
  }
  const kvHTML = (k, v, ch, isNew) => `<div class="gkv-row" data-key="${esc(k)}"><input class="ginput key" value="${esc(k)}" ${isNew ? 'placeholder="nom"' : "readonly"} spellcheck="false"><input class="ginput val${ch ? " changed" : ""}" value="${esc(v)}" placeholder="Valeur" spellcheck="false"><button class="ib" title="Retirer de la copie">${icon("x")}</button></div>`;
  function bindKv() {
    $$("#g-kv .gkv-row").forEach((row) => {
      const ke = row.querySelector(".key"), ve = row.querySelector(".val");
      const send = debounce(() => { const k = ke.value.trim(); if (!k) return; row.dataset.key = k; setField(k, ve.value); }, 400);
      ve.addEventListener("input", send);
      ke.addEventListener("change", send);
      row.querySelector("button").onclick = async () => {
        const k = row.dataset.key;
        if (k) { await A().GravUpdateMetadata({ ids: [...G.msel], set: {}, del: [k] }); selMeta().forEach((m) => delete m.tags[k]); }
        row.remove();
        if (!$("#g-kv .gkv-row")) $("#g-kv").innerHTML = `<p class="gm-none">Aucune autre étiquette dans ce fichier.</p>`;
      };
    });
  }
  $("#g-kv-add").onclick = () => {
    const kv = $("#g-kv"), e = kv.querySelector(".gm-none");
    if (e) e.remove();
    kv.insertAdjacentHTML("beforeend", kvHTML("", "", false, true));
    bindKv();
    kv.lastElementChild.querySelector(".key").focus();
  };
  async function setField(k, v) {
    const ids = [...G.msel];
    await A().GravUpdateMetadata({ ids, set: { [k]: v }, del: [] });
    selMeta().forEach((m) => { if (v === "") delete m.tags[k]; else m.tags[k] = v; });
    const ch = selMeta().some((m) => (m.tags[k] || "") !== (m.source[k] || ""));
    const el = $(`#g-form [data-k="${k}"]`); if (el) el.classList.toggle("changed", ch);
    const rv = $(`#g-form [data-rev="${k}"]`); if (rv) rv.classList.toggle("show", ch);
    if (["title", "artist", "album"].includes(k)) { headline(); ids.forEach(updateMRow); }
  }
  async function revert(k) {
    const ms = selMeta();
    await Promise.all(ms.map((m) => A().GravUpdateMetadata({ ids: [m.id], set: m.source[k] != null ? { [k]: m.source[k] } : {}, del: m.source[k] == null ? [k] : [] })));
    ms.forEach((m) => { if (m.source[k] != null) m.tags[k] = m.source[k]; else delete m.tags[k]; });
    renderEditor();
    ms.forEach((m) => updateMRow(m.id));
  }
  async function refetch(ids) {
    await Promise.all(ids.map((id) => A().GravGetMetadata(id).then((m) => G.meta.set(id, m)).catch(() => G.meta.delete(id))));
    ids.forEach(updateMRow);
    if (G.tab === "tags") renderEditor();
    mhead();
  }
  $("#g-cover-pick").onclick = async () => {
    const p = await A().GravChooseCover();
    if (!p || !p.path) return;
    await A().GravUpdateMetadata({ ids: [...G.msel], set: {}, del: [], cover: "replace", coverPath: p.path });
    selMeta().forEach((m) => { m.cover = p.dataUrl; m.coverState = "replaced"; updateMRow(m.id); });
    cover();
  };
  $("#g-cover-remove").onclick = async () => {
    await A().GravUpdateMetadata({ ids: [...G.msel], set: {}, del: [], cover: "remove" });
    selMeta().forEach((m) => { m.cover = ""; m.coverState = "removed"; updateMRow(m.id); });
    cover();
  };
  $("#g-cover-keep").onclick = async () => { await A().GravUpdateMetadata({ ids: [...G.msel], set: {}, del: [], cover: "keep" }); refetch([...G.msel]); };
  $("#g-tool-name").onclick = async () => {
    const ms = selMeta();
    await Promise.all(ms.map((m) => { const t = stem(G.items.get(m.id).name); m.tags.title = t; return A().GravUpdateMetadata({ ids: [m.id], set: { title: t }, del: [] }); }));
    renderEditor(); ms.forEach((m) => updateMRow(m.id));
    toast(`Titre repris du nom de ${plural(ms.length, "fichier")}.`);
  };
  $("#g-tool-num").onclick = async () => {
    const ids = G.order.filter((id) => G.msel.has(id)), n = ids.length;
    await Promise.all(ids.map((id, i) => { const v = `${i + 1}/${n}`, m = G.meta.get(id); if (m) m.tags.track = v; return A().GravUpdateMetadata({ ids: [id], set: { track: v }, del: [] }); }));
    renderEditor();
    toast(`${plural(n, "piste")} numérotée${n > 1 ? "s" : ""} dans l'ordre de la liste.`);
  };
  $("#g-tool-clear").onclick = async () => {
    const ok = await modal("Vider toutes les étiquettes des copies ?", `<p>Les copies des fichiers sélectionnés seront converties sans étiquettes. Vous pouvez revenir en arrière avec « Annuler les changements ».</p><p class="gm-lock">${icon("lock")}<span>Les originaux gardent toutes leurs étiquettes.</span></p>`,
      [{ label: "Annuler", value: false, safe: true }, { label: "Vider les étiquettes", primary: true, value: true }]);
    if (!ok) return;
    const ids = [...G.msel];
    await A().GravResetMetadata(ids);
    await A().GravUpdateMetadata({ ids, set: {}, del: [], clearAll: true });
    refetch(ids);
  };
  $$("#g-mtabs button").forEach((b) => (b.onclick = () => {
    $$("#g-mtabs button").forEach((x) => x.classList.toggle("on", x === b));
    $$(".gtab").forEach((p) => p.classList.toggle("on", p.id === "g-tab-" + b.dataset.t));
  }));
  $("#g-loud-btn").onclick = async () => {
    const [id] = [...G.msel], btn = $("#g-loud-btn");
    btn.disabled = true;
    $("#g-loud").innerHTML = `<span class="gshim" style="width:160px"></span>`;
    try {
      const l = await A().GravMeasureLoudness(id);
      const f = (v) => (v === "-inf" ? "−∞" : Number(v).toLocaleString(I18N.locale(), { minimumFractionDigits: 1, maximumFractionDigits: 1 }).replace("-", "−"));
      $("#g-loud").innerHTML = `<div><b>${f(l.I)}</b><small>LUFS</small></div><div><b>${f(l.TP)}</b><small>dBTP</small></div><div><b>${f(l.LRA)}</b><small>LU</small></div>`;
    } catch (err) { $("#g-loud").innerHTML = ""; toast("Mesure impossible : " + esc(err), "err"); }
    btn.disabled = false;
  };

  /* ------------------------------------------------------------ Paramètres */
  function renderSettings() {
    $("#g-jobs").textContent = G.cfg.jobs;
    $("#g-set-sound").checked = !!G.cfg.sound;
    $("#g-set-open").checked = !!G.cfg.openFolder;
  }
  const maxJobs = () => Math.max(2, Math.min(8, G.cpus));
  $("#g-jobs-dec").onclick = () => { G.cfg.jobs = Math.max(1, G.cfg.jobs - 1); renderSettings(); saveCfg(); };
  $("#g-jobs-inc").onclick = () => { G.cfg.jobs = Math.min(maxJobs(), G.cfg.jobs + 1); renderSettings(); saveCfg(); };
  $("#g-set-sound").onchange = (e) => { G.cfg.sound = e.target.checked; saveCfg(); };
  $("#g-set-open").onchange = (e) => { G.cfg.openFolder = e.target.checked; saveCfg(); };

  /* ------------------------------------------------------------ Clavier */
  document.addEventListener("keydown", (e) => {
    if (modalOpen()) {
      if (e.key === "Escape") { e.stopPropagation(); closeModal(undefined); }
      return;
    }
    if (S.view !== "gravure" || e.target.closest("input, textarea, select")) return;
    if (G.tab === "copies") {
      if (e.key === "Delete" && G.sel.size) { e.preventDefault(); removeItems([...G.sel]); }
      if (e.key.toLowerCase() === "a" && modKey(e)) { e.preventDefault(); G.sel = new Set(G.order); rowEls.forEach((el) => el.classList.add("sel")); }
    } else if (e.key.toLowerCase() === "a" && modKey(e)) { e.preventDefault(); G.msel = new Set(G.order); renderMList(); loadEditor(); }
  }, true);

  /* ------------------------------------------------------------ Événements */
  function bind() {
    const on = (n, fn) => rt().EventsOn("grav:" + n, fn);
    on("engine", (e) => { G.engine = !!e.ok; updateRun(); });
    on("items:added", (d) => {
      const added = d.items || [];
      added.forEach((it) => { G.items.set(it.id, it); G.order.push(it.id); });
      if (d.requested && !d.found) toast("Aucun fichier audio ou vidéo reconnu.", "err");
      else if (d.found && !added.length) toast("Ces fichiers sont déjà dans la liste de conversion.");
      else if (added.length) toast(`${plural(added.length, "fichier ajouté", "fichiers ajoutés")} au Convertisseur. Rien n'est converti avant votre confirmation.`, "", S.view !== "gravure" ? { label: "Voir", fn: () => open() } : null);
      G.last = null;
      renderRows();
      if (G.tab === "tags") renderMList();
      checkOut();
    });
    on("item", (it) => {
      const prev = G.items.get(it.id);
      if (!prev) return;
      G.items.set(it.id, it);
      updateRow(it.id);
      if (prev.edited !== it.edited || prev.info !== it.info) { updateMRow(it.id); mhead(); $("#g-edited").hidden = !G.order.some((id) => G.items.get(id).edited); }
      if (prev.probed !== it.probed || prev.size !== it.size) counts(); else updateRun();
    });
    on("batch:start", () => {
      G.running = true; G.last = null;
      G.batch = new Set(G.order.filter((id) => ["pending", "running"].includes(G.items.get(id).state)));
      G.batch.forEach(updateRow);
      $$("#g-panel .gpanel-scroll select, #g-panel .gpanel-scroll input, #g-panel .gpanel-scroll button").forEach((el) => (el.disabled = true));
      updateRun();
    });
    on("batch:done", (s) => {
      G.running = false; G.last = s;
      $$("#g-panel .gpanel-scroll select, #g-panel .gpanel-scroll input, #g-panel .gpanel-scroll button").forEach((el) => (el.disabled = false));
      renderFormat();
      G.order.forEach(updateRow);
      updateRun();
      const parts = [plural(s.ok, "copie convertie", "copies converties")];
      if (s.errors) parts.push(plural(s.errors, "erreur"));
      if (s.skipped) parts.push(plural(s.skipped, "pas convertie", "pas converties"));
      toast(parts.join(", ") + ".", s.errors ? "err" : "", s.lastOut ? { label: "Afficher", fn: () => A().GravReveal(s.lastOut) } : null, 7000);
      if (G.cfg.sound && (s.ok || s.errors)) chime(s.errors > 0);
    });
  }

  function open(tab) { setView("gravure"); if (tab) setTab(tab); }

  async function boot() {
    const d = await A().GravInit();
    G.formats = d.formats || [];
    G.norms = d.norms || [];
    G.cfg = d.config || {};
    G.cpus = d.cpus || 4;
    G.engine = !!d.engineReady;
    G.running = !!d.running;
    buildFormatUI();
    renderFormat();
    renderSettings();
    (d.items || []).forEach((it) => { G.items.set(it.id, it); G.order.push(it.id); });
    renderRows();
    bind();
    checkOut();
  }

  return {
    boot, open,
    running: () => G.running,
    // depuis la bibliothèque : ajoute à la liste, ne lance rien
    addTracks: (tracks) => { const ids = tracks.map((t) => t.id); if (ids.length) A().GravAddTracks(ids); },
    addPaths: (paths) => A().GravAddPaths(paths),
    confirmQuit: () => modal("Une conversion est en cours", `<p>Si vous quittez maintenant, la copie en cours sera effacée (c'est une copie inachevée). Les copies déjà converties sont gardées.</p><p class="gm-lock">${icon("lock")}<span>Vos originaux ne sont pas touchés.</span></p>`,
      [{ label: "Continuer la conversion", value: false, safe: true }, { label: "Quitter", primary: true, value: true }]),
  };
})();

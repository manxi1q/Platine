// Simule les liaisons Wails dans un navigateur (développement seulement).
(function () {
  const call = (name) => async (...args) => {
    const r = await fetch("/api/" + name, { method: "POST", body: JSON.stringify(args) });
    const j = await r.json();
    if (j.error) throw j.error;
    return j.result;
  };
  window.go = { main: { App: new Proxy({}, { get: (_, k) => call(k) }) } };
  const L = {};
  const es = new EventSource("/events");
  es.onmessage = (e) => { const m = JSON.parse(e.data); (L[m.name] || []).forEach((f) => f(m.data)); };
  window.runtime = {
    EventsOn: (n, f) => { (L[n] = L[n] || []).push(f); },
    OnFileDrop: () => {}, WindowMinimise() {}, WindowToggleMaximise() {}, Quit() {},
  };
})();

// view.html: load one question from this app's /api (never Online_Bank directly) and show it.
// URL: /view?id=<id or num_id>&mode=practice|review&tries=auto|1|2|3&shuffle=0&meta=1[&pos=3&total=12]
// tries=auto (the default): one try per hint, plus the first (the hint ladder, qcheck.js).
// Inside the workbench (an iframe) it reports student events and Previous / Next to the parent
// with postMessage: {source: "qv", name, detail}. A real app would send them to its analytics.
"use strict";

(() => {
  const data = JSON.parse(document.getElementById("qv-data").textContent);
  const t = (key, vars) => {
    let s = data.i18n[key] || key;
    for (const [k, v] of Object.entries(vars || {})) s = s.replace(`{${k}}`, v);
    return s;
  };
  const params = new URLSearchParams(location.search);
  const main = document.getElementById("view");
  const embedded = window.parent !== window;
  const post = (name, detail) => { if (embedded) window.parent.postMessage({ source: "qv", name, detail }, location.origin); };

  function status(text, isError) {
    main.replaceChildren(Object.assign(document.createElement("p"), { className: `view-status${isError ? " error" : ""}`, textContent: text }));
  }

  const pos = Number(params.get("pos")), total = Number(params.get("total"));
  if (embedded && total > 1) {
    const nav = document.getElementById("view-nav");
    nav.hidden = false;
    document.getElementById("view-pos").textContent = t("q.of", { i: pos, n: total });
    for (const b of nav.querySelectorAll(".nav-btn")) {
      const dir = Number(b.dataset.dir);
      b.disabled = (dir < 0 && pos <= 1) || (dir > 0 && pos >= total);
      b.addEventListener("click", () => post("navigate", { dir }));
    }
  }

  async function load() {
    const id = params.get("id");
    if (!id) return status(t("stage.empty"));
    let resp, body;
    try {
      resp = await fetch(`/api/questions/${encodeURIComponent(id)}`, { headers: { Accept: "application/json" } });
      body = await resp.json();
    } catch (e) {
      return status(t("error.load", { error: e.message }), true);
    }
    // 410: the question was withdrawn (stop showing it); 404: no such question
    if (resp.status === 410) return status(t("meta.retired"), true);
    if (resp.status === 404) return status(t("meta.not_found"), true);
    if (!resp.ok) return status(t("error.load", { error: (body.error && body.error.message) || resp.status }), true);
    QView.mount(main, body.data, {
      mode: params.get("mode") === "review" ? "review" : "practice",
      tries: Number(params.get("tries")) || undefined,
      shuffle: params.get("shuffle") === "1",
      showMeta: params.get("meta") !== "0",
      t, labels: data.labels,
      onEvent: (name, detail) => post(name, detail),
    });
    document.title = `${body.data.id} · ${t("app.title")}`;
  }

  load();
})();

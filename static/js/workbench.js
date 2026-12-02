// The workbench (index.html): browse the curriculum, list questions, preview one on a device.
// Everything goes through this app's /api, which forwards to Online_Bank with the key (server side).
"use strict";

(() => {
  const data = JSON.parse(document.getElementById("qv-data").textContent);
  const t = (key, vars) => {
    let s = data.i18n[key] || key;
    for (const [k, v] of Object.entries(vars || {})) s = s.replace(`{${k}}`, v);
    return s;
  };
  const $ = (id) => document.getElementById(id);
  const el = (tag, props, ...kids) => { const e = Object.assign(document.createElement(tag), props || {}); e.append(...kids.filter((k) => k != null)); return e; };

  // CSS pixel sizes (portrait). "fit" fills the stage.
  const DEVICES = {
    phone_s: { w: 360, h: 740, kind: "phone" }, phone: { w: 390, h: 844, kind: "phone" },
    tablet: { w: 820, h: 1180, kind: "tablet" }, laptop: { w: 1366, h: 768, kind: "laptop" },
    desktop: { w: 1920, h: 1080, kind: "desktop" }, fit: { kind: "fit" },
  };

  const saved = (() => { try { return JSON.parse(localStorage.getItem("qv-settings")) || {}; } catch (e) { return {}; } })();
  const state = {
    device: saved.device in DEVICES ? saved.device : "phone", rotated: !!saved.rotated,
    mode: saved.mode === "review" ? "review" : "practice", tries: saved.tries || "auto", shuffle: !!saved.shuffle,
    meta: saved.meta !== false, node: null, questions: [], cursor: null, current: -1,
  };
  const save = () => { try { localStorage.setItem("qv-settings", JSON.stringify({ device: state.device, rotated: state.rotated, mode: state.mode, tries: state.tries, shuffle: state.shuffle, meta: state.meta })); } catch (e) { /* private mode */ } };

  async function api(path, params) {
    const qs = new URLSearchParams(Object.entries(params || {}).filter(([, v]) => v !== "" && v != null));
    const resp = await fetch(`/api/${path}${qs.toString() ? "?" + qs : ""}`, { headers: { Accept: "application/json" } });
    const body = await resp.json().catch(() => ({}));
    if (!resp.ok) throw new Error((body.error && body.error.message) || resp.statusText);
    return body;
  }

  // --- the URL keeps the place: ?node=...&q=... (shareable) -------------------------------
  function setUrl() {
    const u = new URL(location.href);
    u.searchParams.delete("lang");
    state.node ? u.searchParams.set("node", state.node) : u.searchParams.delete("node");
    const q = state.questions[state.current];
    q ? u.searchParams.set("q", q.id) : u.searchParams.delete("q");
    history.replaceState(null, "", u);
  }

  // --- curriculum ----------------------------------------------------------------------------
  async function openNode(pathId, selectId) {
    state.node = pathId;
    const crumbs = $("crumbs"), nodes = $("nodes");
    nodes.replaceChildren(el("li", { className: "muted small", textContent: t("list.loading") }));
    try {
      if (!pathId) {
        crumbs.replaceChildren();
        const res = await api("cco/standards");
        showNodes(res.data);
        clearQuestions();
        setUrl();
        return;
      }
      const [node, kids] = await Promise.all([api(`cco/nodes/${encodeURIComponent(pathId)}`), api(`cco/nodes/${encodeURIComponent(pathId)}/children`)]);
      crumbs.replaceChildren(
        el("button", { type: "button", className: "crumb", textContent: t("nav.home"), onclick: () => openNode(null) }),
        ...node.data.breadcrumbs.map((b, i, all) => el("button", {
          type: "button", className: `crumb${i === all.length - 1 ? " current" : ""}`, textContent: b.name,
          onclick: () => openNode(b.path_id),
        })));
      showNodes(kids.data);
      await loadQuestions(true, selectId);
    } catch (e) {
      nodes.replaceChildren(el("li", { className: "error small", textContent: t("error.load", { error: e.message }) }));
    }
  }

  function showNodes(list) {
    $("nodes").replaceChildren(...list.map((n) => el("li", {},
      el("button", { type: "button", className: `node${n.is_lo ? " lo" : ""}`, onclick: () => openNode(n.path_id) },
        el("span", { className: "node-name", textContent: n.name }),
        el("span", { className: "node-count", textContent: n.question_count })))));
  }

  // --- questions -----------------------------------------------------------------------------
  function clearQuestions() {
    state.questions = [];
    state.cursor = null;
    $("questions").replaceChildren();
    $("q-count").textContent = "";
    $("more-btn").hidden = true;
    $("list-status").textContent = t("list.pick_node");
    $("list-status").hidden = false;
  }

  async function loadQuestions(fresh, selectId) {
    if (fresh) clearQuestions();
    $("list-status").hidden = false;
    $("list-status").textContent = t("list.loading");
    try {
      const res = await api("questions", { node: state.node, type: $("f-type").value, difficulty: $("f-difficulty").value,
                                           limit: 50, cursor: fresh ? "" : state.cursor });
      state.questions.push(...res.data);
      state.cursor = res.meta.next_cursor;
      $("more-btn").hidden = !state.cursor;
      $("q-count").textContent = t("list.count", { n: state.questions.length + (state.cursor ? "+" : "") });
      $("list-status").hidden = state.questions.length > 0;
      $("list-status").textContent = t("list.empty");
      renderList();
      if (selectId) {
        const i = state.questions.findIndex((q) => q.id === selectId || String(q.num_id) === selectId);
        if (i >= 0) select(i, false);
      } else if (fresh) {
        setUrl();
      }
    } catch (e) {
      $("list-status").textContent = t("error.load", { error: e.message });
    }
  }

  function renderList() {
    const list = $("questions");
    list.replaceChildren(...state.questions.map((q, i) => {
      const text = q.type === "fill_blank" ? QRender.blanks(q.content.question) : QRender.text(q.content.question);
      return el("li", {}, el("button", {
        type: "button", className: `q-item${i === state.current ? " active" : ""}`, onclick: () => select(i, true),
      },
      el("span", { className: "q-item-top" },
        el("b", { textContent: `${i + 1}` }),
        el("span", { className: "chip", textContent: data.labels.types[q.type] || q.type }),
        el("span", { className: `diff d-${q.difficulty}`, textContent: t(`difficulty.${q.difficulty}`) })),
      Object.assign(el("span", { className: "q-item-text", dir: q.language === "en" ? "ltr" : "rtl" }), { innerHTML: text })));
    }));
    QRender.renderMath(list);
  }

  function select(i, closeDrawer) {
    state.current = i;
    document.querySelectorAll(".q-item").forEach((b, j) => b.classList.toggle("active", j === i));
    const active = document.querySelector(".q-item.active");
    if (active) active.scrollIntoView({ block: "nearest" });
    loadFrame();
    setUrl();
    if (closeDrawer) drawer(false);
  }

  // --- the device stage ----------------------------------------------------------------------
  function viewUrl() {
    const q = state.questions[state.current];
    if (!q) return null;
    const p = new URLSearchParams({ id: q.id, mode: state.mode, tries: state.tries, shuffle: state.shuffle ? 1 : 0,
                                    meta: state.meta ? 1 : 0, pos: state.current + 1, total: state.questions.length, lang: data.lang });
    return `/view?${p}`;
  }

  function loadFrame() {
    const url = viewUrl();
    $("device").hidden = !url;
    $("stage-empty").hidden = !!url;
    $("open-btn").href = url ? url.replace(/&pos=\d+&total=\d+/, "") : "#";
    if (url) $("frame").src = url;
    layout();
  }

  function layout() {
    const d = DEVICES[state.device];
    const device = $("device"), stage = $("stage");
    device.className = `device ${d.kind}${state.rotated ? " rotated" : ""}`;
    document.querySelectorAll("#devices button").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.device === state.device)));
    document.querySelectorAll("#modes button").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.mode === state.mode)));
    $("rotate-btn").disabled = d.kind === "fit";
    if (d.kind === "fit") {
      device.style.width = device.style.height = "";
      $("frame").style.cssText = "";
      $("device-size").textContent = "";
      return;
    }
    const w = state.rotated ? d.h : d.w, h = state.rotated ? d.w : d.h;
    // Scale the frame down to fit the stage: the page inside still sees the real CSS width,
    // so its media queries behave as on the device.
    const pad = 28, bezel = d.kind === "phone" ? 24 : d.kind === "tablet" ? 32 : 16;
    const scale = Math.min(1, (stage.clientWidth - pad - bezel) / w, (stage.clientHeight - pad - bezel) / h);
    const frame = $("frame");
    frame.style.width = `${w}px`;
    frame.style.height = `${h}px`;
    frame.style.transform = `scale(${scale})`;
    device.style.width = `${w * scale + bezel}px`;
    device.style.height = `${h * scale + bezel}px`;
    $("device-size").textContent = `${w} × ${h} · ${Math.round(scale * 100)}%`;
  }

  // --- events from the question page --------------------------------------------------------
  window.addEventListener("message", (ev) => {
    if (ev.origin !== location.origin || ev.source !== $("frame").contentWindow) return;
    const msg = ev.data || {};
    if (msg.source !== "qv") return;
    if (msg.name === "navigate") {
      const i = state.current + msg.detail.dir;
      if (i >= 0 && i < state.questions.length) select(i, false);
      return;
    }
    const d = msg.detail || {};
    const time = new Date().toLocaleTimeString("en-GB");
    const summary = { try: d.try, correct: d.correct, outcome: d.outcome, hints_used: d.hints_used, ms: d.ms };
    if (d.answer !== undefined) summary.answer = d.answer;
    if (d.hint !== undefined) Object.assign(summary, { hint: d.hint, auto: d.auto });
    if (d.score !== undefined) summary.score = d.score;
    $("events-log").prepend(el("li", {}, el("time", { textContent: time }), el("b", { textContent: msg.name }),
      el("code", { textContent: JSON.stringify(summary) })));
    $("events-count").textContent = $("events-log").children.length;
  });
  $("events-clear").addEventListener("click", () => { $("events-log").replaceChildren(); $("events-count").textContent = "0"; });

  // --- controls -----------------------------------------------------------------------------
  document.querySelectorAll("#devices button").forEach((b) => b.addEventListener("click", () => { state.device = b.dataset.device; save(); layout(); }));
  $("rotate-btn").addEventListener("click", () => { state.rotated = !state.rotated; save(); layout(); });
  document.querySelectorAll("#modes button").forEach((b) => b.addEventListener("click", () => { state.mode = b.dataset.mode; save(); loadFrame(); }));
  $("o-tries").value = String(state.tries);
  $("o-shuffle").checked = state.shuffle;
  $("o-meta").checked = state.meta;
  $("o-tries").addEventListener("change", (e) => { state.tries = e.target.value === "auto" ? "auto" : Number(e.target.value); save(); loadFrame(); });
  $("o-shuffle").addEventListener("change", (e) => { state.shuffle = e.target.checked; save(); loadFrame(); });
  $("o-meta").addEventListener("change", (e) => { state.meta = e.target.checked; save(); loadFrame(); });
  $("f-type").addEventListener("change", () => state.node && loadQuestions(true));
  $("f-difficulty").addEventListener("change", () => state.node && loadQuestions(true));
  $("more-btn").addEventListener("click", () => loadQuestions(false));
  new ResizeObserver(layout).observe($("stage"));

  // the sidebar is a drawer on narrow screens
  function drawer(open) {
    document.body.classList.toggle("drawer-open", open);
    $("menu-btn").setAttribute("aria-expanded", String(open));
    $("scrim").hidden = !open;
  }
  $("menu-btn").addEventListener("click", () => drawer(!document.body.classList.contains("drawer-open")));
  $("close-btn").addEventListener("click", () => drawer(false));
  $("scrim").addEventListener("click", () => drawer(false));
  document.addEventListener("keydown", (e) => { if (e.key === "Escape") drawer(false); });

  const start = new URLSearchParams(location.search);
  layout();
  openNode(start.get("node"), start.get("q"));
})();

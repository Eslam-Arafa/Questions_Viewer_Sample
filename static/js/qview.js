/*
 * qview.js — one Online_Bank question on screen, in two modes:
 *
 *   practice  the student answers: choose / type, Check, limited tries; each wrong try unlocks a hint,
 *             feedback after each try, then the full solution (docs/ux-recommendations.md)
 *   review    the answer key: everything at once, as teachers saw it in Q_Reviewer
 *
 *   const view = QView.mount(element, question, {
 *     mode: "practice", tries: undefined,  // undefined = automatic: one per hint + 1
 *     shuffle: false,                   // the answer key also shows type, style, levels, ID, JSON
 *     t: (key, vars) => text,           // the app's UI strings (static/i18n/*.json)
 *     labels: {...},                    // type / level names (viewer/registry.py)
 *     onEvent: (name, detail) => {},    // answer_checked, hint_shown, answer_revealed, ...
 *   });
 *   view.destroy();
 *
 * Needs qrender.js and qcheck.js; KaTeX (+ mhchem, auto-render) for math.
 */
(function (root) {
  "use strict";
  const R = root.QRender;
  const C = root.QCheck;

  // Words inside the question, in the question's own language (not the app's).
  const Q_WORDS = {
    ar: { letters: ["أ", "ب", "ج", "د", "هـ", "و", "ز", "ح"], true: "صح", false: "خطأ", fact: "حقيقة", opinion: "رأي" },
    en: { letters: ["A", "B", "C", "D", "E", "F", "G", "H"], true: "True", false: "False", fact: "Fact", opinion: "Opinion" },
  };

  function h(tag, attrs, ...children) {
    const el = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs || {})) {
      if (v === null || v === undefined || v === false) continue;
      if (k === "html") el.innerHTML = v; // only ever HTML made by QRender (escaped)
      else if (k === "class") el.className = v;
      else if (k.startsWith("on")) el.addEventListener(k.slice(2), v);
      else el.setAttribute(k, v === true ? "" : v);
    }
    for (const c of children.flat()) if (c !== null && c !== undefined && c !== false) el.append(c);
    return el;
  }

  // replaceChildren() would print null as "null": drop empty children first
  const put = (el, ...children) => el.replaceChildren(...children.flat().filter((c) => c !== null && c !== undefined && c !== false && c !== ""));

  function shuffled(list) {
    const a = list.slice();
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  }

  function mount(host, q, opts) {
    const o = { mode: "practice", tries: undefined, shuffle: false, onEvent: () => {}, ...opts };
    const t = o.t || ((k) => k);
    const labels = o.labels || { types: {}, levels: {}, level_order: {}, difficulties: [] };
    const c = q.content || {};
    const qlang = q.language === "en" ? "en" : "ar";
    const qdir = qlang === "ar" ? "rtl" : "ltr";
    const words = Q_WORDS[qlang];
    const review = o.mode === "review";
    const started = Date.now();
    let session = C.start(q, { tries: o.tries });
    let answer = null;

    const emit = (name, extra) => o.onEvent(name, {
      question_id: q.id, num_id: q.num_id, version: q.version, type: q.type, mode: o.mode,
      try: session.tries.length, hints_used: session.hintsShown, outcome: C.outcome(session),
      ms: Date.now() - started, ...extra,
    });

    // --- header: type, style, levels --------------------------------------------------------
    function meta() {
      const order = labels.difficulties || [];
      const step = order.indexOf(q.difficulty);
      const level = (labels.levels[q.cognitive.framework] || {})[q.cognitive.level] || q.cognitive.level;
      return h("header", { class: "qv-meta" },
        h("span", { class: "chip" }, labels.types[q.type] || q.type),
        h("span", { class: "chip" }, t(`style.${q.style}`)),
        h("span", { class: "level-badge difficulty" }, h("span", { class: "level-name" }, t("q.difficulty")),
          h("b", {}, t(`difficulty.${q.difficulty}`)),
          h("span", { class: "level-meter", "aria-hidden": "true" }, order.map((_, i) => h("i", { class: i <= step ? "on" : "" })))),
        h("span", { class: "level-badge cognitive" }, h("span", { class: "level-name" }, t("q.level")), h("b", {}, level)),
        review ? h("code", { class: "qv-id", dir: "ltr", title: t("meta.id") }, `${q.id} · v${q.version}`) : null);
    }

    // --- the question -----------------------------------------------------------------------
    function figure() {
      const f = c.figure;
      if (!f || !(f.svg || f.url)) return null;
      // The API recommends the figure's URL; when it can't load (e.g. behind Cloudflare Access)
      // the same drawing is in `svg`, shown as an image so nothing in it can run.
      const img = h("img", { src: f.url || R.svgSrc(f.svg), alt: f.alt_text || "", width: f.width, height: f.height,
                             title: t("q.figure_zoom"), loading: "lazy" });
      if (f.url && f.svg) img.addEventListener("error", () => { img.src = R.svgSrc(f.svg); }, { once: true });
      const fig = h("figure", { class: "qv-figure" }, img, f.caption ? h("figcaption", { html: R.text(f.caption) }) : null);
      img.addEventListener("click", () => fig.classList.toggle("zoomed"));
      return fig;
    }

    // "Choose one" repeats the question's own header ("اختر الإجابة الصحيحة"), so it shows only when
    // there is none; for multiple choice it always shows: it says there can be several answers.
    function instruction() {
      if (q.type === "mcq_single" || q.type === "true_false") return c.question_header ? null : t("q.choose_one");
      if (q.type === "mcq_multiple") {
        return q.style === "select_exactly_n" ? t("q.choose_n", { n: C.correctIndexes(q).length }) : t("q.choose_many");
      }
      return null;
    }

    // --- answer area --------------------------------------------------------------------------
    const name = `qv-${q.num_id}-${Math.random().toString(36).slice(2, 7)}`;
    let choiceEls = []; // {li, input, value}
    let blankEls = {}; // number -> {field, input, mark}

    function choice(value, letter, textHtml, multiple) {
      const input = h("input", { type: multiple ? "checkbox" : "radio", name, value: String(value) });
      const li = h("li", { class: "qv-opt" },
        h("label", {}, input, letter ? h("span", { class: "qv-letter", "aria-hidden": "true" }, letter) : null,
          h("span", { class: "qv-opt-text", html: textHtml }), h("span", { class: "qv-mark" })),
        h("div", { class: "qv-why", hidden: true }));
      choiceEls.push({ li, input, value });
      return li;
    }

    function answerArea() {
      choiceEls = [];
      blankEls = {};
      if (q.type === "mcq_single" || q.type === "mcq_multiple") {
        const order = (c.options || []).map((_, i) => i);
        const shown = o.shuffle ? shuffled(order) : order;
        // short options (numbers, single words) sit two per row on wider screens
        const short = c.options.every((x) => R.cleanText(x.text).length <= 24) && c.options.length % 2 === 0;
        return h("ol", { class: `qv-options${short ? " short" : ""}`, role: q.type === "mcq_single" ? "radiogroup" : "group" },
          shown.map((i, pos) => choice(i, words.letters[pos] || pos + 1, R.text(c.options[i].text), q.type === "mcq_multiple")));
      }
      if (q.type === "true_false") {
        const fact = q.style === "fact_or_opinion";
        return h("ol", { class: "qv-options qv-tf", role: "radiogroup" },
          choice(true, "", R.text(fact ? words.fact : words.true)),
          choice(false, "", R.text(fact ? words.opinion : words.false)));
      }
      if (q.type === "fill_blank") {
        return h("div", { class: "qv-blanks" }, (c.blanks || []).map((b) => {
          const input = h("input", { type: "text", dir: "auto", autocomplete: "off", autocapitalize: "off", spellcheck: "false",
                                     enterkeyhint: "done", "aria-label": t("q.blank_n", { n: b.number }),
                                     placeholder: b.hint ? t("q.starts_with", { h: b.hint }) : t("q.type_answer") });
          const mark = h("span", { class: "qv-mark" });
          const field = h("label", { class: "qv-blank-field", "data-n": b.number },
            h("span", { class: "qv-blank-label" }, `(${b.number})`), input, mark, h("span", { class: "qv-blank-answer", hidden: true }));
          input.addEventListener("focus", () => highlightBlank(b.number, true));
          input.addEventListener("blur", () => highlightBlank(b.number, false));
          blankEls[b.number] = { field, input, mark };
          return field;
        }));
      }
      return null;
    }

    function highlightBlank(n, on) {
      article.querySelectorAll(`.qv-question .blank[data-blank="${n}"]`).forEach((b) => b.classList.toggle("active", on));
    }

    function readAnswer() {
      if (q.type === "mcq_single") {
        const on = choiceEls.find((x) => x.input.checked);
        return on ? on.value : null;
      }
      if (q.type === "mcq_multiple") return choiceEls.filter((x) => x.input.checked).map((x) => x.value);
      if (q.type === "true_false") {
        const on = choiceEls.find((x) => x.input.checked);
        return on ? on.value : null;
      }
      const out = {};
      for (const [n, b] of Object.entries(blankEls)) out[n] = b.input.value;
      return out;
    }

    // --- build ------------------------------------------------------------------------------
    const feedback = h("div", { class: "qv-feedback", role: "status", "aria-live": "polite", hidden: true });
    const hints = h("div", { class: "qv-hints", "aria-live": "polite" });
    const solution = h("section", { class: "qv-solution", hidden: true });
    const hintBtn = h("button", { type: "button", class: "btn qv-hint-btn" });
    // The Check button sits in the action bar, outside the form, and still submits it (form="..."),
    // so Enter in an answer field checks too.
    const checkBtn = h("button", { type: "submit", class: "btn primary qv-check", form: `${name}-form` }, t("q.check"));
    const retryBtn = h("button", { type: "button", class: "btn qv-retry", hidden: true }, t("q.retry"));
    const giveUpBtn = h("button", { type: "button", class: "btn link qv-giveup", hidden: true }, t("q.show_answer"));
    const triesPill = h("span", { class: "qv-tries", "aria-live": "polite" });
    const form = h("form", { class: "qv-form", id: `${name}-form`, novalidate: true });
    const article = h("article", { class: `qv ${review ? "is-review" : "is-practice"}`, "data-type": q.type,
                                   "data-figure": c.figure && (c.figure.svg || c.figure.url) ? "" : null });

    const body = h("div", { class: "qv-body", dir: qdir, lang: qlang },
      c.question_header ? h("p", { class: "qv-header", html: R.text(c.question_header) }) : null,
      h("div", { class: "qv-question", html: q.type === "fill_blank" ? R.blanks(c.question) : R.text(c.question) }),
      figure());

    function build() {
      put(form, 
        instruction() ? h("p", { class: "qv-instruction" }, instruction()) : null,
        h("div", { dir: qdir, lang: qlang }, answerArea()));
      put(article, 
        // Students never see the question's metadata (type, style, difficulty, cognitive level, ID):
        // it is for teachers and developers (docs/ux-recommendations.md §5)
        review ? meta() : "",
        // hints sit between the question and the answers: read the hint, then the options right under it
        body, hints, form, solution,
        // the feedback sits in the sticky action bar: right after "Check" it is in view, under the thumb
        review ? jsonDetails() : h("footer", { class: "qv-actions" }, feedback,
          h("div", { class: "qv-actions-side" }, hintBtn, triesPill),
          h("div", { class: "qv-actions-main" }, giveUpBtn, retryBtn, checkBtn)));
    }
    form.addEventListener("input", () => onInput());
    form.addEventListener("change", () => onInput());

    function jsonDetails() {
      return h("details", { class: "qv-json" }, h("summary", {}, t("meta.json")),
        h("pre", { dir: "ltr" }, JSON.stringify(q, null, 2)));
    }

    // --- practice flow ----------------------------------------------------------------------
    function refresh() {
      answer = readAnswer();
      // The hint ladder (qcheck.js): a wrong try unlocks the next hint, shown automatically. Before
      // that the button is a locked promise; on a one-try question tip1 opens on request.
      const left = C.hintsLeft(session, q);
      const onRequest = C.hintOnRequest(session, q);
      hintBtn.hidden = session.done || left <= 0;
      hintBtn.disabled = !onRequest;
      hintBtn.classList.toggle("locked", !onRequest);
      if (onRequest) hintBtn.replaceChildren("💡 ", t("q.hint"));
      else hintBtn.replaceChildren("🔒 ", session.hintsShown === 0 ? t("q.hint_locked") : t("q.hint_locked_next", { n: session.hintsShown + 1 }));
      checkBtn.hidden = session.done;
      checkBtn.disabled = !C.isComplete(q, answer);
      retryBtn.hidden = !session.done;
      giveUpBtn.hidden = session.done || session.tries.length === 0;
      if (session.done) triesPill.replaceChildren();
      else {
        const dots = [];
        for (let i = 0; i < session.maxTries; i++) dots.push(h("i", { class: i < session.tries.length ? "used" : "" }));
        triesPill.replaceChildren(h("span", { class: "dots", "aria-hidden": "true" }, dots),
          h("span", {}, t("q.tries_left", { n: C.triesLeft(session) })));
      }
    }

    function onInput() {
      // a changed answer clears the marks of the previous try (fill in the blank keeps right blanks)
      for (const x of choiceEls) if (!x.li.classList.contains("ruled-out")) x.li.classList.remove("is-wrong");
      for (const b of Object.values(blankEls)) if (!b.input.readOnly) b.field.classList.remove("is-wrong");
      refresh();
    }

    function addHint(tip, n, auto) {
      hints.querySelectorAll(".qv-hint.new").forEach((x) => x.classList.remove("new"));
      const el = h("div", { class: "qv-hint new", dir: qdir, lang: qlang },
        h("b", {}, "💡 ", t("q.hint_n", { n }), " "), h("span", { html: R.text(tip) }));
      hints.append(el);
      R.renderMath(el);
      el.scrollIntoView({ behavior: "smooth", block: "nearest" });
      emit("hint_shown", { hint: n, auto });
    }

    hintBtn.addEventListener("click", () => {
      const tip = C.nextHint(session, q);
      if (tip === null) return;
      addHint(tip, session.hintsShown, false);
      refresh();
    });

    form.addEventListener("submit", (ev) => {
      ev.preventDefault();
      if (review || session.done || !C.isComplete(q, readAnswer())) return;
      const result = C.submit(session, q, readAnswer());
      emit("answer_checked", { correct: result.correct, answer: readAnswer() });
      if (session.done) finish();
      else {
        showTryFeedback(result);
        if (result.hint) addHint(result.hint, result.hintNumber, true);
      }
      refresh();
    });

    function say(kind, lines, action) {
      feedback.hidden = false;
      feedback.className = `qv-feedback ${kind}`;
      put(feedback, h("span", { class: "qv-fb-icon", "aria-hidden": "true" }, kind === "ok" ? "✔" : kind === "bad" ? "✘" : "ℹ"),
        h("div", { class: "qv-fb-text" }, lines.filter(Boolean).map((l) => h("p", {}, l))), action || null);
    }

    function showTryFeedback(r) {
      const suggest = r.hint ? t("fb.read_hint", { n: r.hintNumber }) : null;
      if (q.type === "mcq_single") {
        // the chosen option is ruled out, with its explanation: the student learns from the mistake
        const x = choiceEls.find((e) => e.value === r.chosen);
        x.li.classList.add("is-wrong", "ruled-out");
        x.input.checked = false;
        x.input.disabled = true;
        x.li.querySelector(".qv-mark").textContent = "✘";
        if (r.wrongExplanation) showWhy(x, r.wrongExplanation);
        say("bad", [r.hint ? `${t("fb.not_quite")} ${suggest}` : t("fb.wrong_retry")]);
      } else if (q.type === "mcq_multiple") {
        // how many are right, not which: telling which would give the answer away
        say("bad", [`${t("fb.multi_progress", { right: r.rightPicked, needed: r.needed })} ${r.wrongPicked ? t("fb.multi_wrong", { wrong: r.wrongPicked }) : t("fb.multi_missing")}`, suggest]);
      } else if (q.type === "fill_blank") {
        let right = 0;
        for (const [n, ok] of Object.entries(r.blanks)) {
          const b = blankEls[n];
          b.field.classList.toggle("is-right", ok);
          b.field.classList.toggle("is-wrong", !ok);
          b.mark.textContent = ok ? "✔" : "✘";
          if (ok) { b.input.readOnly = true; right++; }
        }
        say("bad", [t("fb.blanks_progress", { right, total: Object.keys(r.blanks).length }), suggest]);
        const firstWrong = Object.values(blankEls).find((b) => !b.input.readOnly);
        if (firstWrong) firstWrong.input.select();
      }
    }

    function showWhy(x, textValue) {
      const why = x.li.querySelector(".qv-why");
      why.innerHTML = R.text(textValue);
      why.hidden = false;
      R.renderMath(why);
    }

    giveUpBtn.addEventListener("click", () => {
      C.giveUp(session);
      emit("answer_revealed", {});
      finish();
      refresh();
    });

    retryBtn.addEventListener("click", () => {
      session = C.start(q, { tries: o.tries });
      hints.replaceChildren();
      feedback.hidden = true;
      solution.hidden = true;
      body.querySelectorAll(".blank.filled").forEach((b) => { b.classList.remove("filled"); b.innerHTML = b.dataset.original; });
      build();
      R.renderMath(form);
      refresh();
      emit("question_retried", {});
      (form.querySelector("input:not([disabled])") || form).focus();
    });

    // --- the end: answer and explanations ------------------------------------------------
    function finish() {
      const outcome = C.outcome(session);
      revealAnswer(true);
      const toSolution = solution.hidden ? null : h("button", { type: "button", class: "btn small qv-to-solution",
        onclick: () => solution.scrollIntoView({ behavior: "smooth", block: "start" }) }, `${t("sol.title")} ↓`);
      const kind = outcome.startsWith("correct") ? "ok" : outcome === "gave_up" ? "info" : "bad";
      const key = { correct_first_try: "fb.correct_first", correct: "fb.correct", gave_up: "fb.gave_up" }[outcome] || "fb.wrong_final";
      say(kind, [t(key)], toSolution);
      emit("question_finished", { correct: session.correct, score: C.score(session) });
    }

    function revealAnswer(practice) {
      const last = session.tries[session.tries.length - 1];
      for (const x of choiceEls) {
        x.input.disabled = true;
        const correct = q.type === "true_false" ? x.value === c.is_true : c.options[x.value].is_correct;
        const chosen = practice && last && (Array.isArray(last.answer) ? last.answer.includes(x.value) : last.answer === x.value);
        x.li.classList.toggle("is-correct", correct);
        x.li.classList.toggle("is-wrong", !correct && (chosen || x.li.classList.contains("ruled-out")));
        x.li.classList.toggle("is-missed", practice && correct && q.type === "mcq_multiple" && !chosen);
        x.input.checked = !!chosen;
        x.li.querySelector(".qv-mark").textContent = correct ? "✔" : (chosen || x.li.classList.contains("ruled-out")) ? "✘" : "";
        if (x.li.classList.contains("is-missed")) x.li.querySelector(".qv-mark").textContent = `✔ ${t("sol.missed")}`;
        // why a wrong option is wrong: under the options the student chose (the rest are in the solution)
        const why = q.type !== "true_false" && !correct ? c.options[x.value].wrong_explanation : "";
        if (why && (review || chosen || x.li.classList.contains("ruled-out"))) showWhy(x, why);
      }
      for (const b of c.blanks || []) {
        const el = blankEls[b.number];
        el.input.readOnly = true;
        const ok = practice && last ? C.answerMatches(el.input.value, b.accepted_answers) : true;
        if (!practice) el.input.value = (b.accepted_answers || [])[0] || "";
        el.field.classList.toggle("is-right", ok);
        el.field.classList.toggle("is-wrong", !ok);
        el.mark.textContent = ok ? "✔" : "✘";
        const ans = el.field.querySelector(".qv-blank-answer");
        ans.innerHTML = R.accepted(b.accepted_answers);
        ans.hidden = !(!ok || !practice || (b.accepted_answers || []).length > 1);
        // the answer in the sentence itself (blanks drawn by KaTeX inside math stay as lines)
        body.querySelectorAll(`.qv-question .blank[data-blank="${b.number}"]`).forEach((s) => {
          s.dataset.original = s.dataset.original || s.innerHTML;
          s.innerHTML = `${R.text((b.accepted_answers || [])[0] || "")}<span class="blank-n">(${b.number})</span>`;
          s.classList.add("filled");
        });
      }
      buildSolution(practice);
      R.renderMath(article);
    }

    function buildSolution(practice) {
      const parts = [];
      if (q.type === "true_false") {
        const fact = q.style === "fact_or_opinion";
        const value = c.is_true ? (fact ? words.fact : words.true) : (fact ? words.opinion : words.false);
        parts.push(h("p", {}, h("b", {}, t("sol.answer"), ": "), h("span", { dir: qdir }, value)));
        if (c.correction) parts.push(h("p", {}, h("b", {}, t("q.correction"), ": "), h("span", { dir: qdir, html: R.text(c.correction) })));
      }
      if (c.correct_answer_explanation) {
        parts.push(h("div", { class: "qv-sol-block" }, h("h3", {}, t("sol.why")), h("p", { class: "qv-steps", dir: qdir, html: R.steps(c.correct_answer_explanation) })));
      }
      if (c.wrong_answers_explanation) {
        parts.push(h("div", { class: "qv-sol-block" }, h("h3", {}, t("sol.mistakes")), h("p", { class: "qv-steps", dir: qdir, html: R.steps(c.wrong_answers_explanation) })));
      }
      if (practice && (c.options || []).length && q.type !== "true_false") {
        const shownWhy = new Set(choiceEls.filter((x) => !x.li.querySelector(".qv-why").hidden).map((x) => x.value));
        const rest = choiceEls.filter((x) => !c.options[x.value].is_correct && c.options[x.value].wrong_explanation && !shownWhy.has(x.value));
        if (rest.length) {
          parts.push(h("details", { class: "qv-sol-block qv-other" }, h("summary", {}, t("sol.other_options")),
            h("ul", { dir: qdir }, rest.map((x) => h("li", {}, h("b", {}, (x.li.querySelector(".qv-letter") || {}).textContent || "", " "),
              h("span", { html: R.text(c.options[x.value].text) }), " — ", h("span", { html: R.text(c.options[x.value].wrong_explanation) }))))));
        }
      }
      if (review) {
        const tips = [c.tip1, c.tip2].filter((x) => x && String(x).trim());
        if (tips.length) {
          parts.push(h("div", { class: "qv-sol-block" }, h("h3", {}, t("sol.tips")),
            h("ol", { class: "qv-tips", dir: qdir }, tips.map((x) => h("li", { html: R.text(x) })))));
        }
      }
      put(solution, h("h2", {}, t("sol.title")), ...parts);
      solution.hidden = parts.length === 0;
    }

    build();
    host.replaceChildren(article);
    if (review) revealAnswer(false);
    else refresh();
    R.renderMath(article);
    return { element: article, destroy: () => host.replaceChildren(), session: () => session };
  }

  root.QView = { mount };
})(typeof self !== "undefined" ? self : this);

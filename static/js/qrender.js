/*
 * qrender.js — question text to safe HTML, ready for KaTeX.
 *
 * A JavaScript port of Q_Reviewer's display rules (reviewer/render.py and the Jinja filters in
 * reviewer/pages.py), so apps get the same, teacher-checked display. Copy this file into your app.
 *
 *   QRender.text(s)      any question text: HTML-escaped, left-to-right runs kept in order
 *   QRender.blanks(s)    the question of a fill_blank question: {{n}} markers drawn as numbered blanks
 *   QRender.steps(s)     an explanation: one line per step when it has several sentences
 *   QRender.accepted(a)  the accepted answers of a blank, each in its own direction
 *   QRender.svgSrc(svg)  a data: URL to show a figure through <img> (never insert SVG as HTML)
 *   QRender.renderMath(el)  KaTeX auto-render with the bank's delimiters (\( \), \[ \], $$ $$)
 *
 * Why: in Arabic (right-to-left) text the browser shows "5 m" as "m 5" and "10 - 5 = 5" as
 * "5 = 5 - 10". Runs of Latin letters, digits, symbols and math are wrapped in <span dir="ltr">.
 * Every function returns escaped HTML: raw HTML in a question is shown as text, never run.
 */
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.QRender = factory();
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  // --- patterns (same as Q_Reviewer's render.py) ------------------------------------------
  const MATH_SRC = String.raw`\$\$.+?\$\$|\\\[.+?\\\]|\\\(.+?\\\)`;
  const math = (flags) => new RegExp(MATH_SRC, "s" + (flags || ""));
  const BLANK_ONLY = String.raw`\{\{\d+\}\}`; // a fill-in-the-blank marker, e.g. "c = {{1}}"
  const BLANK = BLANK_ONLY + "°?"; // ... with the degree sign that may follow it
  const SIGN = String.raw`(?:[-−+](?=\d))?`; // "-8" (alone, the minus would show after the number)
  // A colon inside a run: a time "10:30" or a ratio "2 : 5", not "1: 40" (a label and its value).
  const COLON = String.raw`(?:(?<![ \t]):(?![ \t])|(?<=[ \t]):(?=[ \t]))`;
  const SUP = "²³⁰¹⁴⁵⁶⁷⁸⁹⁻";
  // Latin and Greek letters, digits and symbols that belong together: "5 m", "3 m/s", "4π(12)²"
  const RUN = SIGN + String.raw`[A-Za-z0-9α-ωΑ-Ω](?:[A-Za-z0-9α-ωΑ-Ω .,/^°%` + SUP +
    String.raw`µ+\-−=×÷·*'()|]|` + COLON + String.raw`)*[A-Za-z0-9α-ωΑ-Ω%°` + SUP +
    String.raw`µ)]|[A-Za-zα-ωΑ-Ω]|[-−+]\d`;
  // what may stand between two items of one chunk: spaces, maybe with an operator ("c = {{1}}")
  const JOIN = String.raw`[ \t]*(?:[=+\-−×÷*/<>≤≥≈]+[ \t]*)?`;
  const JOIN_OP = String.raw`[ \t]*[=+\-−×÷*/<>≤≥≈]+[ \t]*`;
  // A blank right after a lone letter ("العددان a و d {{1}} التناسب") follows the Arabic sentence.
  const NOT_LONE = String.raw`(?<!\\\([A-Za-z]\\\))(?<!\\\( [A-Za-z] \\\))(?<![^A-Za-z0-9\\][A-Za-z])`;
  // an Arabic unit right after a formula that ends in a number: "\(m = 2\) م/ث²"
  const AR_UNIT = /[ \t]+(م\/ث²|م\/ث|كم\/ساعة|كم\/س|سم²|سم³|م²|م³|ملم|مم|سم|كم|كغ|مل|م|غ|ث|°س)(?![؀-ۿ])/y;
  const NO_WRAP = new RegExp(String.raw`^(?:[0-9.,]+|` + BLANK_ONLY + ")$"); // plain numbers, a lone blank
  const LONG_CHUNK = 40; // characters of text (math not counted) above which a chunk may wrap

  const ATOM = `(?:${MATH_SRC}|${BLANK_ONLY}|${SIGN}[0-9][0-9.]*|[A-Za-z])`;
  const PAIR = String.raw`\([ \t]*` + ATOM + String.raw`[ \t]*,[ \t]*` + ATOM + String.raw`[ \t]*\)`;
  const OTHER = `(?:${PAIR}|${MATH_SRC}|${RUN})`;
  const ITEM = `(?:${PAIR}|${MATH_SRC}|${BLANK}|${RUN})`;
  // Math, blanks and runs next to each other form one chunk, kept in that order.
  const CHUNK_SRC = `${ITEM}(?:(?:${JOIN_OP}|${NOT_LONE}${JOIN})${BLANK}|${JOIN}${OTHER})*`;

  const ESC = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&#34;", "'": "&#39;" };
  const escape = (s) => String(s).replace(/[&<>"']/g, (c) => ESC[c]);

  // --- cleanup of stored text -------------------------------------------------------------
  const DOUBLED_MATH = /\\\\\((.+?)\\\\\)|\\\\\[(.+?)\\\\\]/gs; // "\\(\\rho g h\\)"
  const DOUBLED_COMMAND = /\\\\(?=[A-Za-z{}])/g;
  // "\rho" stored as CR + "ho", "\frac" as FF + "rac", "\text" as TAB + "ext"
  const ESCAPES = { "\r": "r", "\x0c": "f", "\t": "t", "\x08": "b", "\x07": "a", "\x0b": "v" };
  const DAMAGED_COMMAND = /([\r\x0c\t\x08\x07\x0b])(?=[A-Za-z])/g;
  const CONTROL = /[\x00-\x08\x0b-\x1f\x7f]/g; // never meant to be shown (newline and tab stay)
  const SPACE_SCRIPT = /(\\[,;:! ])(\s*)([\^_])/g; // "\,^{\circ}": KaTeX needs a base
  const POWER = /(?<=[0-9A-Za-z)])\^(-?\d+)/g; // "m/s^2" outside math -> "m/s²"
  const SUPERSCRIPT = { 0: "⁰", 1: "¹", 2: "²", 3: "³", 4: "⁴", 5: "⁵", 6: "⁶", 7: "⁷", 8: "⁸", 9: "⁹", "-": "⁻" };

  function outsideMath(text, fn) {
    const parts = [];
    let pos = 0;
    for (const m of text.matchAll(math("g"))) {
      parts.push(fn(text.slice(pos, m.index)), m[0]);
      pos = m.index + m[0].length;
    }
    parts.push(fn(text.slice(pos)));
    return parts.join("");
  }

  /** Repair what went wrong when the text was stored (doubled backslashes, LaTeX commands
   * damaged into control characters, powers written outside math, stray control characters). */
  function cleanText(text) {
    if (!text) return "";
    text = String(text);
    text = text.replace(DOUBLED_MATH, (_, a, b) =>
      a !== undefined ? "\\(" + a.replace(DOUBLED_COMMAND, "\\") + "\\)" : "\\[" + b.replace(DOUBLED_COMMAND, "\\") + "\\]");
    text = text.replace(math("g"), (m) =>
      m.replace(DAMAGED_COMMAND, (_, c) => "\\" + ESCAPES[c]).replace(SPACE_SCRIPT, "$1$2{}$3"));
    text = outsideMath(text, (part) => part.replace(POWER, (_, p) => [...p].map((c) => SUPERSCRIPT[c]).join("")));
    return text.replace(CONTROL, "");
  }

  // --- left-to-right chunks ---------------------------------------------------------------
  const count = (s, c) => s.split(c).length - 1;

  /** Drop unmatched closing brackets from the end ("5 m)" in "(5 m)"): they stay with the Arabic
   * text. Brackets inside math don't count, and the ")" of a closing "\)" is never dropped. */
  function balanced(chunk) {
    const unmatched = (c) => {
      const outside = c.replace(math("g"), "");
      return count(outside, ")") > count(outside, "(");
    };
    while (chunk.endsWith(")") && !chunk.endsWith("\\)") && unmatched(chunk)) chunk = chunk.slice(0, -1).trimEnd();
    return chunk;
  }

  function endsInNumber(chunk) {
    const all = [...chunk.matchAll(math("g"))];
    const last = all[all.length - 1];
    if (last && last.index + last[0].length === chunk.length) {
      const body = last[0].replace(/^\\[(\[]|\\[)\]]$|^\$\$|\$\$$/g, "");
      return /\d\s*$/.test(body);
    }
    return /\d$/.test(chunk);
  }

  /** A chunk never breaks across lines (CSS); a long one (a whole English sentence) may wrap. */
  function span(chunk, unit) {
    const cls = chunk.replace(math("g"), "").length > LONG_CHUNK ? ' class="wrap"' : "";
    const tail = unit ? ` <bdi>${escape(unit)}</bdi>` : "";
    return `<span dir="ltr"${cls}>${escape(chunk)}${tail}</span>`;
  }

  function ltrRuns(text) {
    const out = [];
    let pos = 0;
    for (const m of text.matchAll(new RegExp(CHUNK_SRC, "gs"))) {
      if (m.index < pos) continue; // inside an Arabic unit already taken by the chunk before
      const chunk = balanced(m[0]);
      if (!chunk) continue;
      out.push(escape(text.slice(pos, m.index)));
      pos = m.index + chunk.length;
      if (NO_WRAP.test(chunk)) {
        out.push(escape(chunk));
        continue;
      }
      let unit = null;
      if (endsInNumber(chunk)) {
        AR_UNIT.lastIndex = pos;
        unit = AR_UNIT.exec(text);
      }
      out.push(span(chunk, unit ? unit[1] : ""));
      if (unit) pos = AR_UNIT.lastIndex;
    }
    out.push(escape(text.slice(pos)));
    return out.join("");
  }

  /** Any question text as escaped HTML. A <br> in the text is a line break. */
  function text(s) {
    return cleanText(s == null ? "" : String(s)).split(/<br\s*\/?>/i).map(ltrRuns).join("<br>");
  }

  // --- blanks ------------------------------------------------------------------------------
  // A blank inside math ("\( y = -2x + {{2}} \)") is drawn by KaTeX: HTML would stop KaTeX.
  const MATH_BLANK = (n) => String.raw`\underline{\hspace{3em}}\,\textcolor{#b54708}{\scriptsize(` + n + ")}";
  const blankHtml = (n, deg) => `<span class="blank" data-blank="${n}">________${deg || ""}<span class="blank-n">(${n})</span></span>`;

  /** The question of a fill_blank question, its {{n}} markers drawn as "____ (n)". The number
   * comes after the line, so "c = ____ (1)" can't be read as "c = 1". */
  function blanks(s) {
    const cleaned = cleanText(s == null ? "" : String(s))
      .replace(math("g"), (m) => m.replace(/\{\{(\d+)\}\}/g, (_, n) => MATH_BLANK(n)));
    return text(cleaned).replace(/\{\{(\d+)\}\}(°?)/g, (_, n, deg) => blankHtml(n, deg));
  }

  // --- explanation steps -------------------------------------------------------------------
  const STEP_END = /(?<=[.؛؟!?])[ \t]+|[ \t]*\n+[ \t]*/;

  /** A worked solution split into its steps: at a sentence end or a newline. Math is never split,
   * nor is a decimal like 3.14. */
  function splitSteps(s) {
    const stash = [];
    const masked = cleanText(s == null ? "" : String(s)).trim()
      .replace(math("g"), (m) => `\x00${stash.push(m) - 1}\x00`);
    return masked.split(STEP_END).map((x) => x.trim()).filter(Boolean)
      .map((x) => x.replace(/\x00(\d+)\x00/g, (_, i) => stash[Number(i)]));
  }

  /** An explanation with each step on its own line; one sentence stays inline. */
  function steps(s) {
    const list = splitSteps(s);
    if (list.length <= 1) return text(list[0] || "");
    return list.map((x) => `<span class="step">${text(x)}</span>`).join("");
  }

  // --- accepted answers --------------------------------------------------------------------
  const ARABIC = /[؀-ۿ]/;
  const BARE_LATEX = /\\[A-Za-z]|[\^_]\{/;

  /** Each accepted answer of a blank in its own direction-isolated span; LaTeX written without
   * delimiters ("\frac{4}{5}") is typeset by KaTeX. */
  function accepted(answers) {
    return (answers || []).map((a) => {
      a = cleanText(String(a)).trim();
      if (!math().test(a) && BARE_LATEX.test(a)) a = `\\(${a}\\)`;
      const rtl = ARABIC.test(a.replace(math("g"), ""));
      return `<span class="ans" dir="${rtl ? "rtl" : "ltr"}">${rtl ? text(a) : escape(a)}</span>`;
    }).join('<span class="sep"> / </span>');
  }

  // --- figures and math --------------------------------------------------------------------
  /** A data: URL for an SVG figure. Through <img> nothing inside the SVG can run or load. */
  function svgSrc(svg) {
    const bytes = new TextEncoder().encode(svg || "");
    let bin = "";
    for (const b of bytes) bin += String.fromCharCode(b);
    return "data:image/svg+xml;base64," + btoa(bin);
  }

  /** KaTeX (with mhchem for \ce{}) on an element. Never use $...$: a plain $ is not math. */
  function renderMath(el) {
    if (typeof renderMathInElement !== "function") return; // eslint-disable-line no-undef
    renderMathInElement(el, { // eslint-disable-line no-undef
      delimiters: [
        { left: "$$", right: "$$", display: true },
        { left: "\\[", right: "\\]", display: true },
        { left: "\\(", right: "\\)", display: false },
      ],
      throwOnError: false,
    });
  }

  return { escape, cleanText, text, blanks, splitSteps, steps, accepted, svgSrc, renderMath };
});

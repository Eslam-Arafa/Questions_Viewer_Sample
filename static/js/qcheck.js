/*
 * qcheck.js — answer checking, tries and hints for one question. No DOM: copy it into any app.
 *
 *   const s = QCheck.start(question);                 // a practice session ({tries: n} to fix the tries)
 *   QCheck.isComplete(question, answer)               // can the student press "Check"?
 *   QCheck.submit(s, question, answer)                // -> the result of this try; result.hint: the tip
 *                                                     //    a wrong try unlocked (show it now), or null
 *   QCheck.nextHint(s, question)                      // a tip on request: only for one-try questions
 *   QCheck.giveUp(s)                                  // the student asks for the answer
 *   QCheck.score(s)                                   // 1 on the first try, less on each later try, 0 if not solved
 *
 * The hint ladder: every wrong try unlocks the next tip (tip1, then tip2), so the tries default to
 * the number of tips + 1. A question with only one try (true/false) can't unlock anything: its
 * tip1 is available on request before answering.
 *
 * Answers:  mcq_single: option index  |  mcq_multiple: array of option indexes
 *           true_false: true / false  |  fill_blank: {blank number: typed text}
 * The ruling on design and UX is in docs/ux-recommendations.md.
 */
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.QCheck = factory();
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  // --- loose comparison of typed answers (Online_Bank API reference §3, fill_blank) ----------
  const DIGITS = { "٠": "0", "١": "1", "٢": "2", "٣": "3", "٤": "4", "٥": "5", "٦": "6", "٧": "7", "٨": "8", "٩": "9",
                   "۰": "0", "۱": "1", "۲": "2", "۳": "3", "۴": "4", "۵": "5", "۶": "6", "۷": "7", "۸": "8", "۹": "9" };

  /** Ignore case, extra spaces, math delimiters, and in Arabic: diacritics (tashkeel), tatweel,
   * the forms of alef (أ إ آ ا), ya / alef maqsura (ي ى) and ta marbuta / ha (ة ه).
   * Arabic-Indic digits count as 0-9, so "٣" matches "3". */
  function normalize(s) {
    return String(s == null ? "" : s)
      .normalize("NFC")
      .replace(/\\[()[\]]/g, " ")                 // \( \) \[ \]
      .replace(/[ً-ٰٟـ]/g, "") // tashkeel, superscript alef, tatweel
      .replace(/[أإآٱ]/g, "ا").replace(/ى/g, "ي").replace(/ة/g, "ه")
      .replace(/[٠-٩۰-۹]/g, (d) => DIGITS[d]).replace(/٫/g, ".").replace(/−/g, "-")
      .toLowerCase()
      .replace(/\s+/g, " ").trim();
  }

  const answerMatches = (typed, accepted) => {
    const t = normalize(typed);
    return t !== "" && (accepted || []).some((a) => normalize(a) === t);
  };

  // --- what a question asks for ------------------------------------------------------------
  const correctIndexes = (q) => (q.content.options || []).map((o, i) => (o.is_correct ? i : -1)).filter((i) => i >= 0);

  const tipsOf = (q) => [q.content.tip1, q.content.tip2].filter((t) => t && String(t).trim());

  /** How many tries a question gets. Automatic (no number): one per tip, plus the first.
   * True/false: one (a second try would give the answer away). Single choice: at most
   * options - 1, for the same reason. */
  function maxTries(q, wanted) {
    const n = Math.max(1, Number(wanted) || tipsOf(q).length + 1);
    if (q.type === "true_false") return 1;
    if (q.type === "mcq_single") return Math.max(1, Math.min(n, (q.content.options || []).length - 1));
    return n;
  }

  function isComplete(q, answer) {
    switch (q.type) {
      case "mcq_single": return Number.isInteger(answer);
      case "mcq_multiple": return Array.isArray(answer) && answer.length > 0;
      case "true_false": return answer === true || answer === false;
      case "fill_blank": return (q.content.blanks || []).every((b) => normalize((answer || {})[b.number]) !== "");
      default: return false;
    }
  }

  /** Check one answer. Returns {correct, ...details for feedback}. */
  function check(q, answer) {
    const c = q.content;
    switch (q.type) {
      case "mcq_single": {
        const o = (c.options || [])[answer];
        return { correct: !!(o && o.is_correct), chosen: answer, wrongExplanation: o && !o.is_correct ? o.wrong_explanation || "" : "" };
      }
      case "mcq_multiple": {
        const want = new Set(correctIndexes(q));
        const picked = new Set(answer || []);
        const rightPicked = [...picked].filter((i) => want.has(i)).length;
        const wrongPicked = picked.size - rightPicked;
        return { correct: rightPicked === want.size && wrongPicked === 0, rightPicked, wrongPicked,
                 needed: want.size, chosen: [...picked].sort((a, b) => a - b) };
      }
      case "true_false":
        return { correct: answer === c.is_true, chosen: answer };
      case "fill_blank": {
        const blanks = {};
        for (const b of c.blanks || []) blanks[b.number] = answerMatches((answer || {})[b.number], b.accepted_answers);
        return { correct: Object.values(blanks).every(Boolean), blanks };
      }
      default:
        return { correct: false };
    }
  }

  // --- a practice session ------------------------------------------------------------------
  function start(q, opts) {
    return { maxTries: maxTries(q, (opts || {}).tries), tries: [], hintsShown: 0, done: false, correct: false,
             gaveUp: false, last: null, ruledOut: [] };
  }

  /** Tips the student can still get in this session: on a multi-try question, one per remaining
   * wrong try (never more than the tips there are); on a one-try question, tip1 on request. */
  function hintsLeft(s, q) {
    if (s.done) return 0;
    const reachable = s.maxTries === 1 ? Math.min(1, tipsOf(q).length) : Math.min(tipsOf(q).length, s.maxTries - 1);
    return Math.max(0, reachable - s.hintsShown);
  }

  /** Whether a tip can be opened now by the student (only on a one-try question, before answering). */
  const hintOnRequest = (s, q) => s.maxTries === 1 && hintsLeft(s, q) > 0;

  /** A tip on request (one-try questions), or null. Multi-try questions get theirs from submit(). */
  function nextHint(s, q) {
    if (!hintOnRequest(s, q)) return null;
    return tipsOf(q)[s.hintsShown++];
  }

  function submit(s, q, answer) {
    if (s.done) throw new Error("the question is finished");
    if (!isComplete(q, answer)) throw new Error("the answer is not complete");
    const result = check(q, answer);
    s.tries.push({ answer, correct: result.correct });
    s.last = result;
    if (q.type === "mcq_single" && !result.correct) s.ruledOut.push(answer);
    if (result.correct || s.tries.length >= s.maxTries) {
      s.done = true;
      s.correct = result.correct;
    }
    // the hint ladder: a wrong try that leaves another try unlocks the next tip
    result.hint = null;
    if (!s.done && hintsLeft(s, q) > 0) {
      result.hint = tipsOf(q)[s.hintsShown++];
      result.hintNumber = s.hintsShown;
    }
    return result;
  }

  function giveUp(s) {
    s.done = true;
    s.gaveUp = true;
    s.correct = false;
  }

  const triesLeft = (s) => (s.done ? 0 : s.maxTries - s.tries.length);

  /** 1 when solved on the first try, then evenly less per later try (3 tries: 1, 0.67, 0.33);
   * 0 when not solved or revealed. A tip opened before a one-try question costs nothing. */
  function score(s) {
    if (!s.done || !s.correct) return 0;
    return Math.round(((s.maxTries - s.tries.length + 1) / s.maxTries) * 100) / 100;
  }

  /** The outcome in one word, for the result banner and analytics. */
  function outcome(s) {
    if (!s.done) return "in_progress";
    if (s.gaveUp) return "gave_up";
    if (!s.correct) return "wrong";
    return s.tries.length === 1 && s.hintsShown === 0 ? "correct_first_try" : "correct";
  }

  return { normalize, answerMatches, correctIndexes, maxTries, isComplete, check,
           start, nextHint, hintsLeft, hintOnRequest, submit, giveUp, triesLeft, outcome, score, tipsOf };
});

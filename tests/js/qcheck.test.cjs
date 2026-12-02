const test = require("node:test");
const assert = require("node:assert/strict");
const C = require("../../static/js/qcheck.js");

const opts = (...correct) => correct.map((c, i) => ({ text: `o${i}`, is_correct: c, wrong_explanation: c ? "" : `why ${i}` }));
const single = { type: "mcq_single", content: { options: opts(false, true, false, false), tip1: "t1", tip2: "t2" } };
const multi = { type: "mcq_multiple", content: { options: opts(true, true, false, false), tip1: "t1" } };
const tf = { type: "true_false", content: { is_true: false, tip1: "t1", tip2: "" } };
const fill = { type: "fill_blank", content: { blanks: [
  { number: 1, accepted_answers: ["البناء الضوئي", "التمثيل الضوئي"] },
  { number: 2, accepted_answers: ["3"] }] } };

test("normalize: Arabic forms, diacritics, digits, case and spaces", () => {
  assert.equal(C.normalize("  البِنَاءُ   الضوئيّ "), "البناء الضوئي");
  assert.equal(C.normalize("إحتراق"), C.normalize("احتراق"));
  assert.equal(C.normalize("مستشفى"), C.normalize("مستشفي"));
  assert.equal(C.normalize("طاقة"), C.normalize("طاقه"));
  assert.equal(C.normalize("الـــماء"), "الماء");
  assert.equal(C.normalize("٣"), "3");
  assert.equal(C.normalize("Time"), "time");
  assert.equal(C.normalize("\\(3\\)"), "3");
  assert.ok(!C.answerMatches("", ["x"]));
});

test("tries: true/false gets one, single choice at most options - 1", () => {
  assert.equal(C.maxTries(tf, 3), 1);
  assert.equal(C.maxTries(single, 5), 3);
  assert.equal(C.maxTries({ type: "mcq_single", content: { options: opts(true, false) } }, 2), 1);
  assert.equal(C.maxTries(multi, 3), 3);
  assert.equal(C.maxTries(fill), 2);
});

test("single choice: a wrong try, then right", () => {
  const s = C.start(single, { tries: 2 });
  assert.ok(!C.isComplete(single, null));
  const r = C.submit(s, single, 0);
  assert.equal(r.correct, false);
  assert.equal(r.wrongExplanation, "why 0");
  assert.deepEqual(s.ruledOut, [0]);
  assert.equal(C.triesLeft(s), 1);
  C.submit(s, single, 1);
  assert.ok(s.done && s.correct);
  assert.equal(C.outcome(s), "correct");
  assert.throws(() => C.submit(s, single, 1));
});

test("first try without hints is correct_first_try; with a hint it is correct", () => {
  let s = C.start(single);
  C.submit(s, single, 1);
  assert.equal(C.outcome(s), "correct_first_try");
  s = C.start(single);
  assert.equal(C.nextHint(s, single), "t1");
  C.submit(s, single, 1);
  assert.equal(C.outcome(s), "correct");
});

test("hints come in order and stop; empty tips are skipped", () => {
  const s = C.start(single);
  assert.equal(C.hintsLeft(s, single), 2);
  assert.equal(C.nextHint(s, single), "t1");
  assert.equal(C.nextHint(s, single), "t2");
  assert.equal(C.nextHint(s, single), null);
  const s2 = C.start(tf);
  assert.equal(C.hintsLeft(s2, tf), 1);
});

test("multiple choice: counts without telling which", () => {
  const s = C.start(multi, { tries: 2 });
  const r = C.submit(s, multi, [0, 2]);
  assert.deepEqual([r.correct, r.rightPicked, r.wrongPicked, r.needed], [false, 1, 1, 2]);
  C.submit(s, multi, [1, 0]);
  assert.ok(s.correct);
});

test("true/false ends after one try", () => {
  const s = C.start(tf, { tries: 3 });
  C.submit(s, tf, true);
  assert.ok(s.done && !s.correct);
  assert.equal(C.outcome(s), "wrong");
});

test("fill in the blank: each blank checked loosely", () => {
  assert.ok(!C.isComplete(fill, { 1: "x" }));
  const s = C.start(fill);
  let r = C.submit(s, fill, { 1: "التَّمثيل الضوئى", 2: "4" });
  assert.deepEqual(r.blanks, { 1: true, 2: false });
  r = C.submit(s, fill, { 1: "التمثيل الضوئي", 2: "٣" });
  assert.ok(r.correct && s.done);
});

test("giving up finishes the question", () => {
  const s = C.start(single);
  C.giveUp(s);
  assert.equal(C.outcome(s), "gave_up");
  assert.equal(C.nextHint(s, single), null);
});

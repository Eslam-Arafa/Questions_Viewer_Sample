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

test("tries: automatic = tips + 1; true/false one; single choice at most options - 1", () => {
  assert.equal(C.maxTries(single), 3);                  // 2 tips
  assert.equal(C.maxTries(multi), 2);                   // 1 tip
  assert.equal(C.maxTries(fill), 1);                    // no tips
  assert.equal(C.maxTries(tf), 1);
  assert.equal(C.maxTries(tf, 3), 1);
  assert.equal(C.maxTries(single, 5), 3);
  assert.equal(C.maxTries({ type: "mcq_single", content: { options: opts(true, false, false), tip1: "a", tip2: "b" } }), 2);
  assert.equal(C.maxTries({ type: "mcq_single", content: { options: opts(true, false) } }, 2), 1);
  assert.equal(C.maxTries(multi, 3), 3);                // a fixed number still works
});

test("the hint ladder: each wrong try unlocks the next tip", () => {
  const s = C.start(single);
  assert.equal(C.hintsLeft(s, single), 2);
  assert.equal(C.nextHint(s, single), null);            // not on request before trying
  assert.ok(!C.hintOnRequest(s, single));
  let r = C.submit(s, single, 0);
  assert.equal(r.correct, false);
  assert.equal(r.wrongExplanation, "why 0");
  assert.deepEqual(s.ruledOut, [0]);
  assert.deepEqual([r.hint, r.hintNumber], ["t1", 1]);
  r = C.submit(s, single, 2);
  assert.deepEqual([r.hint, r.hintNumber], ["t2", 2]);
  assert.equal(C.triesLeft(s), 1);
  r = C.submit(s, single, 1);                           // the last try: right
  assert.equal(r.hint, null);
  assert.ok(s.done && s.correct);
  assert.equal(C.outcome(s), "correct");
  assert.throws(() => C.submit(s, single, 1));
});

test("the last wrong try unlocks nothing; a fixed number of tries keeps the ladder", () => {
  const s = C.start(single, { tries: 2 });
  assert.equal(C.hintsLeft(s, single), 1);              // only one wrong try can be followed by a try
  assert.equal(C.submit(s, single, 0).hint, "t1");
  assert.equal(C.submit(s, single, 2).hint, null);
  assert.ok(s.done && !s.correct);
  const s2 = C.start(single, { tries: 1 });             // one try: tip1 on request instead
  assert.ok(C.hintOnRequest(s2, single));
  assert.equal(C.nextHint(s2, single), "t1");
  assert.equal(C.nextHint(s2, single), null);
});

test("one-try questions: tip1 on request before answering", () => {
  const s = C.start(tf);
  assert.ok(C.hintOnRequest(s, tf));
  assert.equal(C.nextHint(s, tf), "t1");
  assert.equal(C.hintsLeft(s, tf), 0);
  C.submit(s, tf, false);
  assert.equal(C.outcome(s), "correct");                // a hint was used
  assert.equal(C.score(s), 1);                          // ... but it costs nothing
  const s2 = C.start(fill);                             // no tips at all
  assert.ok(!C.hintOnRequest(s2, fill));
});

test("first try is correct_first_try; score falls with each try", () => {
  let s = C.start(single);
  C.submit(s, single, 1);
  assert.equal(C.outcome(s), "correct_first_try");
  assert.equal(C.score(s), 1);
  s = C.start(single);
  C.submit(s, single, 0);
  C.submit(s, single, 1);
  assert.equal(C.score(s), 0.67);
  s = C.start(single);
  C.submit(s, single, 0); C.submit(s, single, 2); C.submit(s, single, 1);
  assert.equal(C.score(s), 0.33);
  s = C.start(single);
  C.submit(s, single, 0); C.submit(s, single, 2); C.submit(s, single, 3);
  assert.equal(C.score(s), 0);
});

test("multiple choice: counts without telling which", () => {
  const s = C.start(multi);
  const r = C.submit(s, multi, [0, 2]);
  assert.deepEqual([r.correct, r.rightPicked, r.wrongPicked, r.needed, r.hint], [false, 1, 1, 2, "t1"]);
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
  const s = C.start(fill, { tries: 2 });
  let r = C.submit(s, fill, { 1: "التَّمثيل الضوئى", 2: "4" });
  assert.deepEqual(r.blanks, { 1: true, 2: false });
  r = C.submit(s, fill, { 1: "التمثيل الضوئي", 2: "٣" });
  assert.ok(r.correct && s.done);
});

test("giving up finishes the question", () => {
  const s = C.start(single);
  C.giveUp(s);
  assert.equal(C.outcome(s), "gave_up");
  assert.equal(C.score(s), 0);
  assert.equal(C.nextHint(s, single), null);
});

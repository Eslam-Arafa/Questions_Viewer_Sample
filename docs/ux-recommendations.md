# Showing a question to a student: UX recommendations

What this sample does, and why, so production apps can do the same. Everything here is built in
`static/js/qcheck.js` (rules, no DOM) and `static/js/qview.js` (screen); try it in the workbench.

Two views of a question:

| View | For | What shows |
|---|---|---|
| **Student** (practice) | the app's learners | the question; hints on request; feedback after each try; the solution at the end |
| **Answer key** (review) | teachers, content checks, developers | everything at once, as teachers saw it in Q_Reviewer, plus the raw record |

## 1. The student's path through one question

```
 read ─► (hint 1) ─► (hint 2) ─► answer ─► Check ─┬─ right ─────────────► result + solution
                                                  └─ wrong ─► feedback ─► try again (or "Show answer")
                                                               └─ out of tries ─► result + solution
```

1. **Answer first, check on purpose.** Choosing an option or typing never checks by itself; the
   student presses **Check**. Check stays disabled until the answer is complete (an option chosen,
   every blank filled), so there are no "empty" tries.
2. **Limited tries** (default 2, set by the app):
   - **True/false: always 1.** A second try would only leave the other answer.
   - **Single choice: at most options − 1**, for the same reason (3 options → at most 2 tries).
   - Multiple choice and fill in the blank: the app's number.
   - The tries left show as dots beside the hint button, so the student knows the stakes.
3. **Feedback after a wrong try teaches without giving the answer away:**
   - *Single choice:* the chosen option is crossed out and disabled, and its `wrong_explanation`
     appears under it ("this is a reactant, not a product"). The student learns from the mistake and
     can't pick it again.
   - *Multiple choice:* a count only: "You found 1 of 2 correct answers, and 1 of your choices is
     wrong." Marking which ones would give the answer away.
   - *Fill in the blank:* each blank is marked right ✔ or wrong ✘. Right blanks are locked; the
     cursor goes to the first wrong one.
   - *True/false:* there is no second try, so the solution follows at once.
4. **Hints on demand, in order.** The 💡 Hint button shows `tip1`, then `tip2` ("Another hint"), and
   counts what is left. Hints are never forced. After a wrong try the button pulses gently and the
   feedback suggests it, because that is when a hint helps most. Empty tips are skipped. Hints never
   reveal the answer (Online_Bank guarantees this), so they are offered before the first try too.
5. **"Show answer"** appears only after the first wrong try. It ends the question (outcome `gave_up`).
   Offered earlier, it invites skipping the thinking.
6. **The end: result + solution.**
   - A clear result: "Correct on the first try!", "Correct!", "Not correct. Here is the answer
     and why." First try without hints is worth celebrating separately.
   - On the answers themselves: the correct option(s) in green ✔, the wrong choices in red ✘ with
     their explanations, and for multiple choice the correct options the student **missed** (dashed,
     "missed"). Blanks show the accepted answers under the field, and the answer is written into the
     sentence.
   - The **Solution** section: the correct answer (for true/false with the `correction` of a false
     statement), **why** (`correct_answer_explanation`, one line per step), **common mistakes**
     (`wrong_answers_explanation`), and, folded, **why the other options are wrong** (the
     explanations the student hasn't seen yet).
   - **Retry question** starts again from a clean slate (an app may hide it for graded work).

## 2. Layout per screen

The question page (`/view`) is mobile first and uses CSS logical properties, so Arabic (RTL) and
English (LTR) share one stylesheet. The question's own `language` decides its direction, not the app's.

| Screen | Layout |
|---|---|
| **Phone** (< 600 px) | One column. Options are full-width rows (≥ 48 px tall, the whole row is the touch target). **The action bar is sticky at the bottom**: Hint, tries, Check, *and the feedback*, so the result of a try appears under the thumb without scrolling. "See the solution ↓" jumps to the explanation. Narrow phones show the tries as dots only. Text inputs use ≥ 16 px text so iOS doesn't zoom. |
| **Phone, landscape** | The same one column, without the card margins (height is precious). |
| **Tablet** (≥ 600 px) | The question becomes a card. Short options (numbers, single words, an even count) sit two per row. True/false as two big buttons side by side. |
| **Laptop / desktop** (≥ 1000 px) | With a figure: the question and figure on one side (sticky), the answers, hints and feedback on the other, so the student never scrolls between the drawing and the options. Without a figure: one centred column of reading width (≈ 50 rem). The action bar is no longer sticky. |

Figures scale down to the column, keep their aspect ratio, and enlarge on tap. Display math scrolls
sideways instead of breaking the layout.

## 3. Details that matter

- **Mixed Arabic and Latin text** (`5 m`, `10 - 5 = 5`, `\(144\pi\) cm²`) is kept in reading order
  with the rules teachers checked in Q_Reviewer (ported to `qrender.js`, design notes §6, §10, §11
  of Q_Reviewer). Equations and short runs never break across lines.
- **Blanks** read `____ (n)`: the number is a label after the line, so `c = ____ (1)` can't be
  read as "c = 1". A blank inside an equation is drawn by KaTeX. Answer fields are listed under
  the question, numbered the same way; focusing a field highlights its blank in the sentence. This
  works for blanks inside math too, and is easier to use on a phone than tiny inline boxes.
- **Typed answers are compared loosely**, as the API reference asks: case, extra spaces, tashkeel,
  tatweel, أ/إ/آ/ا, ى/ي, ة/ه, and Arabic-Indic digits (٣ = 3) don't matter.
- **Option letters** follow the question's language (أ ب ج د … or A B C D …). Square markers
  mean "choose several", round ones "choose one", and the instruction line says the same in words
  ("Choose 2 answers" for `select_exactly_n`).
- **Shuffling** options is allowed (the answer is `is_correct`, not a position); letters follow
  the shown order.
- **Accessibility:** real radio buttons and checkboxes inside labels (keyboard and screen readers
  work), visible focus rings, feedback in an `aria-live` region, Enter checks a typed answer,
  colour is never the only signal (✔ / ✘ / "missed" text too), and animations stop when the device
  asks for reduced motion.
- **Withdrawn questions** (HTTP 410) say so and show nothing else.

## 4. Events for the app

The component reports what the student does (`onEvent(name, detail)`; the workbench shows them as
they happen). An app sends them to its analytics or progress tracking:

| Event | When | Useful fields |
|---|---|---|
| `hint_shown` | a hint is opened | `hint` (1 or 2) |
| `answer_checked` | each Check | `try`, `correct`, `answer` |
| `answer_revealed` | "Show answer" | |
| `question_finished` | right, out of tries, or revealed | `outcome`: `correct_first_try`, `correct`, `wrong`, `gave_up` |
| `question_retried` | Retry question | |

Every event also carries `question_id`, `num_id`, `version`, `type`, `mode`, `hints_used` and
`ms` (time since the question was shown). Store `id` + `version`: the content may change later.

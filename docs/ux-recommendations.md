# Showing a question to a student: UX recommendations

What this sample does, and why, so production apps can do the same. Everything here is built in
`static/js/qcheck.js` (rules, no DOM) and `static/js/qview.js` (screen); try it in the workbench.

Two views of a question:

| View | For | What shows |
|---|---|---|
| **Student** (practice) | the app's learners | the question only (no metadata, §5); a hint unlocked by each wrong try; feedback after each try; the solution at the end |
| **Answer key** (review) | teachers, content checks, developers | everything at once, as teachers saw it in Q_Reviewer, plus the raw record |

## 1. The student's path through one question

The **hint ladder** (user decision, 2026-12-02): hints are tied to the tries. Every wrong try
unlocks the next hint, shown automatically.

```
Try 1  answer alone                    🔒 Hint after your first try
  ✘    "Not quite. Read hint 1 and try again."   💡 Hint 1 appears
Try 2  answer with hint 1              🔒 Hint 2 after your next try
  ✘    "Not quite. Read hint 2 and try again."   💡 Hint 2 appears
Try 3  last try, with both hints
  ✘    result + solution                (✔ at any try: result + solution)
```

1. **Answer first, check on purpose.** Choosing an option or typing never checks by itself; the
   student presses **Check**. Check stays disabled until the answer is complete (an option chosen,
   every blank filled), so there are no "empty" tries.
2. **Tries follow the hints.** By default a question gets **one try per hint, plus the first**:
   3 tries with `tip1` and `tip2`, 2 with one tip, 1 with none. Then the type caps it:
   - **True/false: always 1.** A second try would only leave the other answer.
   - **Single choice: at most options − 1**, for the same reason (3 options → at most 2 tries, so
     only hint 1 can unlock).
   - An app may fix the number instead (`tries: 2`); the ladder still applies (a wrong try that
     leaves another try unlocks the next hint; the last wrong try unlocks nothing).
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
4. **Each wrong try unlocks the next hint, shown automatically** (`tip1`, then `tip2`):
   - **Why tied to tries:** the student first tries alone (the attempt shows what they know);
     help arrives exactly when they got stuck, and grows with each mistake. Hints opened before
     trying would make the first try meaningless and the score unfair.
   - **Why automatic:** after a mistake the student needs the hint now; one tap less, and no
     student misses it (younger students and phones especially). The feedback says
     "Read hint n and try again."
   - **Where:** hints sit **between the question and the answers**, so the student reads the hint
     and the options right under it. The new hint glows briefly and is scrolled into view above the
     sticky bar; earlier hints stay visible.
   - **Before it unlocks** the hint button is a dashed, disabled promise: "🔒 Hint after your first
     try", then "🔒 Hint 2 after your next try". The student knows help is coming.
   - **One-try questions** (true/false, two-option single choice) can't unlock anything, so their
     `tip1` opens **on request** before answering (it costs nothing).
   - Empty tips are skipped. Hints never reveal the answer (Online_Bank guarantees this).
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
| `hint_shown` | a hint appears | `hint` (1 or 2), `auto` (true: unlocked by a wrong try; false: opened on request) |
| `answer_checked` | each Check | `try`, `correct`, `answer` |
| `answer_revealed` | "Show answer" | |
| `question_finished` | right, out of tries, or revealed | `outcome`: `correct_first_try`, `correct`, `wrong`, `gave_up`; `score` |
| `question_retried` | Retry question | |

**Score** (`QCheck.score`, optional for apps): 1 when solved on the first try, then evenly less per
later try (3 tries: 1, 0.67, 0.33; 2 tries: 1, 0.5), 0 when not solved or revealed. Each later try
was made with one more hint, so the score also says how much help was needed.

Every event also carries `question_id`, `num_id`, `version`, `type`, `mode`, `hints_used` and
`ms` (time since the question was shown). Store `id` + `version`: the content may change later.

## 5. What a student never sees

The question record carries data for teachers and developers. A student screen shows only what helps
the student answer (user decision, 2026-12-13):

| Field | Student screen | Why |
|---|---|---|
| `type`, `style` | **hidden** | Internal wording ("multiple choice (single answer)", "calculation", "odd one out"); some styles hint at how to solve. The instruction line says what to do. |
| `cognitive` (framework, level) | **hidden** | A teacher's classification ("Remember", "Evaluate"), meaningless or discouraging to a student. |
| `difficulty` | **hidden** | "Hard" before reading makes students give up; "Easy" makes them careless. An app may still use it to build quizzes, or show its own rating elsewhere. |
| `id`, `num_id`, `version`, `lo_path_id`, dates | **hidden** | For the app and analytics (events carry them). |
| `is_correct`, `is_true`, `accepted_answers`, `correction` | hidden **until the question ends** | They are the answer. |
| `wrong_explanation` | after a wrong try (that option), or at the end | Teaches without revealing. |
| `correct_answer_explanation`, `wrong_answers_explanation` | **at the end** | The solution. |
| `tip1`, `tip2` | one per wrong try (the hint ladder, §1) | |
| `question_header`, `question`, `figure`, the options' `text`, `blanks[].hint` | **shown** | What the student answers. `hint` is the first letter given by `first_letter_hint`. |

The instruction line appears only where it adds something: always for multiple choice ("Choose all
that apply", "Choose 2 answers"), and for single choice and true/false only when the question has no
`question_header` (which already says "Choose the correct answer").

In this sample, the **Answer key** view shows everything (type, style, levels, ID and the JSON record);
**Student** view shows none of the metadata, whatever the settings.

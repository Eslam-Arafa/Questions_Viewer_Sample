# Questions_Viewer_Sample design notes

## 1. Purpose (user, 2026-12-02)

- A viewer for the questions published in **Online_Bank**, read through its API.
- It shows every question detail that **Q_Reviewer** handles (types, math, chemistry, figures,
  Arabic/Latin text order, blanks, explanations, tips, difficulty and cognitive level).
- It recommends the student UX for hints, explanations, answering and tries
  (→ `docs/ux-recommendations.md`).
- It previews the question on different device screens, and the question screen is responsive.
- **Audience: developers of the production apps.** The sample shows how to read the API and show a
  question correctly; its question code is meant to be copied.
- Only this repo is changed. Q_Bank, Q_Reviewer and Online_Bank are read-only references.

## 2. Decisions (Claude, 2026-12-02; the user asked to go ahead without more questions)

### 2.1 A small server holds the key
Online_Bank's API reference: the key must never reach a browser, and CORS is closed. So the
browser calls this app's `/api/<path>`, and `viewer/source.py` forwards the call with `X-API-Key`
(and the Cloudflare Access service token when set). The paths and parameters are Online_Bank's
own (`/api/questions?node=...` = `/api/v1/questions?node=...`), so the browser code is what an app's
backend-for-frontend would use. Only the read endpoints the viewer needs are forwarded
(`cco/*`, `questions`, `questions/{id}`, `stats`); unknown query parameters are dropped. Redirects
are never followed: a Cloudflare Access refusal (302 / HTML 401/403) becomes a clear
`upstream_auth` error. ETag / `If-None-Match` pass through, so 304 answers work.

Stack: Python + Flask (like Q_Reviewer), `requests`, Jinja for the two page shells, vanilla JS. No
build step.

### 2.2 Demo mode
Without `OB_URL` the app serves `demo/bank.json` (15 questions, every type and the hard cases: math,
`\ce{}`, an SVG figure, blanks inside an equation, Arabic units, English) through `Demo`, which
answers the same paths with the same filters, paging and errors (422 for unknown values, 404).
Anyone can try the viewer, and the tests don't need a server.

### 2.3 The question display runs in the browser, in plain JS
Q_Reviewer renders on the server (Python/Jinja). App developers mostly work in JS / web views, so
its rules are **ported to `static/js/qrender.js`** (`render.py` + the `bidi`, `blanks`, `steps`,
`accepted`, `svg_src` filters), with Q_Reviewer's test cases ported to `tests/js/qrender.test.cjs`
(same inputs, same HTML). Three files make the component, with no framework:

| File | Role | DOM? |
|---|---|---|
| `qrender.js` | text → safe HTML (escaping, LTR runs, blanks, steps, accepted answers, figure data URL), KaTeX call | no (only `renderMath`) |
| `qcheck.js` | answer checking, loose matching, tries, hints, outcome | no |
| `qview.js` | the screen: practice and answer-key modes, events | yes |

When Q_Reviewer's display rules change, port the change and its test cases again.

### 2.4 Figures
The API recommends the figure's `url`. It may be blocked by Cloudflare Access, so the `<img>` falls
back to the record's `svg` as a `data:` URL (as in Q_Reviewer). Never inserted as HTML.

### 2.5 Device preview
The workbench loads `/view?id=...` in an iframe of the device's CSS size (small phone 360×740,
phone 390×844, tablet 820×1180, laptop 1366×768, desktop 1920×1080, or "fill"), scaled down with
`transform` to fit ("Fit"), or shown 1:1 with the stage scrolling ("Actual size"). The page inside still sees the real width, so its media queries behave as on
the device. Rotate swaps width and height. On a real phone the workbench drops the frame and the
preview fills the screen. The question page reports student events and Previous/Next to the
workbench with `postMessage` (same origin only); the workbench lists the events.

### 2.6 Student UX
See `docs/ux-recommendations.md`. Main calls: explicit Check; tries limited by type (true/false 1,
single choice ≤ options − 1); feedback that teaches without revealing (wrong option crossed out with
its explanation; counts only for multiple choice; per-blank marks); "Show answer" only after a first
wrong try; the feedback in the sticky bottom bar on phones; a full solution at the end.

### 2.8 The hint ladder (user request and decision, 2026-12-02)
The user asked that hints relate to the tries. Recommended and approved ("automatic"):
- every wrong try unlocks the next tip, **shown automatically** (not just an unlocked button);
- default tries = number of tips + 1 (the workbench's "Auto"), still capped by type;
- before it unlocks, the hint button is a locked promise ("🔒 Hint after your first try");
- one-try questions keep `tip1` on request before answering (nothing could unlock it);
- `QCheck.score()`: 1 on the first try, evenly less per later try, 0 if not solved.
Rejected: hints that cost a try (feels like a penalty, hard to explain); hints independent of tries
(the previous design: hints before the first try make it meaningless).
The rules live in `qcheck.js` (`submit()` returns the unlocked `hint`; `hintOnRequest()`), the screen
in `qview.js` (hints between the question and the answers).

### 2.7 Languages
UI strings in `static/i18n/{ar,en}.json` (Arabic by default; `?lang=en` switches and is remembered in
a cookie). Type and level names come from `viewer/registry/*.json` (copied from Online_Bank), style
and difficulty names from Q_Reviewer's wording. The question's direction follows its own
`language`, independent of the UI language.

### 2.9 A big, clear preview (user request, 2026-12-02)
The device was shown at 54–71 %: the stage lost its height to a demo banner, a two-row toolbar and
the event log under it. Now:
- **one toolbar row**: devices (icons; names when there is room, via a container query), rotate,
  Fit / Actual size, the size and zoom (`390 × 844 · 89%`), then view mode, a ⚙ menu (tries,
  shuffle, details), events, open in a new window, focus;
- the demo notice moved into the sidebar; **☰ hides the list** on wide screens (remembered);
- **events open as a side panel** beside the device (over the stage on narrow screens);
- **⛶ focus mode**: only the toolbar and the stage, full screen when the browser allows (Esc leaves);
- the size caption is in the toolbar, never over the device; device frames are thin (10–14 px
  bezels), with no notch drawn over the app's top bar;
- Fit never scales above 100 % (the real size is the sharpest).
At 1440×900 with the list shown: phone 89 % (was 71–79 %), laptop 98 % (was 59 %), tablet 63 %
(portrait tablets are limited by the screen height; rotate for landscape).

### 2.10 Style filter (user request, 2026-12-02)
The question list filters by **type, style and difficulty** (Online_Bank's `style` parameter). The
style list follows the type: with a type chosen, only its styles; with "All", every style grouped by
type (a style alone is a valid filter). Changing the type clears a style that doesn't belong to it.
The styles per type are the registry's, without the planned ones (`viewer/registry.py` `STYLES`,
the same lists as the API reference §3); their names are the `style.*` strings. The filters sit one
per row with the label beside the select, so long names stay readable, and each listed question
shows its style next to its type. The demo source answers 422 for an unknown style, like the API.

### 2.11 No metadata on the student screen (user decision, 2026-12-13)
Student mode shows none of the question's metadata (type, style, difficulty, cognitive level, ID):
it is for teachers and developers, and some of it discourages or hints (ux-recommendations.md §5).
The answer key still shows all of it. The workbench's "Show details" setting (`meta=0`) is gone.
The "Choose one answer" line shows only when the question has no header (the header already says it);
multiple choice keeps its instruction.


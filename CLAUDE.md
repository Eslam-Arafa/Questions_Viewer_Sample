# Questions_Viewer_Sample

A reference viewer for Online_Bank's questions, for app developers: read through the API, shown with
Q_Reviewer's display rules, student practice UX (tries, hints, explanations), device previews.
See README.md, `docs/design-notes.md` (decisions) and `docs/ux-recommendations.md` (student UX).

## Working rules

- **Only this repo (Eslam-Arafa/Questions_Viewer_Sample) is changed.** Q_Bank, Q_Reviewer and
  Online_Bank are read-only references; code may be copied from them into this repo.
- Record new decisions in `docs/design-notes.md`; UX changes in `docs/ux-recommendations.md`.
- The API key never reaches the browser: all Online_Bank calls go through `viewer/source.py`.
- `static/js/qrender.js` is a port of Q_Reviewer's `reviewer/render.py` + Jinja filters. When porting a
  Q_Reviewer display fix, port its test cases to `tests/js/qrender.test.cjs` too.
- `qrender.js` and `qcheck.js` stay DOM-free (they run in Node tests); `qview.js` is the only DOM code
  of the question component. No frameworks, no build step.
- UI text lives in `static/i18n/{ar,en}.json` (same keys in both); never hard-code display text.
- CSS: logical properties (RTL and LTR), mobile first; touch targets ≥ 44–48 px.
- Add or update tests when changing behaviour: `pytest` and `npm test`.

## Layout

```
app.py                     # entry point: load .env, create_app()
viewer/
  __init__.py              # create_app(): pages / and /view, the /api/<path> proxy (read endpoints only)
  config.py                # OB_* and QV_* environment variables
  source.py                # OnlineBank (requests, key + Cloudflare headers) and Demo (demo/bank.json)
  registry.py, registry/   # type / framework labels (types.json, frameworks.json copied from Online_Bank)
  envfile.py               # copied from Q_Reviewer
demo/bank.json             # demo curriculum + 15 questions in Online_Bank's native format
templates/                 # _head.html (KaTeX + component), index.html (workbench), view.html (one question)
static/js/qrender.js       # text -> safe HTML (port of Q_Reviewer's render rules)
static/js/qcheck.js        # answer checking, tries, hints (no DOM)
static/js/qview.js         # the question component: practice / review modes, events
static/js/view.js          # /view page: fetch one question, mount, postMessage to the workbench
static/js/workbench.js     # / page: curriculum, list, device frame, settings, event log
static/css/                # question.css (component), view.css, workbench.css
static/i18n/               # ar.json, en.json
tests/                     # pytest (server); tests/js/*.test.cjs (node --test)
```

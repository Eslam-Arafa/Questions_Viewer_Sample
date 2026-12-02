# Questions_Viewer_Sample

A reference viewer for the questions in **Online_Bank**, for the developers of apps that show them.

- Reads questions through Online_Bank's API (the key stays on the server).
- Shows every question detail the way teachers approved it in **Q_Reviewer**: multiple choice
  (one or several answers), true/false, fill in the blank, LaTeX math and `\ce{}` chemistry (KaTeX),
  SVG figures, Arabic text mixed with units and equations, numbered blanks, explanations step by step,
  tips, difficulty and cognitive level.
- **Student mode:** answer, Check, limited tries; **each wrong try unlocks the next hint** (the hint
  ladder); feedback after each try, then the full solution.
  **Answer-key mode:** everything at once, plus the raw JSON record.
- **Device preview:** small phone, phone, tablet, laptop, desktop or fill, with rotation, Fit or
  actual size, and a focus mode (full screen). ☰ hides the list to give the device more room. The
  question page itself is responsive.
- Arabic and English interface.

The UX rules, and why: [`docs/ux-recommendations.md`](docs/ux-recommendations.md).
The design decisions: [`docs/design-notes.md`](docs/design-notes.md).

## Run it

```bash
python -m venv .venv && source .venv/bin/activate
pip install -r requirements-dev.txt
flask --app app run            # http://127.0.0.1:5000
```

Without settings it runs on the **demo questions** (`demo/bank.json`). To read Online_Bank:

```bash
cp .env.example .env           # then fill in OB_URL and OB_API_KEY
```

| Variable | Meaning |
|---|---|
| `OB_URL` | Online_Bank's API base, e.g. `https://<API_DOMAIN>/api/v1`. Empty = demo questions. |
| `OB_API_KEY` | Your app's **reader** key. Server side only. |
| `OB_CF_CLIENT_ID`, `OB_CF_CLIENT_SECRET` | The Cloudflare Access service token, if the owner gave you one. |
| `OB_TIMEOUT` | Seconds per request (default 15). |
| `QV_DEFAULT_LANG` | `ar` (default) or `en`, for the viewer's own buttons. |

KaTeX is loaded from the jsDelivr CDN.

## Pages

| URL | What |
|---|---|
| `/` | The workbench: browse the curriculum, filter, pick a question, preview it on a device, watch the student events. `?node=<path_id>&q=<id>` opens a place directly (the URL follows your clicks, so it can be shared). |
| `/view?id=<id or num_id>` | One question, as an app screen. Options: `mode=practice\|review`, `tries=auto\|1..3` (auto: one per hint + 1), `shuffle=1`, `meta=0`, `lang=ar\|en`. |
| `/api/<path>` | Online_Bank's read endpoints (`cco/standards`, `cco/nodes/{path_id}[/children\|/los]`, `questions`, `questions/{id}`, `stats`), forwarded with the key. |

## Use the question component in your app

Copy `static/js/qrender.js`, `static/js/qcheck.js`, `static/js/qview.js` and `static/css/question.css`,
and load KaTeX with its `mhchem` and `auto-render` extensions (see `templates/_head.html`). Then:

```js
const question = (await (await fetch(`/your-backend/questions/${id}`)).json()).data;
QView.mount(document.getElementById("question"), question, {
  mode: "practice",                 // or "review" (the answer key)
  tries: undefined,                 // automatic: one try per hint, plus the first
  t: (key, vars) => yourStrings(key, vars),   // keys: static/i18n/en.json
  labels: yourLabels,               // type / level names: see viewer/registry.py labels()
  onEvent: (name, detail) => analytics.track(name, detail),
});
```

Only need the text rules (e.g. a native app with its own UI)? `qrender.js` alone turns any question
text into safe HTML (`QRender.text`, `.blanks`, `.steps`, `.accepted`), and `qcheck.js` alone checks
answers (`QCheck.check`, `.answerMatches`, `.maxTries`). Neither touches the page.

## Tests

```bash
pytest          # the server: proxy, demo source, pages
npm test        # the question code: display rules (ported from Q_Reviewer) and answer checking
```

`npm test` needs only Node 20+ (no packages).

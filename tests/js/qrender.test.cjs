// The display rules of Q_Reviewer (tests/test_render_fixes.py, tests/test_app.py), ported.
const test = require("node:test");
const assert = require("node:assert/strict");
const R = require("../../static/js/qrender.js");

const BLANK = (n) => `<span class="blank" data-blank="${n}">________<span class="blank-n">(${n})</span></span>`;
const BLANK_DEG = (n) => `<span class="blank" data-blank="${n}">________°<span class="blank-n">(${n})</span></span>`;
const has = (out, s) => assert.ok(out.includes(s), `expected\n  ${s}\nin\n  ${out}`);

test("control characters are removed", () => {
  const t = "محلول مائي من \x1f\\(\\ce{NaCl}\\)\x1f ويمر فيها تيار";
  assert.equal(R.cleanText(t), "محلول مائي من \\(\\ce{NaCl}\\) ويمر فيها تيار");
  assert.ok(!R.text(t).includes("\x1f"));
  assert.equal(R.cleanText("سطر\nسطر"), "سطر\nسطر");
  assert.equal(R.cleanText("a\tb"), "a\tb");
});

test("LaTeX commands damaged by JSON escapes are repaired", () => {
  assert.equal(R.cleanText("الكثافة \\(\rho\\) والعمق"), "الكثافة \\(\\rho\\) والعمق");
  assert.equal(R.cleanText("\\(\\left( x \right)\\)"), "\\(\\left( x \\right)\\)");
  assert.equal(R.cleanText("\\(\x0crac{1}{2}\\)"), "\\(\\frac{1}{2}\\)");
  assert.equal(R.cleanText("\\(\text{m}\\)"), "\\(\\text{m}\\)");
  assert.equal(R.cleanText("\\(\x08eta\\)"), "\\(\\beta\\)");
  assert.equal(R.cleanText("نص\rhoا"), "نصhoا");
});

test("doubled backslashes in math are normalised", () => {
  assert.equal(R.cleanText("يعبر عنه بالعلاقة \\\\(P_{\\\\text{fluid}}=\\\\rho g h\\\\)."),
    "يعبر عنه بالعلاقة \\(P_{\\text{fluid}}=\\rho g h\\).");
  assert.equal(R.cleanText("حاصل ضرب \\\\(\\rho\\\\) و"), "حاصل ضرب \\(\\rho\\) و");
  assert.equal(R.cleanText("\\(\\begin{matrix} a \\\\ b \\end{matrix}\\)"), "\\(\\begin{matrix} a \\\\ b \\end{matrix}\\)");
});

test("<br> becomes a line break, other tags are escaped", () => {
  const out = R.text("في أربعة أزواج من المتجهات:<br>الزوج الأول: \\(a = 4\\)<br/>الزوج الثاني");
  assert.ok(!out.includes("&lt;br"));
  assert.equal(out.split("<br>").length - 1, 2);
  assert.ok(!R.text("<script>x</script>").includes("<script>"));
});

test("units and expressions stay left to right", () => {
  const out = R.text("قطعت مسافة 5 m في زمن 2 s، وناتج 10 - 5 = 5. ما السرعة بوحدة m/s؟");
  has(out, '<span dir="ltr">5 m</span>');
  has(out, '<span dir="ltr">2 s</span>');
  has(out, '<span dir="ltr">10 - 5 = 5</span>.');
  has(out, '<span dir="ltr">m/s</span>؟');
  assert.equal(R.text("عام 2020"), "عام 2020");
  const esc = R.text("س <b> & ص");
  assert.ok(!esc.includes("<b>") && esc.includes("&lt;") && esc.includes("&amp;"));
  has(R.text("احسب \\(v = 5 m\\) الآن"), '<span dir="ltr">\\(v = 5 m\\)</span>');
  assert.equal(R.blanks("الطول {{1}} m"), `الطول <span dir="ltr">${BLANK(1)} m</span>`);
});

test("math with its unit and Greek letters", () => {
  assert.equal(R.text("\\(144\\pi\\) cm²"), '<span dir="ltr">\\(144\\pi\\) cm²</span>');
  has(R.text("نصف القطر: 4π(12)² تقريباً"), '<span dir="ltr">4π(12)²</span>');
  assert.equal(R.text("المسافة (5 m) فقط"), 'المسافة (<span dir="ltr">5 m</span>) فقط');
  assert.ok(!R.text("في الصفحة (12)").includes("<span"));
});

test("blanks stay with their equation, signs with numbers", () => {
  const out = R.blanks("يكون المعامل c = {{1}}، وأس m هو p = {{2}}.");
  has(out, `<span dir="ltr">c = ${BLANK(1)}</span>،`);
  has(out, `<span dir="ltr">p = ${BLANK(2)}</span>.`);
  assert.equal(R.text("-8 / −8"), '<span dir="ltr">-8 / −8</span>');
  assert.equal(R.text("الناتج -8 فقط"), 'الناتج <span dir="ltr">-8</span> فقط');
  assert.equal(R.text("x = \\(5\\)"), '<span dir="ltr">x = \\(5\\)</span>');
});

test("a blank alone follows the Arabic sentence", () => {
  assert.equal(R.blanks("تسمى هذه العملية {{4}} الأسس."), `تسمى هذه العملية ${BLANK(4)} الأسس.`);
});

test("math with misplaced brackets still renders", () => {
  const out = R.text("الآخر \\( (m_s = +\\frac{1}{2} \\) و\\( m_s = -\\frac{1}{2}) \\)، فيتولد");
  has(out, '<span dir="ltr">\\( (m_s = +\\frac{1}{2} \\)</span>');
  has(out, '<span dir="ltr">\\( m_s = -\\frac{1}{2}) \\)</span>');
});

test("stem-and-leaf key, coordinates, degree signs", () => {
  has(R.text("أرادت تمثيلها بالمفتاح 3|4 = 34. ما الصف الصحيح؟"), '<span dir="ltr">3|4 = 34</span>');
  let out = R.blanks("بدءًا من النقطة ({{1}}, 5). نصل إلى النقطة (-1, {{3}})، وهي");
  has(out, `<span dir="ltr">(${BLANK(1)}, 5)</span>`);
  has(out, `<span dir="ltr">(-1, ${BLANK(3)})</span>`);
  has(R.blanks("فنصل إلى النقطة ({{2}}, {{3}})."), `<span dir="ltr">(${BLANK(2)}, ${BLANK(3)})</span>`);
  has(R.text("النقطة (3, 4) تقع"), '<span dir="ltr">(3, 4)</span>');
  out = R.blanks("عند الرأس \\(C\\) يساوي {{1}}°، وقياس الزاوية الداخلية \\(C\\) يساوي {{2}}°.");
  has(out, `<span dir="ltr">${BLANK_DEG(1)}</span>،`);
  has(out, `<span dir="ltr">${BLANK_DEG(2)}</span>.`);
});

test("blank after a lone symbol follows the sentence", () => {
  has(R.blanks("يسمى العددان \\(a\\) و \\(d\\) {{1}} التناسب."), `<span dir="ltr">\\(d\\)</span> ${BLANK(1)} التناسب.`);
  has(R.blanks("طوله {{2}} cm تقريبًا"), `<span dir="ltr">${BLANK(2)} cm</span>`);
  has(R.blanks("وعند \\(x =\\) {{1}} درجة"), `<span dir="ltr">\\(x =\\) ${BLANK(1)}</span> درجة`);
  has(R.blanks("الحل \\(x \\leq\\) {{2}}."), `<span dir="ltr">\\(x \\leq\\) ${BLANK(2)}</span>.`);
  has(R.blanks("على الصورة: {{1}} \\(y^2 +\\) {{2}} \\(y +\\) {{3}}."),
    `<span dir="ltr">${BLANK(1)} \\(y^2 +\\) ${BLANK(2)} \\(y +\\) ${BLANK(3)}</span>.`);
});

test("label colon value reads right to left; ratios and times stay", () => {
  assert.ok(!R.text("فكانت التكرارات: 1: 40، 2: 200، 3: 60.").includes('dir="ltr"'));
  has(R.text("التجربة 1: 6 N و2 m/s"), 'التجربة 1: <span dir="ltr">6 N</span>');
  has(R.text("النسبة 2 : 5 بين"), '<span dir="ltr">2 : 5</span>');
  has(R.text("الساعة 10:30 صباحًا"), '<span dir="ltr">10:30</span>');
});

test("an Arabic unit after a formula stays next to its number", () => {
  has(R.text("فالميل \\( m = \\frac{20}{10} = 2 \\) م/ث². إذن"),
    '<span dir="ltr">\\( m = \\frac{20}{10} = 2 \\) <bdi>م/ث²</bdi></span>. إذن');
  assert.equal(R.text("في عام 2020 م"), "في عام 2020 م");
  assert.ok(!R.text("الطول \\(x\\) متر").includes("<bdi>"));
});

test("caret powers outside math become superscripts", () => {
  assert.equal(R.cleanText("و2 m/s^2؛"), "و2 m/s²؛");
  assert.equal(R.cleanText("10^-3 kg"), "10⁻³ kg");
  assert.equal(R.cleanText("\\(x^2 + 2^{11}\\)"), "\\(x^2 + 2^{11}\\)");
  has(R.text("الشحنة 2.10×10^4 تقريبًا"), '<span dir="ltr">2.10×10⁴</span>');
  const out = R.accepted(["2048", "2^11", "2^{11}"]);
  has(out, '<span class="ans" dir="ltr">2¹¹</span>');
  has(out, '<span class="ans" dir="ltr">\\(2^{11}\\)</span>');
});

test("a script after a spacing command gets a base", () => {
  assert.equal(R.cleanText("\\(-5\\,^{\\circ}\\mathrm{C}\\)"), "\\(-5\\,{}^{\\circ}\\mathrm{C}\\)");
  assert.equal(R.cleanText("\\(a\\;_{1}\\)"), "\\(a\\;{}_{1}\\)");
  assert.equal(R.cleanText("\\(x^2\\)"), "\\(x^2\\)");
});

test("long chunks may wrap, short ones never", () => {
  assert.equal(R.text("قطعت 5 m"), 'قطعت <span dir="ltr">5 m</span>');
  const s = "Newton's second law says that force equals mass times acceleration";
  assert.equal(R.text("قال " + s), `قال <span dir="ltr" class="wrap">${s.replace("'", "&#39;")}</span>`);
  assert.ok(!R.text("المقدار \\(" + "x + ".repeat(30) + "1\\) cm").includes('class="wrap"'));
});

test("blanks inside math are drawn by KaTeX", () => {
  const out = R.blanks("ومعادلة المماس هي \\( y = -2x + {{2}} \\)، وتقطع محور x عند \\( ({{3}}, 0) \\)، والميل {{1}}.");
  has(out, "\\( y = -2x + \\underline{\\hspace{3em}}\\,\\textcolor{#b54708}{\\scriptsize(2)} \\)");
  has(out, "\\( (\\underline{\\hspace{3em}}\\,\\textcolor{#b54708}{\\scriptsize(3)}, 0) \\)");
  has(out, `والميل ${BLANK(1)}.`);
});

test("explanation steps", () => {
  const t = "نصف القطر \\(r = 30\\text{ cm}\\). الحجم \\(V = \\frac{1}{3} \\times 3.14 \\times 900 \\times 50 = 47100\\)." +
    " نحول إلى لترات: \\(47100 \\div 1000 = 47.1\\text{ L}\\). الزمن \\(47.1 \\div 3 = 15.7\\) دقيقة.";
  assert.deepEqual(R.splitSteps(t), [
    "نصف القطر \\(r = 30\\text{ cm}\\).",
    "الحجم \\(V = \\frac{1}{3} \\times 3.14 \\times 900 \\times 50 = 47100\\).",
    "نحول إلى لترات: \\(47100 \\div 1000 = 47.1\\text{ L}\\).",
    "الزمن \\(47.1 \\div 3 = 15.7\\) دقيقة.",
  ]);
  assert.deepEqual(R.splitSteps("الناتج 3.14 تقريبًا. ثم نضرب."), ["الناتج 3.14 تقريبًا.", "ثم نضرب."]);
  assert.deepEqual(R.splitSteps("\\(a. b\\) ثابت"), ["\\(a. b\\) ثابت"]);
  assert.deepEqual(R.splitSteps("لماذا؟ لأن الكثافة أقل؛ فيطفو!"), ["لماذا؟", "لأن الكثافة أقل؛", "فيطفو!"]);
  assert.deepEqual(R.splitSteps("خطوة\nخطوة ثانية"), ["خطوة", "خطوة ثانية"]);
  assert.deepEqual(R.splitSteps(""), []);
  const out = R.steps("نطرح 8: \\(5x = 50\\). ثم نقسم على 5: \\(x = 10\\).");
  assert.equal(out.split('<span class="step">').length - 1, 2);
  has(out, '<span class="step">ثم نقسم على 5: <span dir="ltr">\\(x = 10\\)</span>.</span>');
  assert.equal(R.steps("فكر في دلالة العدد."), "فكر في دلالة العدد.");
  assert.ok(!R.steps("<script>x</script>. ثم").includes("<script>"));
});

test("accepted answers", () => {
  let out = R.accepted(["4/5", "\\frac{4}{5}", "0.8"]);
  assert.equal(out.split('class="ans"').length - 1, 3);
  has(out, '<span class="ans" dir="ltr">\\(\\frac{4}{5}\\)</span>');
  has(out, '<span class="sep"> / </span>');
  out = R.accepted(["3", "ثلاث", "ثلاث مجموعات"]);
  has(out, '<span class="ans" dir="rtl">ثلاث</span>');
  has(out, '<span class="ans" dir="ltr">3</span>');
  out = R.accepted(["2x", "\\(2x\\)", "2^{11}", "FeSO4", "\\ce{FeSO4}", "<b>"]);
  has(out, '<span class="ans" dir="ltr">\\(2x\\)</span>');
  has(out, '<span class="ans" dir="ltr">\\(\\ce{FeSO4}\\)</span>');
  has(out, '<span class="ans" dir="ltr">FeSO4</span>');
  assert.ok(out.includes("&lt;b&gt;") && !out.includes("<b>"));
  assert.equal(R.accepted([]), "");
});

test("svgSrc is a base64 data URL (UTF-8 safe)", () => {
  const src = R.svgSrc('<svg xmlns="http://www.w3.org/2000/svg"><text>س</text></svg>');
  assert.ok(src.startsWith("data:image/svg+xml;base64,"));
  assert.equal(Buffer.from(src.split(",")[1], "base64").toString("utf8"), '<svg xmlns="http://www.w3.org/2000/svg"><text>س</text></svg>');
});

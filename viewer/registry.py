"""Labels for question types, styles, difficulties and cognitive levels.

types.json and frameworks.json are copied from Online_Bank (onlinebank/registry/, itself copied
from Q_Bank). Style labels come from static/i18n (Q_Reviewer's wording).
"""

import json
from pathlib import Path

_DIR = Path(__file__).resolve().parent / "registry"
_TYPES = json.loads((_DIR / "types.json").read_text(encoding="utf-8"))
FRAMEWORKS = json.loads((_DIR / "frameworks.json").read_text(encoding="utf-8"))

# the four types Online_Bank publishes (API reference §3)
TYPES = ["mcq_single", "mcq_multiple", "true_false", "fill_blank"]
DIFFICULTIES = _TYPES["difficulties"]
# the styles each type can be published with: the registry's styles except the planned ones
# (the same lists as Online_Bank's API reference §3)
STYLES = {t: [s for s, status in _TYPES["types"][t]["styles"].items() if status != "planned"] for t in TYPES}
ALL_STYLES = {s for styles in STYLES.values() for s in styles}


def labels(lang):
    """What the browser needs to label a question: {type, framework, level} names in `lang`."""
    pick = lambda label: label.get(lang) or label.get("en") or ""  # noqa: E731
    return {
        "types": {t: pick(_TYPES["types"][t]["label"]) for t in TYPES},
        "frameworks": {f: pick(v["label"]) for f, v in FRAMEWORKS.items()},
        "levels": {f: {lvl: pick(v["label"]) for lvl, v in fw["levels"].items()} for f, fw in FRAMEWORKS.items()},
        "level_order": {f: list(fw["levels"]) for f, fw in FRAMEWORKS.items()},
        "difficulties": DIFFICULTIES,
        "styles": STYLES,  # names: the style.* strings of static/i18n
    }

"""Load a simple KEY=VALUE .env file into os.environ (no extra dependency).

Copied from Q_Reviewer (reviewer/envfile.py). Used by app.py.
Variables that are already set in the environment are never overwritten.
"""

import os
from pathlib import Path

PROJECT_ROOT = Path(__file__).resolve().parent.parent


def load_env(path=None):
    path = Path(path or os.environ.get("QV_ENV_FILE") or PROJECT_ROOT / ".env")
    if not path.is_file():
        return []
    loaded = []
    for line in path.read_text(encoding="utf-8").splitlines():
        line = line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        key, value = line.split("=", 1)
        key = key.removeprefix("export ").strip()
        value = value.strip()
        if len(value) >= 2 and value[0] == value[-1] and value[0] in "'\"":
            value = value[1:-1]
        if key and key not in os.environ:
            os.environ[key] = value
            loaded.append(key)
    return loaded

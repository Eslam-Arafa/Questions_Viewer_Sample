"""Settings from environment variables (or .env, loaded by app.py).

OB_URL               Online_Bank's API base, e.g. https://<API_DOMAIN>/api/v1
                     Empty: the viewer runs on the demo questions in demo/bank.json.
OB_API_KEY           this app's reader key (X-API-Key). Server side only, never sent to the browser.
OB_CF_CLIENT_ID      Cloudflare Access service token, when Online_Bank sits behind Access.
OB_CF_CLIENT_SECRET
OB_TIMEOUT           seconds per request to Online_Bank (default 15)
QV_DEFAULT_LANG      ar (default) or en: the language of the viewer's own buttons and labels
"""

import os


def load():
    return {
        "OB_URL": os.environ.get("OB_URL", "").strip().rstrip("/"),
        "OB_API_KEY": os.environ.get("OB_API_KEY", "").strip(),
        "OB_CF_CLIENT_ID": os.environ.get("OB_CF_CLIENT_ID", "").strip(),
        "OB_CF_CLIENT_SECRET": os.environ.get("OB_CF_CLIENT_SECRET", "").strip(),
        "OB_TIMEOUT": float(os.environ.get("OB_TIMEOUT", "15") or 15),
        "QV_DEFAULT_LANG": os.environ.get("QV_DEFAULT_LANG", "ar").strip() or "ar",
    }

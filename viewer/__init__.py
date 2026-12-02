"""Questions_Viewer_Sample: a reference viewer for Online_Bank questions.

Pages
  /              the workbench: browse the curriculum, pick a question, preview it on a device
  /view?id=...   one question, responsive: what an app screen would show (used inside the device frame)
API (same paths as Online_Bank's /api/v1, read only)
  /api/<path>    forwarded to Online_Bank with the key added here, or answered from the demo questions
"""

import json
import re
from pathlib import Path

from flask import Flask, Response, abort, jsonify, render_template, request

from . import config, registry
from .source import Demo, OnlineBank

ROOT = Path(__file__).resolve().parent.parent
LANGS = ("ar", "en")

# Only the read endpoints the viewer needs; anything else (admin, ingest) is never forwarded.
ALLOWED_PATHS = re.compile(r"^(cco/standards|cco/nodes/[^/]+(/children|/los)?|questions|questions/[^/]+|stats)$")
ALLOWED_PARAMS = ("node", "type", "style", "difficulty", "level", "framework", "language", "has_math",
                  "limit", "cursor", "include", "count", "exclude")


def _strings(lang):
    return json.loads((ROOT / "static" / "i18n" / f"{lang}.json").read_text(encoding="utf-8"))


def make_source(cfg):
    if cfg["OB_URL"]:
        return OnlineBank(cfg["OB_URL"], cfg["OB_API_KEY"], cfg["OB_CF_CLIENT_ID"], cfg["OB_CF_CLIENT_SECRET"],
                          cfg["OB_TIMEOUT"])
    return Demo()


def create_app(settings=None, source=None):
    app = Flask(__name__, template_folder=str(ROOT / "templates"), static_folder=str(ROOT / "static"))
    app.config.update(config.load())
    app.config.update(settings or {})
    app.json.ensure_ascii = False
    app.extensions["qv_source"] = source or make_source(app.config)

    def current_lang():
        lang = request.args.get("lang") or request.cookies.get("qv_lang") or app.config["QV_DEFAULT_LANG"]
        return lang if lang in LANGS else "ar"

    def page_data(lang, **extra):
        return {"lang": lang, "i18n": _strings(lang), "labels": registry.labels(lang),
                "source": app.extensions["qv_source"].name, **extra}

    @app.get("/")
    def index():
        lang = current_lang()
        resp = Response(render_template("index.html", lang=lang, dir="rtl" if lang == "ar" else "ltr",
                                        data=page_data(lang), t=_strings(lang)))
        if request.args.get("lang") in LANGS:
            resp.set_cookie("qv_lang", lang, max_age=365 * 24 * 3600, samesite="Lax")
        return resp

    @app.get("/view")
    def view():
        lang = current_lang()
        return render_template("view.html", lang=lang, dir="rtl" if lang == "ar" else "ltr",
                               data=page_data(lang), t=_strings(lang))

    @app.get("/api/<path:path>")
    def api(path):
        if not ALLOWED_PATHS.match(path):
            abort(404)
        params = {k: request.args[k] for k in ALLOWED_PARAMS if request.args.get(k)}
        headers = {"If-None-Match": request.headers["If-None-Match"]} if "If-None-Match" in request.headers else {}
        status, body, resp_headers = app.extensions["qv_source"].get(path, params, headers)
        if status == 304:
            return Response(status=304, headers=resp_headers)
        resp = jsonify(body)
        resp.status_code = status
        resp.headers.update(resp_headers)
        return resp

    @app.errorhandler(404)
    def not_found(_):
        if request.path.startswith("/api/"):
            return jsonify({"error": {"code": "not_found", "message": "no such endpoint.", "details": []}}), 404
        return "Not found", 404

    return app

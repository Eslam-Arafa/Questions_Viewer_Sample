"""Where questions come from: Online_Bank's read API, or the demo questions.

Both answer `get(path, params, headers)` with `(status, body, response_headers)`, where `path` is
relative to /api/v1 (e.g. "cco/standards") and `body` is Online_Bank's JSON envelope
({"data", "meta"} or {"error"}). The browser only ever talks to this app (see api.py).
"""

import json
import random
from pathlib import Path

import requests

from . import registry

DEMO_FILE = Path(__file__).resolve().parent.parent / "demo" / "bank.json"


def error(status, code, message, details=None):
    return status, {"error": {"code": code, "message": message, "details": details or []}}, {}


class OnlineBank:
    """The real API. The key and the Cloudflare Access token are added here, on the server."""

    name = "online_bank"

    def __init__(self, base_url, api_key, cf_id="", cf_secret="", timeout=15, session=None):
        self.base_url = base_url
        self.headers = {"X-API-Key": api_key, "Accept": "application/json"}
        if cf_id and cf_secret:
            self.headers.update({"CF-Access-Client-Id": cf_id, "CF-Access-Client-Secret": cf_secret})
        self.timeout = timeout
        self.http = session or requests.Session()

    def get(self, path, params, headers=None):
        extra = {k: v for k, v in (headers or {}).items() if k == "If-None-Match"}
        try:
            resp = self.http.get(f"{self.base_url}/{path}", params=params, headers={**self.headers, **extra},
                                 timeout=self.timeout, allow_redirects=False)
        except requests.RequestException as exc:
            return error(502, "upstream_unavailable", f"Online_Bank could not be reached: {type(exc).__name__}.")
        keep = {k: resp.headers[k] for k in ("ETag", "Cache-Control") if k in resp.headers}
        if resp.status_code == 304:
            return 304, None, keep
        try:
            body = resp.json()
        except ValueError:
            body = None
        if not isinstance(body, dict) or not ("data" in body or "error" in body):
            # Not Online_Bank's JSON: usually Cloudflare Access refusing the service token (a 302 to
            # its login page, or a 401/403 HTML page). Never follow it; the token must be fixed.
            if resp.status_code in (301, 302, 303, 307, 308, 401, 403):
                return error(502, "upstream_auth", "Online_Bank refused the request before the API "
                             "(Cloudflare Access). Check OB_CF_CLIENT_ID and OB_CF_CLIENT_SECRET.")
            return error(502, "upstream_error", f"Online_Bank answered HTTP {resp.status_code} without JSON.")
        return resp.status_code, body, keep


class Demo:
    """A few questions on disk, served with the same paths, filters, paging and errors as
    Online_Bank's read API, so the viewer can be tried without a key."""

    name = "demo"
    FILTERS = {"type": "type", "style": "style", "difficulty": "difficulty", "language": "language"}

    def __init__(self, path=DEMO_FILE):
        data = json.loads(Path(path).read_text(encoding="utf-8"))
        self.questions = sorted(data["questions"], key=lambda q: q["num_id"])
        self.nodes = {n["path_id"]: n for n in data["nodes"]}

    # --- helpers ---------------------------------------------------------------------------
    @staticmethod
    def _under(lo, node):
        return lo == node or lo.startswith(node + "-") or lo.startswith(node + "=")

    def _node(self, path_id):
        n = self.nodes[path_id]
        count = sum(1 for q in self.questions if self._under(q["lo_path_id"], path_id))
        return {**n, "question_count": count}

    def _children(self, path_id):
        kids = [self._node(p) for p, n in self.nodes.items() if n["parent_path_id"] == path_id]
        return sorted([k for k in kids if k["question_count"]], key=lambda k: k["sort_order"])

    def _breadcrumbs(self, path_id):
        out, p = [], path_id
        while p:
            out.append({"path_id": p, "name": self.nodes[p]["name"]})
            p = self.nodes[p]["parent_path_id"]
        return out[::-1]

    def _filtered(self, params):
        qs = self.questions
        problems = []
        node = params.get("node")
        if node:
            if node not in self.nodes:
                return None, error(404, "not_found", f"unknown node: {node}.")
            qs = [q for q in qs if self._under(q["lo_path_id"], node)]
        allowed = {"type": set(registry.TYPES), "style": registry.ALL_STYLES, "difficulty": set(registry.DIFFICULTIES),
                   "language": {"ar", "en"}}
        for param, field in self.FILTERS.items():
            if not params.get(param):
                continue
            values = set(params[param].split(","))
            bad = values - allowed.get(param, values)
            if bad:
                problems.append({"field": param, "message": f"unknown value: {', '.join(sorted(bad))}"})
            qs = [q for q in qs if q[field] in values]
        if params.get("level"):
            levels = set(params["level"].split(","))
            qs = [q for q in qs if q["cognitive"]["level"] in levels]
        if params.get("has_math") in ("true", "false"):
            qs = [q for q in qs if q["has_math"] == (params["has_math"] == "true")]
        if problems:
            return None, error(422, "validation_error", problems[0]["message"] + ".", problems)
        return qs, None

    def _with_cco(self, q, params):
        if params.get("include") == "cco":
            return {**q, "cco": self._breadcrumbs(q["lo_path_id"])}
        return q

    def _find(self, qid):
        return next((q for q in self.questions if q["id"] == qid or str(q["num_id"]) == qid), None)

    # --- the read API ------------------------------------------------------------------------
    def get(self, path, params, headers=None):
        parts = path.split("/")
        if path == "cco/standards":
            roots = [self._node(p) for p, n in self.nodes.items() if n["parent_path_id"] is None]
            return 200, {"data": roots, "meta": {"count": len(roots)}}, {}
        if parts[:2] == ["cco", "nodes"] and len(parts) in (3, 4):
            node = parts[2]
            if node not in self.nodes:
                return error(404, "not_found", f"unknown node: {node}.")
            if len(parts) == 3:
                return 200, {"data": {**self._node(node), "breadcrumbs": self._breadcrumbs(node)}, "meta": {}}, {}
            if parts[3] == "children":
                kids = self._children(node)
                return 200, {"data": kids, "meta": {"count": len(kids)}}, {}
            if parts[3] == "los":
                los = self._los(node)
                return 200, {"data": los, "meta": {"count": len(los)}}, {}
        if path == "questions":
            return self._list(params)
        if path == "questions/random":
            return self._random(params)
        if parts[0] == "questions" and len(parts) == 2:
            q = self._find(parts[1])
            if not q:
                return error(404, "not_found", f"no question {parts[1]}.")
            return 200, {"data": self._with_cco(q, params), "meta": {}}, {}
        if path == "stats":
            return self._stats(params)
        return error(404, "not_found", "no such endpoint.")

    def _los(self, node):
        if self.nodes[node]["is_lo"]:
            return [self._node(node)]
        out = []
        for kid in self._children(node):
            out += self._los(kid["path_id"])
        return out

    def _list(self, params):
        qs, err = self._filtered(params)
        if err:
            return err
        try:
            limit = int(params.get("limit") or 50)
            cursor = int(params.get("cursor") or 0)
        except ValueError:
            return error(422, "validation_error", "limit and cursor must be numbers.")
        if not 1 <= limit <= 200:
            return error(422, "validation_error", "limit must be between 1 and 200.",
                         [{"field": "limit", "message": "must be between 1 and 200"}])
        qs = [q for q in qs if q["num_id"] > cursor]
        page = qs[:limit]
        next_cursor = str(page[-1]["num_id"]) if len(qs) > limit else None
        data = [self._with_cco(q, params) for q in page]
        return 200, {"data": data, "meta": {"count": len(data), "limit": limit, "next_cursor": next_cursor}}, {}

    def _random(self, params):
        if not params.get("node"):
            return error(422, "validation_error", "node is required.", [{"field": "node", "message": "required"}])
        qs, err = self._filtered(params)
        if err:
            return err
        exclude = set((params.get("exclude") or "").split(","))
        qs = [q for q in qs if str(q["num_id"]) not in exclude and q["id"] not in exclude]
        count = min(max(int(params.get("count") or 10), 1), 50)
        picked = random.sample(qs, min(count, len(qs)))
        return 200, {"data": [self._with_cco(q, params) for q in picked],
                     "meta": {"count": len(picked), "requested": count}}, {}

    def _stats(self, params):
        qs, err = self._filtered(params)
        if err:
            return err

        def by(key):
            out = {}
            for q in qs:
                out[key(q)] = out.get(key(q), 0) + 1
            return out

        data = {"total": len(qs), "by_type": by(lambda q: q["type"]), "by_difficulty": by(lambda q: q["difficulty"]),
                "by_level": by(lambda q: f'{q["cognitive"]["framework"]}:{q["cognitive"]["level"]}'),
                "by_language": by(lambda q: q["language"])}
        return 200, {"data": data, "meta": {"node": params.get("node")}}, {}

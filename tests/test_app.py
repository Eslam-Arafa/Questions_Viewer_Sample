"""The server: pages, the read-only proxy to Online_Bank, and the demo source."""

import json

import requests

from viewer import create_app
from viewer.source import Demo, OnlineBank

LO = "900-1-7-10=101-201-3001"


def test_pages_render_in_both_languages(client):
    html = client.get("/").get_data(as_text=True)
    assert 'dir="rtl"' in html and "عارض الأسئلة" in html and "بيانات تجريبية" in html
    resp = client.get("/?lang=en")
    assert 'dir="ltr"' in resp.get_data(as_text=True) and "qv_lang=en" in resp.headers["Set-Cookie"]
    assert "Questions Viewer" in client.get("/view?id=x").get_data(as_text=True)  # the cookie is kept


def test_the_api_key_never_reaches_the_page():
    app = create_app({"OB_URL": "https://ob.example/api/v1", "OB_API_KEY": "obk_secret"})
    html = app.test_client().get("/").get_data(as_text=True)
    assert "obk_secret" not in html and "ob.example" not in html


# --- demo source: the same answers as Online_Bank's read API ------------------------------

def test_cco_browsing(client):
    std = client.get("/api/cco/standards").get_json()["data"]
    assert [s["path_id"] for s in std] == ["900-1"] and std[0]["question_count"] == 15
    kids = client.get("/api/cco/nodes/900-1-7/children").get_json()["data"]
    assert [k["name"] for k in kids] == ["العلوم", "الرياضيات", "Physics (English)"]
    node = client.get(f"/api/cco/nodes/{LO}").get_json()["data"]
    assert node["is_lo"] and [b["path_id"] for b in node["breadcrumbs"]][0] == "900-1"
    los = client.get("/api/cco/nodes/900-1-7-20/los").get_json()["data"]
    assert len(los) == 2 and all(lo["is_lo"] for lo in los)
    assert client.get("/api/cco/nodes/nope").status_code == 404


def test_question_list_filters_and_paging(client):
    res = client.get(f"/api/questions?node={LO}").get_json()
    assert res["meta"]["count"] == 5 and res["meta"]["next_cursor"] is None
    res = client.get("/api/questions?node=900-1&type=fill_blank,true_false&limit=2").get_json()
    assert len(res["data"]) == 2 and all(q["type"] in ("fill_blank", "true_false") for q in res["data"])
    page2 = client.get(f"/api/questions?node=900-1&type=fill_blank,true_false&limit=2&cursor={res['meta']['next_cursor']}").get_json()
    assert {q["id"] for q in page2["data"]}.isdisjoint(q["id"] for q in res["data"])
    res = client.get("/api/questions?node=900-1&type=mcq_single&style=calculation").get_json()
    assert res["data"] and all(q["style"] == "calculation" and q["type"] == "mcq_single" for q in res["data"])
    assert client.get("/api/questions?style=no_such_style").status_code == 422
    bad = client.get("/api/questions?type=essay")
    assert bad.status_code == 422 and bad.get_json()["error"]["code"] == "validation_error"
    assert client.get("/api/questions?limit=500").status_code == 422


def test_one_question_by_id_or_num_id(client):
    q = client.get(f"/api/questions/{LO}_0001?include=cco").get_json()["data"]
    assert q["num_id"] == 10000000 and q["cco"][-1]["path_id"] == LO
    assert client.get("/api/questions/10000000").get_json()["data"]["id"] == f"{LO}_0001"
    assert client.get("/api/questions/missing_0001").status_code == 404


def test_stats_and_random(client):
    stats = client.get("/api/stats?node=900-1").get_json()["data"]
    assert stats["total"] == 15 and sum(stats["by_type"].values()) == 15
    rnd = client.get(f"/api/questions/random?node={LO}&count=3&exclude=10000000").get_json()
    assert rnd["meta"]["count"] == 3 and all(q["num_id"] != 10000000 for q in rnd["data"])
    assert client.get("/api/questions/random").status_code == 422


def test_only_read_endpoints_are_served(client):
    for path in ("/api/admin/keys", "/api/changes", "/api/questions/a/b"):
        assert client.get(path).status_code == 404
    assert client.get("/api/admin/keys").get_json()["error"]["code"] == "not_found"
    assert client.post("/api/questions").status_code == 405


def test_demo_questions_are_valid_records():
    demo = Demo()
    for q in demo.questions:
        c = q["content"]
        assert q["lo_path_id"] in demo.nodes and demo.nodes[q["lo_path_id"]]["is_lo"]
        assert c["question"] and c["correct_answer_explanation"]
        if q["type"] == "mcq_single":
            assert sum(o["is_correct"] for o in c["options"]) == 1
        if q["type"] == "fill_blank":
            for b in c["blanks"]:
                assert c["question"].count("{{%d}}" % b["number"]) == 1


# --- the proxy to Online_Bank --------------------------------------------------------------

class FakeResponse:
    def __init__(self, status, body=None, text="", headers=None):
        self.status_code, self._body, self.text, self.headers = status, body, text, headers or {}

    def json(self):
        if self._body is None:
            raise ValueError("not json")
        return self._body


class FakeSession:
    def __init__(self, response=None, exc=None):
        self.response, self.exc, self.calls = response, exc, []

    def get(self, url, **kw):
        self.calls.append((url, kw))
        if self.exc:
            raise self.exc
        return self.response


def _proxy(response=None, exc=None, **cfg):
    http = FakeSession(response, exc)
    source = OnlineBank("https://ob.example/api/v1", "obk_key", cfg.get("cf_id", ""), cfg.get("cf_secret", ""), session=http)
    return create_app({"OB_URL": "x"}, source=source).test_client(), http


def test_proxy_adds_the_key_and_forwards_allowed_params():
    client, http = _proxy(FakeResponse(200, {"data": [], "meta": {"count": 0}}, headers={"ETag": '"abc"'}),
                          cf_id="cid", cf_secret="csecret")
    resp = client.get(f"/api/questions?node={LO}&type=mcq_single&format=legacy&evil=1")
    assert resp.status_code == 200 and resp.headers["ETag"] == '"abc"'
    url, kw = http.calls[0]
    assert url == "https://ob.example/api/v1/questions"
    assert kw["params"] == {"node": LO, "type": "mcq_single"}            # format / unknown params dropped
    assert kw["headers"]["X-API-Key"] == "obk_key"
    assert kw["headers"]["CF-Access-Client-Id"] == "cid" and kw["headers"]["CF-Access-Client-Secret"] == "csecret"
    assert kw["allow_redirects"] is False


def test_proxy_passes_api_errors_and_304():
    client, _ = _proxy(FakeResponse(410, {"error": {"code": "retired", "message": "withdrawn", "details": []}}))
    resp = client.get("/api/questions/10000001")
    assert resp.status_code == 410 and resp.get_json()["error"]["code"] == "retired"
    client, http = _proxy(FakeResponse(304, headers={"ETag": '"abc"'}))
    resp = client.get("/api/questions/10000001", headers={"If-None-Match": '"abc"'})
    assert resp.status_code == 304 and http.calls[0][1]["headers"]["If-None-Match"] == '"abc"'


def test_proxy_explains_cloudflare_and_network_failures():
    client, _ = _proxy(FakeResponse(302, text="<html>login</html>"))
    resp = client.get("/api/cco/standards")
    assert resp.status_code == 502 and resp.get_json()["error"]["code"] == "upstream_auth"
    client, _ = _proxy(FakeResponse(500, text="oops"))
    assert client.get("/api/cco/standards").get_json()["error"]["code"] == "upstream_error"
    client, _ = _proxy(exc=requests.ConnectionError("down"))
    body = client.get("/api/cco/standards").get_json()
    assert body["error"]["code"] == "upstream_unavailable" and "obk_key" not in json.dumps(body)


def test_styles_per_type_for_the_style_filter():
    from viewer import registry
    styles = registry.labels("ar")["styles"]
    assert list(styles) == ["mcq_single", "mcq_multiple", "true_false", "fill_blank"]
    assert styles["mcq_multiple"] == ["select_all_that_apply", "select_exactly_n", "negative_select", "scenario_based"]
    assert "assertion_reason" not in styles["mcq_single"]        # planned styles are not published
    assert "fact_or_opinion" in styles["true_false"]             # listed in the API reference
    assert set(styles["fill_blank"]) == {"single_blank", "multiple_blanks", "first_letter_hint", "term_from_definition"}

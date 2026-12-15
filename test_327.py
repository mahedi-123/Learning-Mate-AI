"""Offline tests for the CSE 327 additions (fake LLM, no network). Run: python test_327.py"""
import json, os, tempfile
import dotenv; dotenv.load_dotenv = lambda *a, **k: False
os.environ["DATA_DIR"] = tempfile.mkdtemp()
os.environ.update(AUTH="1", NO_LIMITS="1", SECRET_KEY="t" * 32, WIKI="0",
                  LLM_BASE_URL="https://generativelanguage.googleapis.com/v1beta/openai/", LLM_API_KEY="test")
import rag
from fastapi.testclient import TestClient


def fake_llm(system, user, temperature=0.1, max_tokens=1500, fast=False):
    s = system.lower()
    if "written exam" in s:
        return json.dumps({"questions": [{"q": "What is 1NF?", "rubric": ["atomic values", "no repeating groups"], "topic": "1NF", "source": 0},
                                         {"q": "bad", "rubric": [], "source": 99}]})
    if "examiner" in s:
        return json.dumps({"score": 3, "covered": [1], "missing": [2], "feedback": "Add repeating groups."})
    if "concept map" in s:
        return json.dumps({"nodes": [{"id": "n", "label": "Normalization", "source": 0}, {"id": "a", "label": "1NF", "source": 1},
                                     {"id": "a", "label": "dup", "source": 1}], "edges": [{"from": "n", "to": "a"}, {"from": "n", "to": "zzz"}]})
    return json.dumps({})


rag.llm = fake_llm
import app  # noqa: E402
c = TestClient(app.app)
VID = next(v["video_id"] for v in rag.list_library())

r = c.post("/api/auth/signup", json={"email": "t@x.com", "password": "Passw0rd!xyz", "name": "Tester"})
assert r.status_code == 200, r.text

ex = c.post("/api/exam", json={"video_id": VID, "n": 3}).json()["questions"]
assert len(ex) == 1 and ex[0]["rubric"] == ["atomic values", "no repeating groups"], ex
g = c.post("/api/exam/grade", json={"video_id": VID, "q": ex[0]["q"], "rubric": ex[0]["rubric"], "answer": "atomic",
                                    "topic": "1NF", "start": ex[0]["start"]}).json()
assert g["score"] == 3 and g["weak_saved"] and g["missing"] == [2], g
assert c.post("/api/exam/grade", json={"video_id": VID, "q": "x", "rubric": ["a"], "answer": " "}).status_code == 400
w = c.get("/api/weak").json()["items"]
assert w and w[0]["topic"] == "1NF", w
print("written exam / AI grading / weak topics OK")

m = c.post("/api/concept_map", json={"video_id": VID}).json()
assert [n["id"] for n in m["nodes"]] == ["n", "a"] and m["edges"] == [{"from": "n", "to": "a", "label": ""}], m
print("concept map OK")

assert c.post("/api/playlist", json={"url": "https://www.youtube.com/watch?v=abc"}).status_code == 400
print("playlist link check OK")

c.post("/api/room/CSE-327!/msg", json={"text": "hello", "name": "A"})
c.post("/api/room/cse-327/sync", json={"video_id": VID, "t": 42.0, "playing": False, "name": "A"})
d = c.get("/api/room/cse-327?since=0&name=B").json()
assert d["code"] == "cse-327" and d["msgs"][0]["text"] == "hello" and d["state"]["t"] == 42.0 and set(d["online"]) == {"B"}, d
assert c.get("/api/room/cse-327?since=%d" % d["seq"]).json()["msgs"] == []
assert c.post("/api/room/cse-327/msg", json={"text": "  "}).status_code == 400
print("study room OK")

assert c.get("/api/admin/overview").status_code == 403    # no "first account is admin" rule any more
os.environ["ADMIN_EMAILS"] = "t@x.com"                     # admin only by configuration
ov = c.get("/api/admin/overview").json()
assert ov["users"][0]["email"] == "t@x.com" and ov["videos"] >= 1, ov
c3 = TestClient(app.app)
c3.post("/api/auth/signup", json={"email": "s@x.com", "password": "Passw0rd!xyz"})
assert c3.get("/api/admin/overview").status_code == 403
sid = next(u["id"] for u in c.get("/api/admin/overview").json()["users"] if u["email"] == "s@x.com")
pw = c.post(f"/api/admin/user/{sid}", json={"action": "reset"}).json()["password"]
assert c3.post("/api/auth/login", json={"email": "s@x.com", "password": pw}).status_code == 200
c.post(f"/api/admin/user/{sid}", json={"action": "disable"})
assert c3.post("/api/auth/login", json={"email": "s@x.com", "password": pw}).status_code == 401
assert c3.get("/api/history").status_code == 401                              # old session stops working too
c.post(f"/api/admin/user/{sid}", json={"action": "enable"})
assert c3.post("/api/auth/login", json={"email": "s@x.com", "password": pw}).status_code == 200
c.post(f"/api/admin/user/{sid}", json={"action": "disable"})
assert c.post(f"/api/admin/user/{sid}", json={"action": "delete"}).json()["ok"]      # admin deletes a disabled account's data
assert not any(u["email"] == "s@x.com" for u in c.get("/api/admin/overview").json()["users"])
print("admin dashboard: users / reset password / disable OK")

os.environ["LLM_DEEP_MODEL"] = "deep-model"
rag._DEEP.set(True)
assert rag._providers()[0][3] == "deep-model" and rag._providers(fast=True)[0][3] != "deep-model"
rag._DEEP.set(False)
assert rag._providers()[0][3] != "deep-model"
print("deep thinking model switch OK")

# Google sign-in (federated identity): the ID token is checked with Google; here Google is faked
import httpx, time as _t
_real_get = httpx.get
class _R:
    def __init__(s, code, d): s.status_code, s._d = code, d
    def json(s): return s._d
def _fake_google(url, params=None, **k):
    if "tokeninfo" not in url:
        return _real_get(url, params=params, **k)
    tok = (params or {}).get("id_token")
    base = {"iss": "accounts.google.com", "aud": "cid-123", "email": "g.user@gmail.com", "name": "G User",
            "email_verified": "true", "exp": str(int(_t.time()) + 600), "sub": "google-g-user"}
    if tok == "good": return _R(200, base)
    if tok == "other-app": return _R(200, {**base, "aud": "someone-else"})
    if tok == "unverified": return _R(200, {**base, "email_verified": "false"})
    return _R(400, {"error": "invalid_token"})
httpx.get = _fake_google
gc = TestClient(app.app)
assert gc.get("/api/auth/config").json()["google_client_id"] == ""
assert gc.post("/api/auth/google", json={"credential": "good"}).status_code == 400      # not configured
os.environ["GOOGLE_CLIENT_ID"] = "cid-123"
for bad in ("forged", "other-app", "unverified"):
    assert gc.post("/api/auth/google", json={"credential": bad}).status_code == 401, bad
r = gc.post("/api/auth/google", json={"credential": "good"})
assert r.status_code == 200 and r.json()["user"]["email"] == "g.user@gmail.com", r.text
assert gc.get("/api/history").status_code == 200                       # logged in by the cookie
uid = r.json()["user"]["id"]
assert TestClient(app.app).post("/api/auth/google", json={"credential": "good"}).json()["user"]["id"] == uid  # same account again
httpx.get = _real_get
print("Google sign-in (federated identity) OK")

# my data: export everything, then delete the account (needs the own email typed); the old session stops working
ex = gc.get("/api/account/export").json()
assert ex["account"]["email"] == "g.user@gmail.com" and "cards" in ex and "pw" not in str(ex["account"])
assert gc.post("/api/account/delete", json={"confirm_email": "someone@else.com"}).status_code == 400
old = gc.cookies.get("lm_session") or ""
assert gc.post("/api/account/delete", json={"confirm_email": "G.User@gmail.com"}).json()["deleted"] is True
gc.cookies.clear()
if old:
    gc.cookies.set("lm_session", old)
assert gc.get("/api/account/export").status_code == 401
assert TestClient(app.app).get("/api/account/export").status_code == 401
print("account data export / delete OK")

# password guessing: 10 wrong passwords for one email -> locked for 15 minutes (other emails are not affected)
bf = TestClient(app.app)
bf.post("/api/auth/signup", json={"email": "bf@x.com", "password": "rightpass1", "name": "B"})
codes = [bf.post("/api/auth/login", json={"email": "bf@x.com", "password": "wrong"}).status_code for _ in range(11)]
assert codes[:10] == [401] * 10 and codes[10] == 429, codes
assert bf.post("/api/auth/login", json={"email": "bf@x.com", "password": "rightpass1"}).status_code == 429
print("login brute-force lock OK")

# sessions end on the server: after log out the old token is refused even if someone kept a copy
lo = TestClient(app.app)
lo.post("/api/auth/signup", json={"email": "lo@x.com", "password": "logout-pass1"})
tok = lo.cookies.get("lm_session")
lo.post("/api/auth/logout")
assert TestClient(app.app).get("/api/history", headers={"authorization": "Bearer " + tok}).status_code == 401

# Google account linking: someone pre-registers the victim's email with a password; when the real owner signs in
# with Google, the account is linked, the attacker's password stops working and the attacker's session ends
os.environ["GOOGLE_CLIENT_ID"] = "cid-123"
def _fake_google2(url, params=None, **k):
    return _R(200, {"iss": "accounts.google.com", "aud": "cid-123", "email": "victim@gmail.com", "name": "V",
                    "email_verified": "true", "exp": str(int(_t.time()) + 600), "sub": "google-victim"})
att = TestClient(app.app)
att.post("/api/auth/signup", json={"email": "victim@gmail.com", "password": "attacker-pass"})
httpx.get = _fake_google2
own = TestClient(app.app)
assert own.post("/api/auth/google", json={"credential": "x"}).status_code == 200
httpx.get = _real_get
assert att.get("/api/history").status_code == 401                                   # attacker session ended
assert TestClient(app.app).post("/api/auth/login", json={"email": "victim@gmail.com", "password": "attacker-pass"}).status_code == 401
assert own.get("/api/history").status_code == 200
print("sessions end on logout / Google linking is safe OK")

# private uploads: a file a student uploads is visible only to that student (not to others, guests or /media)
import numpy as _np
_dim = rag.load_index(VID).E.shape[1]
rag.embed = lambda texts, kind="passage": _np.ones((len(texts), _dim), dtype="float32") / _np.sqrt(_dim)   # offline
up = TestClient(app.app); up.post("/api/auth/signup", json={"email": "up@x.com", "password": "upload-pass1"})
srt = "1\n00:00:01,000 --> 00:00:09,000\nnormalization removes redundancy in tables\n\n2\n00:00:10,000 --> 00:00:19,000\nfirst normal form needs atomic values\n"
r = up.post("/api/upload", files={"file": ("my.srt", srt.encode(), "text/plain")}, data={"title": "Private notes"})
assert r.status_code == 200, r.text
key = r.json()["video_id"]
for _ in range(100):
    j = up.get("/api/job/" + key).json()
    if j.get("status") != "running":
        break
    _t.sleep(0.1)
assert j["status"] == "done", j
pv = j["meta"]["video_id"]
assert any(m["video_id"] == pv for m in up.get("/api/library").json()["videos"])
other = TestClient(app.app); other.post("/api/auth/signup", json={"email": "other@x.com", "password": "other-pass1"})
assert not any(m["video_id"] == pv for m in other.get("/api/library").json()["videos"])
assert other.post("/api/ask", json={"video_id": pv, "question": "normalization", "clip": False}).status_code in (400, 404)
assert up.post("/api/ask", json={"video_id": pv, "question": "normalization", "clip": False}).status_code == 200
print("private uploads OK")

# spoiler-free uses the furthest watched point: rewinding to 0 s still allows what was already seen
sp = TestClient(app.app); sp.post("/api/auth/signup", json={"email": "sp@x.com", "password": "spoil-pass1"})
import app as _app, study
from starlette.requests import Request as _Req
uid_sp = sp.get("/api/auth/me").json()["user"]["id"]
study.save_progress(uid_sp, VID, 500, 900)
class _S: pass
fake = _S(); fake.state = _S(); fake.state.user = {"id": uid_sp}
assert _app._spoiler(fake, VID, 10) == 500 and _app._spoiler(fake, VID, None) is None
fake.state.user = None
assert _app._spoiler(fake, VID, 10) == 10
print("spoiler-free = furthest watched OK")

c2 = TestClient(app.app)
assert c2.post("/api/exam", json={"video_id": VID}).status_code == 401      # needs login or demo mode
# audio / video upload on the online site (no Whisper installed): Gemini transcribes 10-minute audio pieces
import asr, shutil, subprocess as _sp
if shutil.which("ffmpeg"):
    os.environ.pop("ASR_PROVIDER", None)
    assert asr.pick_provider() in ("gemini", "local")
    wav = os.path.join(os.environ["DATA_DIR"], "talk.wav")
    _sp.run(["ffmpeg", "-v", "error", "-f", "lavfi", "-i", "sine=frequency=440:duration=3", wav, "-y"], check=True)
    _post = httpx.post
    class _G:
        status_code = 200
        def json(s): return {"candidates": [{"content": {"parts": [{"text": json.dumps({"segments": [
            {"t": "00:00", "text": "normalization intro"}, {"t": "00:02", "text": "atomic values"}]})}]}}]}
    httpx.post = lambda *a, **k: _G()
    segs = asr._gemini(wav)
    httpx.post = _post
    assert [x["text"] for x in segs] == ["normalization intro", "atomic values"] and segs[1]["start"] == 2 and segs[0]["end"] == 2
    bad = up.post("/api/upload", files={"file": ("x.mp3", b"\x00" * 2000, "audio/mpeg")})
    assert bad.status_code == 400, bad.text                                          # no audio track -> refused
    print("audio upload: Gemini speech-to-text + media check OK")

print("ALL 327 TESTS PASSED")

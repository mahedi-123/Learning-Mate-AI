"""CSE 327 additions on top of the CSE 299 system:
written exam with AI grading + weak topics, concept map, YouTube playlist import, and the study room
(watch together in sync, chat, and "@ai ..." questions answered by the RAG engine)."""
import re
import threading
import time
import uuid

from fastapi import APIRouter, HTTPException, Request
from pydantic import BaseModel

import rag
import study
from rag import parse_json, yt_link

router = APIRouter()


def _ref(vid, c):
    return {"video_id": vid, "start": c["start"], "end": c["end"], "url": yt_link(vid, c["start"]),
            "preview": c["text"][:160]}


def _charge(request):
    import app  # late import: app imports this module
    app._charge(request)


def _pick(ix, n, topic=None):
    if topic:
        ev = rag.retrieve(ix, [topic], topic, k=max(n, 4), mode="hybrid")
    else:
        step = max(len(ix.chunks) / (n + 1), 1)
        ev = [ix.chunks[int(i * step)] for i in range(min(n + 1, len(ix.chunks)))]
    return sorted(ev, key=lambda c: c["start"])


# ------------------------------------------------------------ written exam + AI grading
class ExamReq(BaseModel):
    video_id: str
    n: int = 3
    topic: str = ""


def make_exam(video_id, n=3, topic=""):
    ix = rag.load_index(video_id)
    ev = _pick(ix, n, topic or None)
    if not ev:
        return []
    text = "\n\n".join(f"[{i}] {c['text'][:900]}" for i, c in enumerate(ev))
    out = parse_json(rag.llm(
        "You write short written exam questions ONLY from the given transcript passages, each with a marking rubric. "
        "Ask directly about the topic; never say 'the text', 'the passage' or 'the video' in a question. "
        + rag.lang_rule("Language: Bangla script (keep English technical terms) if the passages are Bangla, else English."),
        f"Passages:\n{text}\n\nWrite {n} questions. Return JSON: {{\"questions\": [{{\"q\": str, "
        "\"rubric\": [2-4 short key points a full answer must contain], \"topic\": 2-4 word topic, \"source\": passage index}]}",
        temperature=0.3, max_tokens=1800)) or {}
    res = []
    for q in out.get("questions", []):
        try:
            s = int(q["source"])
            rub = [str(x) for x in q.get("rubric", []) if str(x).strip()][:4]
            if 0 <= s < len(ev) and rub and str(q.get("q", "")).strip():
                res.append({"id": uuid.uuid4().hex[:10], "q": str(q["q"]), "rubric": rub,
                            "topic": str(q.get("topic", ""))[:60], **_ref(video_id, ev[s])})
        except Exception:
            continue
    return res[:n]


class GradeReq(BaseModel):
    video_id: str
    q: str
    rubric: list
    answer: str
    topic: str = ""
    start: float = 0


def grade(req: GradeReq, uid=None):
    ix = rag.load_index(req.video_id)
    ev = [c for c in ix.chunks if c["start"] <= req.start + 60 and c["end"] >= req.start - 5][:3] or ix.chunks[:2]
    passage = "\n".join(c["text"][:900] for c in ev)
    rub = "\n".join(f"{i + 1}. {r}" for i, r in enumerate(req.rubric))
    out = parse_json(rag.llm(
        "You are a fair examiner. Grade the student's answer ONLY against the rubric and the lecture passage. "
        "Give 0-10. Be kind but honest. " + rag.lang_rule("Write feedback in the same language as the question."),
        f"Lecture passage:\n{passage}\n\nQuestion: {req.q}\nRubric:\n{rub}\n\nStudent answer:\n{req.answer[:2000]}\n\n"
        "Return JSON: {\"score\": 0-10, \"covered\": [rubric numbers covered], \"missing\": [rubric numbers missing], "
        "\"feedback\": 2-3 sentences}",
        temperature=0.1, max_tokens=700, fast=True)) or {}
    try:
        score = max(0.0, min(10.0, float(out.get("score", 0))))
    except Exception:
        score = 0.0
    res = {"score": score, "feedback": str(out.get("feedback", "")),
           "covered": [int(x) for x in out.get("covered", []) if str(x).isdigit()],
           "missing": [int(x) for x in out.get("missing", []) if str(x).isdigit()]}
    if uid and score < 6:
        study._run("INSERT INTO weak_topics(id,user_id,video_id,topic,start,score,created) VALUES(?,?,?,?,?,?,?)",
                   (uuid.uuid4().hex, uid, req.video_id, req.topic or req.q[:60], req.start, score, time.time()))
        res["weak_saved"] = True
    return res


@router.post("/api/exam")
def exam(req: ExamReq, request: Request):
    _charge(request)
    try:
        return {"questions": make_exam(req.video_id, max(1, min(req.n, 5)), req.topic.strip())}
    except Exception as e:
        raise HTTPException(400, str(e)[:300])


@router.post("/api/exam/grade")
def exam_grade(req: GradeReq, request: Request):
    _charge(request)
    if not req.answer.strip():
        raise HTTPException(400, "write an answer first")
    u = request.state.user
    try:
        return grade(req, u["id"] if u else None)
    except Exception as e:
        raise HTTPException(400, str(e)[:300])


@router.get("/api/weak")
def weak(request: Request):
    u = request.state.user
    if not u:
        return {"items": []}
    rows = study._rows("SELECT video_id, topic, start, score, created FROM weak_topics WHERE user_id=? "
                       "ORDER BY created DESC", (u["id"],))
    seen, out = set(), []
    for r in rows:
        k = (r["video_id"], r["topic"].lower())
        if k not in seen:
            seen.add(k)
            out.append(r)
    return {"items": out[:30]}


# ------------------------------------------------------------ concept map
class MapReq(BaseModel):
    video_id: str


def concept_map(video_id):
    ix = rag.load_index(video_id)
    ch = ix.chunks
    step = max(len(ch) / 14, 1)
    ev = [ch[int(i * step)] for i in range(min(14, len(ch)))]
    text = "\n\n".join(f"[{i}] ({rag.fmt(c['start'])}) {c['text'][:500]}" for i, c in enumerate(ev))
    out = parse_json(rag.llm(
        "You build a concept map of a lecture ONLY from the given passages. "
        + rag.lang_rule("Labels in the language of the passages (Bangla script with English technical terms, or English)."),
        f"Passages:\n{text}\n\nReturn JSON: {{\"nodes\": [{{\"id\": short id, \"label\": 1-4 words, \"source\": passage index}}] "
        "(6-10 nodes, the first is the main topic), \"edges\": [{\"from\": id, \"to\": id, \"label\": 1-3 words}]}",
        temperature=0.2, max_tokens=1400, fast=True)) or {}
    nodes, ids = [], set()
    for n in out.get("nodes", [])[:12]:
        try:
            s = int(n.get("source", 0))
            c = ev[s] if 0 <= s < len(ev) else ev[0]
            nid = str(n["id"])[:30]
            if nid in ids or not str(n.get("label", "")).strip():
                continue
            ids.add(nid)
            nodes.append({"id": nid, "label": str(n["label"])[:40], "start": c["start"]})
        except Exception:
            continue
    edges = [{"from": str(e["from"]), "to": str(e["to"]), "label": str(e.get("label", ""))[:30]}
             for e in out.get("edges", []) if isinstance(e, dict) and str(e.get("from")) in ids and str(e.get("to")) in ids]
    return {"nodes": nodes, "edges": edges[:20]}


@router.post("/api/concept_map")
def cmap(req: MapReq, request: Request):
    _charge(request)
    try:
        return concept_map(req.video_id)
    except Exception as e:
        raise HTTPException(400, str(e)[:300])


# ------------------------------------------------------------ YouTube playlist import
class PlaylistReq(BaseModel):
    url: str


def playlist_items(url, limit=25):
    m = re.search(r"[?&]list=([A-Za-z0-9_-]+)", url) or re.fullmatch(r"\s*(PL[A-Za-z0-9_-]+)\s*", url)
    if not m:
        raise ValueError("not a playlist link (it needs ?list=...)")
    import yt_dlp
    with yt_dlp.YoutubeDL({"quiet": True, "extract_flat": True, "skip_download": True, "playlistend": limit}) as y:
        info = y.extract_info("https://www.youtube.com/playlist?list=" + m.group(1), download=False)
    items = [{"video_id": e["id"], "title": e.get("title") or e["id"]}
             for e in (info.get("entries") or []) if e and e.get("id") and len(e["id"]) == 11]
    return {"title": info.get("title") or "Playlist", "items": items[:limit]}


@router.post("/api/playlist")
def playlist(req: PlaylistReq):
    try:
        return playlist_items(req.url)
    except Exception as e:
        raise HTTPException(400, str(e)[:300])


# ------------------------------------------------------------ study room (watch together)
ROOMS = {}
_RL = threading.Lock()


def _room(code):
    code = re.sub(r"[^A-Za-z0-9_-]", "", code)[:24].lower()
    if not code:
        raise HTTPException(400, "room code needed")
    with _RL:
        now = time.time()
        for k in [k for k, r in ROOMS.items() if now - r["seen"] > 6 * 3600]:
            ROOMS.pop(k, None)
        r = ROOMS.setdefault(code, {"code": code, "msgs": [], "seq": 0, "state": None, "people": {}, "seen": now})
        r["seen"] = now
        return r


def _post(r, who, text, kind="msg", **kw):
    with _RL:
        r["seq"] += 1
        r["msgs"].append({"n": r["seq"], "who": who, "text": text, "kind": kind, "t": time.time(), **kw})
        r["msgs"] = r["msgs"][-200:]


def _who(request, name=""):
    u = getattr(request.state, "user", None)
    return (name or (u or {}).get("name") or ((u or {}).get("email") or "guest").split("@")[0])[:30]


class RoomMsg(BaseModel):
    text: str
    name: str = ""
    video_id: str = ""


class RoomSync(BaseModel):
    video_id: str
    t: float
    playing: bool = True
    name: str = ""


@router.get("/api/room/{code}")
def room_get(code: str, request: Request, since: int = 0, name: str = ""):
    r = _room(code)
    with _RL:
        r["people"][_who(request, name)] = time.time()
        online = sorted(k for k, v in r["people"].items() if time.time() - v < 25)
        return {"code": r["code"], "msgs": [m for m in r["msgs"] if m["n"] > since], "seq": r["seq"],
                "state": r["state"], "online": online, "now": time.time()}


@router.post("/api/room/{code}/sync")
def room_sync(code: str, req: RoomSync, request: Request):
    r = _room(code)
    with _RL:
        r["state"] = {"video_id": req.video_id, "t": req.t, "playing": req.playing, "at": time.time(),
                      "by": _who(request, req.name)}
    return {"ok": True}


@router.post("/api/room/{code}/msg")
def room_msg(code: str, req: RoomMsg, request: Request):
    r = _room(code)
    text = req.text.strip()[:1000]
    if not text:
        raise HTTPException(400, "empty message")
    who = _who(request, req.name)
    _post(r, who, text)
    if text.lower().startswith("@ai"):
        q = text[3:].strip(" :,")
        vid = req.video_id or ((r["state"] or {}).get("video_id"))
        if not q or not vid:
            _post(r, "AI", "Open a video in the room and write: @ai your question", "ai")
        else:
            _charge(request)
            try:
                out = rag.ask(vid, q, make_clip=False)
                if out.get("found"):
                    ans = out.get("answer") or {}
                    pts = [p["text"] for s in ans.get("sections", []) for p in s.get("points", [])]
                    body = ans.get("summary") or out.get("note") or ""
                    if pts:
                        body = (body + "\n" if body else "") + "\n".join("- " + p for p in pts[:5])
                    refs = [{"start": x["start"], "n": x.get("n")} for x in out.get("refs", [])][:5]
                    _post(r, "AI", body or "(no answer)", "ai", refs=refs, video_id=vid)
                else:
                    _post(r, "AI", "Not in this video.", "ai")
            except Exception as e:
                _post(r, "AI", "AI error: " + str(e)[:200], "ai")
    return {"ok": True}


# ------------------------------------------------------------ admin dashboard (site owner only)
def _admin(request):
    import engines
    if not engines.is_admin(request):
        raise HTTPException(403, "admin only")


@router.get("/api/admin/overview")
def admin_overview(request: Request):
    _admin(request)
    import auth
    users = study._rows("SELECT id, email, name, created FROM users ORDER BY id")
    q = {r["user_id"]: r for r in study._rows(
        "SELECT user_id, COUNT(*) AS n, MAX(created) AS last FROM history GROUP BY user_id")}
    off = auth.disabled_users()
    guests = [u for u in users if u["email"].endswith("@guest.learningmate.app")]
    people = [{**u, "questions": (q.get(u["id"]) or {}).get("n", 0), "last": (q.get(u["id"]) or {}).get("last"),
               "disabled": u["id"] in off} for u in users if u not in guests]
    act = study._rows("SELECT h.user_id, u.email, h.title, h.question, h.found, h.created FROM history h "
                      "LEFT JOIN users u ON u.id = h.user_id ORDER BY h.created DESC LIMIT 40")
    day = time.time() - 86400
    return {"users": people, "guests": len(guests), "videos": len(rag.list_library()),
            "questions": sum(r["n"] for r in q.values()),
            "questions_24h": (study._rows("SELECT COUNT(*) AS n FROM history WHERE created > ?", (day,)) or [{"n": 0}])[0]["n"],
            "activity": act, "engine": rag.engine_info(), "usage": rag.usage_today()}


class AdminUser(BaseModel):
    action: str   # disable | enable | reset | delete


@router.post("/api/admin/user/{uid}")
def admin_user(uid: int, req: AdminUser, request: Request):
    _admin(request)
    import auth
    me = getattr(request.state, "user", None)
    if req.action in ("disable", "enable"):
        if me and me.get("id") == uid and req.action == "disable":
            raise HTTPException(400, "you cannot disable your own account")
        auth.set_disabled(uid, req.action == "disable")
        return {"ok": True}
    if req.action == "reset":
        return {"ok": True, "password": auth.reset_password(uid)}
    if req.action == "delete":                 # e.g. a disabled account whose data should not be kept
        if me and me.get("id") == uid:
            raise HTTPException(400, "delete your own account from the account menu")
        auth.purge_user(uid)
        return {"ok": True}
    raise HTTPException(400, "unknown action")


@router.get("/admin")
def admin_page():
    from fastapi.responses import FileResponse
    return FileResponse("static/admin.html", headers={"Cache-Control": "no-cache"})


# ------------------------------------------------------------ my data: export + delete account
from auth import USER_TABLES  # noqa: E402


def _me(request):
    u = request.state.user
    if not u:
        raise HTTPException(401, "log in first")
    return u


@router.get("/api/account/export")
def account_export(request: Request):
    """Everything we keep about the logged-in user, as one JSON download (no password hash, no salt)."""
    u = _me(request)
    out = {"account": {"id": u["id"], "email": u["email"], "name": u.get("name")}, "exported": time.time()}
    for t in USER_TABLES:
        out[t] = study._rows(f"SELECT * FROM {t} WHERE user_id=?", (u["id"],))
    return out


class DeleteReq(BaseModel):
    confirm_email: str


@router.post("/api/account/delete")
def account_delete(req: DeleteReq, request: Request):
    """Deletes the account and all its rows. The user must type their own email to confirm."""
    from fastapi.responses import JSONResponse
    import auth
    u = _me(request)
    if req.confirm_email.strip().lower() != (u["email"] or "").lower():
        raise HTTPException(400, "type your own email to confirm")
    auth.purge_user(u["id"])
    r = JSONResponse({"deleted": True})
    r.delete_cookie(auth.COOKIE)
    return r

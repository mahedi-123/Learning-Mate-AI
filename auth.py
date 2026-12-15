"""Accounts for the hosted version (ChatGPT-style sign up / log in), no extra dependencies.

AUTH=1 in .env turns it on. Then every /api/* call needs a logged-in session cookie
(or the admin APP_PASSWORD in the x-app-key header - used by the Chrome extension / scripts).
- passwords: PBKDF2-HMAC-SHA256 (200k rounds, per-user salt), never stored in plain text
- sessions: HMAC-signed token (SECRET_KEY) in an HttpOnly cookie, 30 days
- per-user daily limit on LLM-heavy calls (DAILY_LIMIT, default 60) so one user can't burn the free quota
- storage: DATABASE_URL (Postgres, e.g. free Neon) if set - survives free-host restarts;
  else SQLite file AUTH_DB (default <DATA_DIR>/users.db). Free hosts wipe local disk on restart (docs/DEPLOY.md).
"""
import hashlib
import hmac
import json
import os
import re
import secrets
import sqlite3
import threading
import time
from pathlib import Path

import rag

_LOCK = threading.Lock()
COOKIE = "lm_session"
SESSION_DAYS = 30


def enabled():
    return os.getenv("AUTH", "0").strip().lower() in ("1", "true", "yes", "on")


def no_limits():
    """NO_LIMITS=1 (default): demo / presentation mode - no daily question limit for anyone."""
    return os.getenv("NO_LIMITS", "1") == "1"


def daily_limit():
    return int(os.getenv("DAILY_LIMIT", "60"))


def _db_path():
    return Path(os.getenv("AUTH_DB") or (rag.DATA / "users.db"))


def pg_schema():
    """327 shares one Postgres with other apps, so all our tables live in their own schema (DB_SCHEMA)."""
    s = os.getenv("DB_SCHEMA", "lm327").strip()
    return s if re.fullmatch(r"[a-z_][a-z0-9_]{0,40}", s or "") else ""


def pg_connect(url, **kw):
    import psycopg
    c = psycopg.connect(url, **kw)
    s = pg_schema()
    if s:
        c.execute(f"CREATE SCHEMA IF NOT EXISTS {s}")
        c.execute(f"SET search_path TO {s}")
        c.commit()
    return c


class _PG:
    """Tiny adapter so the same SQL runs on Postgres (DATABASE_URL, e.g. free Neon/Supabase) - accounts then
    survive free-host restarts. Translates '?' -> '%s' and SQLite-only syntax."""
    def __init__(self, url):
        import psycopg
        from psycopg.rows import dict_row
        self.c = pg_connect(url, row_factory=dict_row, autocommit=False)

    def execute(self, sql, args=()):
        sql = sql.replace("?", "%s").replace("INTEGER PRIMARY KEY", "SERIAL PRIMARY KEY").replace(" REAL", " DOUBLE PRECISION")
        if sql.lstrip().upper().startswith("INSERT OR REPLACE INTO USAGE"):
            sql = ("INSERT INTO usage(user_id,day,n) VALUES(%s,%s,%s) "
                   "ON CONFLICT(user_id,day) DO UPDATE SET n=EXCLUDED.n")
        ret = sql.lstrip().upper().startswith("INSERT INTO USERS")
        cur = self.c.execute(sql + (" RETURNING id" if ret else ""), args)
        if ret:
            class _R:
                lastrowid = cur.fetchone()["id"]
            return _R()
        return cur

    def executescript(self, script):
        for stmt in [x.strip() for x in script.split(";") if x.strip()]:
            self.execute(stmt)

    def __enter__(self):
        return self

    def __exit__(self, et, *a):
        (self.c.rollback if et else self.c.commit)()
        self.c.close()


_SCHEMA_DONE = set()


def _conn():
    if os.getenv("DATABASE_URL", "").startswith("postgres"):   # anything else (empty, "none") = use SQLite
        url = os.environ["DATABASE_URL"]
        c = _PG(url)
        if url not in _SCHEMA_DONE:        # DDL once per process, not on every request (Neon latency)
            c.executescript(_SCHEMA)
            c.c.commit()
            _SCHEMA_DONE.add(url)
        return c
    p = _db_path()
    p.parent.mkdir(parents=True, exist_ok=True)
    c = sqlite3.connect(str(p), check_same_thread=False)
    c.row_factory = sqlite3.Row
    c.executescript(_SCHEMA)
    return c


_SCHEMA = """
CREATE TABLE IF NOT EXISTS users(id INTEGER PRIMARY KEY, email TEXT UNIQUE NOT NULL, name TEXT,
    pw TEXT NOT NULL, salt TEXT NOT NULL, created REAL);
CREATE TABLE IF NOT EXISTS usage(user_id INTEGER, day TEXT, n INTEGER, PRIMARY KEY(user_id, day));
CREATE TABLE IF NOT EXISTS notes(user_id INTEGER, video_id TEXT, content TEXT, updated REAL, PRIMARY KEY(user_id, video_id));
CREATE TABLE IF NOT EXISTS history(id INTEGER PRIMARY KEY, user_id INTEGER, video_id TEXT, title TEXT,
    question TEXT, found INTEGER, answer TEXT, created REAL);
CREATE TABLE IF NOT EXISTS cards(id TEXT PRIMARY KEY, user_id INTEGER, video_id TEXT, front TEXT, back TEXT, start REAL,
    due REAL, ivl REAL, ease REAL, reps INTEGER, created REAL);
CREATE TABLE IF NOT EXISTS progress(user_id INTEGER, video_id TEXT, watched REAL, duration REAL, updated REAL,
    PRIMARY KEY(user_id, video_id));
CREATE TABLE IF NOT EXISTS quizzes(id TEXT PRIMARY KEY, user_id INTEGER, video_id TEXT, score INTEGER, total INTEGER, created REAL);
CREATE TABLE IF NOT EXISTS shares(token TEXT PRIMARY KEY, user_id INTEGER, video_id TEXT, created REAL);
CREATE TABLE IF NOT EXISTS settings(k TEXT PRIMARY KEY, v TEXT);
CREATE TABLE IF NOT EXISTS user_auth(user_id INTEGER PRIMARY KEY, google_sub TEXT, epoch INTEGER);
CREATE TABLE IF NOT EXISTS weak_topics(id TEXT PRIMARY KEY, user_id INTEGER, video_id TEXT, topic TEXT, start REAL, score REAL, created REAL);
"""


def _secret():
    s = os.getenv("SECRET_KEY")
    if s:
        return s.encode()
    f = rag.DATA / "secret.key"          # generated once per install
    if not f.exists():
        f.write_text(secrets.token_hex(32))
    return f.read_text().strip().encode()


def _hash(pw, salt):
    return hashlib.pbkdf2_hmac("sha256", pw.encode(), bytes.fromhex(salt), 200_000).hex()


EMAIL = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")


def signup(email, password, name=""):
    email = (email or "").strip().lower()
    if not EMAIL.match(email):
        raise ValueError("invalid email")
    if len(password or "") < 8:
        raise ValueError("password must be at least 8 characters")
    salt = secrets.token_hex(16)
    with _LOCK, _conn() as c:
        try:
            cur = c.execute("INSERT INTO users(email,name,pw,salt,created) VALUES(?,?,?,?,?)",
                            (email, (name or email.split("@")[0]).strip()[:60], _hash(password, salt), salt, time.time()))
        except Exception as e:
            if isinstance(e, sqlite3.IntegrityError) or "unique" in str(e).lower():
                raise ValueError("this email already has an account - log in instead")
            raise
        return {"id": cur.lastrowid, "email": email, "name": (name or email.split("@")[0]).strip()[:60]}


def login(email, password):
    with _LOCK, _conn() as c:
        r = c.execute("SELECT * FROM users WHERE email=?", ((email or "").strip().lower(),)).fetchone()
    if not r or not hmac.compare_digest(r["pw"], _hash(password or "", r["salt"])):
        raise PermissionError("wrong email or password")
    if r["id"] in disabled_users():
        raise PermissionError("this account is disabled - contact the admin")
    return {"id": r["id"], "email": r["email"], "name": r["name"]}


_DIS = {"t": 0.0, "v": set()}


def disabled_users():
    """Accounts the admin switched off (admin dashboard). Cached 20 s."""
    if time.time() - _DIS["t"] < 20:
        return _DIS["v"]
    try:
        with _LOCK, _conn() as c:
            r = c.execute("SELECT v FROM settings WHERE k='disabled_users'").fetchone()
        v = set(json.loads(r["v"])) if r else set()
    except Exception:
        v = set()
    _DIS.update(t=time.time(), v=v)
    return v


def set_disabled(uid, off):
    v = set(disabled_users())
    (v.add if off else v.discard)(int(uid))
    with _LOCK, _conn() as c:
        c.execute("DELETE FROM settings WHERE k='disabled_users'")
        c.execute("INSERT INTO settings(k,v) VALUES('disabled_users',?)", (json.dumps(sorted(v)),))
    _DIS.update(t=time.time(), v=v)
    _UCACHE.clear()


def reset_password(uid):
    pw = secrets.token_urlsafe(9)
    salt = secrets.token_hex(16)
    with _LOCK, _conn() as c:
        c.execute("UPDATE users SET pw=?, salt=? WHERE id=?", (_hash(pw, salt), salt, int(uid)))
    end_sessions(uid)                    # a reset also logs the account out everywhere
    return pw


def _auth_row(uid):
    with _LOCK, _conn() as c:
        r = c.execute("SELECT google_sub, epoch FROM user_auth WHERE user_id=?", (int(uid),)).fetchone()
    return {"google_sub": r["google_sub"], "epoch": int(r["epoch"] or 0)} if r else {"google_sub": None, "epoch": 0}


def _set_auth(uid, google_sub=None, epoch=None):
    cur = _auth_row(uid)
    sub = google_sub if google_sub is not None else cur["google_sub"]
    ep = epoch if epoch is not None else cur["epoch"]
    with _LOCK, _conn() as c:
        c.execute("DELETE FROM user_auth WHERE user_id=?", (int(uid),))
        c.execute("INSERT INTO user_auth(user_id, google_sub, epoch) VALUES(?,?,?)", (int(uid), sub, int(ep)))


def end_sessions(uid):
    """Server-side session invalidation: every token carries the user's session epoch; raising it kills all
    sessions of that user at once (log out, delete, password reset, Google account linking)."""
    _set_auth(uid, epoch=_auth_row(uid)["epoch"] + 1)
    _UCACHE.clear()


def google_user(email, name="", sub=""):
    """Federated sign-in (Google). Matching order:
    1. an account already linked to this Google account id (sub) -> log in;
    2. else an account with the same (Google-verified) email -> link it to this Google id. Because email sign-up
       does not prove email ownership, linking also replaces the old password with a random one and ends all old
       sessions, so anyone who pre-registered this email can no longer get in (account pre-hijacking);
    3. else create a new account (random password nobody knows) linked to this Google id."""
    email = (email or "").strip().lower()
    sub = str(sub or "").strip()
    if not EMAIL.match(email) or not sub:
        raise ValueError("invalid answer from Google")
    with _LOCK, _conn() as c:
        r = c.execute("SELECT u.id, u.email, u.name FROM users u JOIN user_auth a ON a.user_id = u.id "
                      "WHERE a.google_sub=?", (sub,)).fetchone()
        if not r:
            r = c.execute("SELECT id,email,name FROM users WHERE email=?", (email,)).fetchone()
            linked = False
        else:
            linked = True
    if r:
        if r["id"] in disabled_users():
            raise PermissionError("this account is disabled - contact the admin")
        if not linked:
            other = _auth_row(r["id"])["google_sub"]
            if other and other != sub:
                raise PermissionError("this email is linked to a different Google account")
            reset_password(r["id"])          # pre-hijack protection: the old password stops working
            end_sessions(r["id"])
            _set_auth(r["id"], google_sub=sub)
        return {"id": r["id"], "email": r["email"], "name": r["name"]}
    u = signup(email, secrets.token_urlsafe(24), name)
    _set_auth(u["id"], google_sub=sub)
    return u


def make_token(uid):
    exp = int(time.time()) + SESSION_DAYS * 86400
    msg = f"{uid}.{_auth_row(uid)['epoch']}.{exp}"
    return msg + "." + hmac.new(_secret(), msg.encode(), hashlib.sha256).hexdigest()


_UCACHE = {}   # token -> (expires_at, user): every /api call checks the session; skip the DB round trip for 60 s


def user_from_token(tok):
    try:
        uid, ep, exp, sig = (tok or "").split(".")
        good = hmac.new(_secret(), f"{uid}.{ep}.{exp}".encode(), hashlib.sha256).hexdigest()
        if not hmac.compare_digest(sig, good) or int(exp) < time.time():
            return None
        hit = _UCACHE.get(tok)
        if hit and hit[0] > time.time():
            return dict(hit[1])
        with _LOCK, _conn() as c:
            r = c.execute("SELECT id,email,name FROM users WHERE id=?", (int(uid),)).fetchone()
        u = dict(r) if r else None
        if u and (u["id"] in disabled_users() or int(ep) != _auth_row(u["id"])["epoch"]):
            u = None
        if u:
            if len(_UCACHE) > 5000:
                _UCACHE.clear()
            _UCACHE[tok] = (time.time() + 60, u)
        return u
    except Exception:
        return None


def _today():
    return time.strftime("%Y-%m-%d")


def used_today(uid):
    with _LOCK, _conn() as c:
        r = c.execute("SELECT n FROM usage WHERE user_id=? AND day=?", (uid, _today())).fetchone()
    return r["n"] if r else 0


def charge(uid):
    """Count one LLM-heavy request; False when the user is over today's limit."""
    with _LOCK, _conn() as c:
        r = c.execute("SELECT n FROM usage WHERE user_id=? AND day=?", (uid, _today())).fetchone()
        n = r["n"] if r else 0
        if n >= daily_limit() and not no_limits():
            return False
        c.execute("INSERT OR REPLACE INTO usage(user_id,day,n) VALUES(?,?,?)", (uid, _today(), n + 1))
    return True


def add_history(uid, video_id, title, question, out):
    ans = out.get("answer") if out.get("found") else None
    with _LOCK, _conn() as c:
        c.execute("INSERT INTO history(user_id,video_id,title,question,found,answer,created) VALUES(?,?,?,?,?,?,?)",
                  (uid, video_id, title or "", question, int(bool(out.get("found"))),
                   json.dumps(ans, ensure_ascii=False) if ans else None, time.time()))


def history(uid, limit=50):
    with _LOCK, _conn() as c:
        rows = c.execute("SELECT id,video_id,title,question,found,created FROM history WHERE user_id=? "
                         "ORDER BY id DESC LIMIT ?", (uid, limit)).fetchall()
    return [dict(r) for r in rows]


NOTE_MAX = 6_000_000  # bytes of JSON (notes html + screenshots + whiteboard images)


def get_note(uid, video_id):
    with _LOCK, _conn() as c:
        r = c.execute("SELECT content, updated FROM notes WHERE user_id=? AND video_id=?", (uid, video_id)).fetchone()
    return {"content": json.loads(r["content"]), "updated": r["updated"]} if r else {"content": None, "updated": None}


def save_note(uid, video_id, content):
    raw = json.dumps(content, ensure_ascii=False)
    if len(raw.encode()) > NOTE_MAX:
        raise ValueError("note too large (remove some screenshots)")
    now = time.time()
    with _LOCK, _conn() as c:
        cur = c.execute("UPDATE notes SET content=?, updated=? WHERE user_id=? AND video_id=?", (raw, now, uid, video_id))
        if not cur.rowcount:
            c.execute("INSERT INTO notes(user_id,video_id,content,updated) VALUES(?,?,?,?)", (uid, video_id, raw, now))
    return {"updated": now}


# ------------------------------------------------------------- guest / demo
GUEST_COOKIE = "lm_guest"
_GUEST_USE = {}          # (guest_id, day) -> n ; in memory is fine: a guest's quota only needs to hold for a day
_GUEST_IP = {}           # (ip, day) -> n   ; stops one person from minting endless guest cookies


def guest_limit():
    return int(os.getenv("GUEST_LIMIT", "8"))


def make_guest_token():
    gid = secrets.token_hex(8)
    return gid + "." + hmac.new(_secret(), ("guest:" + gid).encode(), hashlib.sha256).hexdigest()[:32]


def guest_from_token(tok):
    try:
        gid, sig = (tok or "").split(".")
        good = hmac.new(_secret(), ("guest:" + gid).encode(), hashlib.sha256).hexdigest()[:32]
        return gid if hmac.compare_digest(sig, good) else None
    except Exception:
        return None


_GUEST_MINT = {}         # (ip, day) -> new demo sessions created; stops cookie-clearing scripts


def guest_mint_ok(ip):
    day = _today()
    with _LOCK:
        n = _GUEST_MINT.get((ip, day), 0)
        if ip and n >= 50:
            return False
        _GUEST_MINT[(ip, day)] = n + 1
    return True


def guest_used(gid):
    return _GUEST_USE.get((gid, _today()), 0)


def guest_charge(gid, ip=""):
    day = _today()
    with _LOCK:
        n, m = _GUEST_USE.get((gid, day), 0), _GUEST_IP.get((ip, day), 0)
        if not no_limits() and (n >= guest_limit() or (ip and m >= guest_limit() * 3)):
            return False
        _GUEST_USE[(gid, day)] = n + 1
        if ip:
            _GUEST_IP[(ip, day)] = m + 1
    return True


def list_notes(uid):
    with _LOCK, _conn() as c:
        rows = c.execute("SELECT video_id, updated FROM notes WHERE user_id=? ORDER BY updated DESC", (uid,)).fetchall()
    return [dict(r) for r in rows]


USER_TABLES = ("notes", "history", "cards", "progress", "quizzes", "shares", "weak_topics", "usage")


def purge_user(uid):
    """Account deletion: remove every personal row. The users row stays as an empty, locked tombstone so its id
    is never given to a new account; all sessions end at once."""
    uid = int(uid)
    with _LOCK, _conn() as c:
        for t in USER_TABLES:
            c.execute(f"DELETE FROM {t} WHERE user_id=?", (uid,))
        c.execute("UPDATE users SET email=?, name='', pw=?, salt=? WHERE id=?",
                  (f"deleted-{uid}@deleted.invalid", secrets.token_hex(32), secrets.token_hex(16), uid))
    _set_auth(uid, google_sub="")
    end_sessions(uid)
    set_disabled(uid, True)

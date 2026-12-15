"""Runs every automated test suite and writes tests/TEST_REPORT.html (+ a short summary in the terminal).
Usage:  python tests/run_all.py        (or double-click tests/RUN_ALL_TESTS.bat on Windows)
Exit code 0 = everything passed. Needs no internet and no API key (the AI is replaced by a fake one)."""
import datetime
import html
import os
import subprocess
import sys
import time

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SUITES = [("test_mock.py", "Core system: RAG engine, API, accounts, study tools"),
          ("test_327.py", "CSE 327 features: exam, concept map, room, admin, deep thinking, Google sign-in, my data")]

# what each group of checks covers: (area, owner, english, bangla)
INFO = {
    "retrieval + rerank providers + progress-aware": ("AI / RAG", "Tanjim", "Hybrid search, rerank and spoiler-free search return the right passages", "Hybrid search, rerank আর spoiler-free search ঠিক অংশ খুঁজে দেয়"),
    "ask/verify/clip/not-found/spoiler-free": ("AI / RAG", "Tanjim", "Answers are cited and verified; off-topic questions say not found", "উত্তরে citation আর যাচাই হয়; বিষয়ের বাইরের প্রশ্নে 'নেই' বলে"),
    "alternatives/plan/quiz/explain": ("AI / RAG", "Tanjim", "Compare videos, watch plan, quiz and explain return valid results", "Video তুলনা, watch plan, quiz আর explain ঠিক ফল দেয়"),
    "subtitles / api-embed retry / emb mismatch / library sync": ("AI / RAG", "Tanjim", "Caption parsing, embedding retry and library loading", "Caption পড়া, embedding retry আর library load"),
    "sarvam chunking": ("AI / RAG", "Tanjim", "Speech-to-text output is split into timed chunks", "Speech-to-text-এর লেখা সময়সহ chunk-এ ভাগ হয়"),
    "API": ("Backend", "Mahedi", "Main API routes respond correctly", "প্রধান API route ঠিক উত্তর দেয়"),
    "RAG Lab trace / flags / compare / chunks / usage counters": ("AI / RAG", "Tanjim", "RAG Lab shows every pipeline step", "RAG Lab pipeline-এর প্রতিটা ধাপ দেখায়"),
    "lab endpoints": ("Backend", "Mahedi", "RAG Lab endpoints work", "RAG Lab endpoint কাজ করে"),
    "live-demo: yt-dlp failure fallback / YT_DOWNLOAD=0 / doctor (+legacy Gemini model check)": ("Backend", "Mahedi", "Fallbacks when YouTube download fails; setup doctor", "YouTube download ব্যর্থ হলে বিকল্প পথ; setup doctor"),
    "setup_keys": ("Backend", "Mahedi", "API keys are saved safely in .env", "API key নিরাপদে .env-এ save হয়"),
    "llm pool rotation / answer normalization / lenient verify": ("AI / RAG", "Tanjim", "If one AI model fails the next one answers", "একটা AI model ব্যর্থ হলে পরেরটা উত্তর দেয়"),
    "guest demo / chapters / ask-all / evalset": ("Backend", "Mahedi", "Demo (guest) mode limits, chapters, ask the whole library", "Demo (guest) mode-এর limit, chapter, পুরো library-কে প্রশ্ন"),
    "accounts / daily limit / history / youtube browse / heat / transcript / ui-language": ("Backend / Security", "Mahedi", "Sign-up, login, daily limit, history, language of answers", "Sign-up, login, দৈনিক limit, history, উত্তরের ভাষা"),
    "general-knowledge toggle": ("AI / RAG", "Tanjim", "Outside-the-video answers only when the toggle is on", "Toggle চালু থাকলেই শুধু video-র বাইরের উত্তর"),
    "cancel-on-leave": ("Backend", "Mahedi", "Background job stops when the viewer leaves", "Viewer চলে গেলে background job থামে"),
    "streaming events / follow-up memory / extension token / gzip": ("Backend", "Mahedi", "Live streaming answers, follow-up questions, extension login, compression", "Live streaming উত্তর, follow-up প্রশ্ন, extension login, compression"),
    "PDF / PowerPoint upload": ("AI / RAG", "Tanjim", "PDF and PPTX are read page by page", "PDF আর PPTX পাতা ধরে পড়া হয়"),
    "study tools / spaced repetition / dashboard / notes search+share / AI notes / OCR": ("UI features", "Namira", "Flashcards (SM-2), dashboard, notes search and share, AI notes, OCR", "Flashcard (SM-2), dashboard, notes search আর share, AI notes, OCR"),
    "AI engines panel / encrypted keys / routing / failover / test button / answer cache": ("Backend / Security", "Mahedi", "AI engines panel, encrypted keys, failover, answer cache", "AI engines panel, encrypt করা key, failover, answer cache"),
    "no-limit demo mode / answer language follows the question": ("Backend", "Mahedi", "Unlimited mode and answer language", "Unlimited mode আর উত্তরের ভাষা"),
    "roadmap / engine usage counters": ("UI features", "Namira", "Notebook roadmap and usage counters", "Notebook roadmap আর usage counter"),
    "written exam / AI grading / weak topics": ("CSE 327", "Namira", "Written exam, AI grading and weak topics", "লিখিত পরীক্ষা, AI grading আর দুর্বল topic"),
    "concept map": ("CSE 327", "Tanjim", "Concept map nodes and edges are valid", "Concept map-এর node আর edge ঠিক"),
    "playlist link check": ("CSE 327", "Namira", "Playlist import rejects non-playlist links", "Playlist import ভুল link বাতিল করে"),
    "study room": ("CSE 327", "Namira", "Room messages, online list and watch-in-sync", "Room message, online তালিকা আর একসাথে দেখা"),
    "admin dashboard: users / reset password / disable": ("Security", "Mahedi", "Only admin can manage users; disabled users are locked out", "শুধু admin user সামলাতে পারে; বন্ধ account ঢুকতে পারে না"),
    "deep thinking model switch": ("AI / RAG", "Tanjim", "Deep thinking uses the stronger model", "Deep thinking শক্তিশালী model ব্যবহার করে"),
    "Google sign-in (federated identity)": ("Security", "Mahedi", "Google login: token checked with Google (issuer, client id, expiry, verified email); account found or created", "Google login: token Google-এর কাছে যাচাই (issuer, client id, মেয়াদ, verified email); account খোঁজা বা বানানো"),
    "account data export / delete": ("Security / Privacy", "Mahedi", "A user can download all their data and delete their account; the old session stops working", "User নিজের সব data download আর account delete করতে পারে; পুরোনো session আর চলে না"),
    "login brute-force lock": ("Security", "Mahedi", "10 wrong passwords for one email from one IP lock that login for 15 minutes", "এক IP থেকে এক email-এ ১০ বার ভুল password দিলে ১৫ মিনিট login বন্ধ"),
    "sessions end on logout / Google linking is safe": ("Security", "Mahedi", "Logged-out tokens are refused by the server; Google sign-in on a pre-registered email ends the old password and sessions", "Log out-এর পর পুরোনো token server-ই বাতিল করে; আগে কেউ email দিয়ে account খুলে রাখলে Google sign-in তার password আর session বন্ধ করে"),
    "private uploads": ("Security / Privacy", "Mahedi", "An uploaded file is visible and searchable only by the student who uploaded it", "Upload করা file শুধু যে upload করেছে সে-ই দেখতে আর খুঁজতে পারে"),
    "spoiler-free = furthest watched": ("AI / RAG", "Tanjim", "Spoiler-free limit is the furthest point watched (saved progress) or the player time, whichever is later", "Spoiler-free সীমা = সবচেয়ে দূর পর্যন্ত দেখা অংশ বা player-এর সময়, যেটা পরে"),
    "audio upload: Gemini speech-to-text + media check": ("AI / RAG", "Tanjim", "Audio/video uploads are transcribed online by Gemini in 10-minute pieces; files without audio are refused", "Audio/video upload online-এ Gemini ১০ মিনিটের টুকরোয় লেখে; audio ছাড়া file বাতিল"),
}


def run_suite(fname):
    t0 = time.time()
    env = dict(os.environ, PYTHONUTF8="1", PYTHONIOENCODING="utf-8")
    p = subprocess.run([sys.executable, fname], cwd=ROOT, capture_output=True, text=True, encoding="utf-8",
                       errors="replace", env=env, timeout=900)
    groups = [ln.strip()[:-3].strip() for ln in p.stdout.splitlines() if ln.strip().endswith(" OK")]
    err = "" if p.returncode == 0 else (p.stderr or p.stdout)[-2500:]
    return groups, p.returncode == 0, err, time.time() - t0


def main():
    rows, all_ok, n = [], True, 0
    for fname, title in SUITES:
        print(f"Running {fname} ...", flush=True)
        groups, ok, err, sec = run_suite(fname)
        all_ok &= ok
        for g in groups:
            n += 1
            area, who, en, bn = INFO.get(g, ("Other", "-", g, g))
            rows.append((f"TC-{n:02d}", fname, g, area, who, en, bn, "PASS"))
        if not ok:
            n += 1
            rows.append((f"TC-{n:02d}", fname, "stopped here", "-", "-", err, err, "FAIL"))
        print(f"  {'PASS' if ok else 'FAIL'}: {len(groups)} groups of checks in {sec:.0f}s", flush=True)
    write_report(rows, all_ok)
    print("\n" + ("ALL TESTS PASSED" if all_ok else "SOME TESTS FAILED") + f" - {sum(r[7] == 'PASS' for r in rows)} of {len(rows)} test cases passed")
    print("Report: tests/TEST_REPORT.html")
    return 0 if all_ok else 1


def write_report(rows, ok):
    e = html.escape
    when = datetime.datetime.now().strftime("%Y-%m-%d %H:%M")
    trs = "".join(
        f"<tr><td>{a}</td><td><code>{e(f)}</code></td><td>{e(area)}</td><td>{e(who)}</td>"
        f"<td><span class='en'>{e(en)}</span><span class='bn'>{e(bn)}</span><div class='g'>{e(g)}</div></td>"
        f"<td class='{'ok' if r == 'PASS' else 'bad'}'>{r}</td></tr>"
        for a, f, g, area, who, en, bn, r in rows)
    passed = sum(r[7] == "PASS" for r in rows)
    doc = f"""<!doctype html><html data-lang="en" data-theme="dark"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><title>Test report · Learning Mate AI</title><style>
:root{{--bg:#0f1220;--card:#171b2e;--ink:#f3f4fb;--soft:#aeb3cc;--line:#2c3250}}
[data-theme=light]{{--bg:#f6f7fb;--card:#fff;--ink:#000;--soft:#3a3f50;--line:#dde0ea}}
body{{margin:0;background:var(--bg);color:var(--ink);font:15px/1.55 'Segoe UI',system-ui,'Nirmala UI',sans-serif}}
.w{{max-width:1050px;margin:auto;padding:18px 14px 50px}}table{{width:100%;border-collapse:collapse;background:var(--card)}}
td,th{{border-bottom:1px solid var(--line);padding:8px;text-align:left;vertical-align:top}}th{{color:var(--soft);font-size:13px}}
.ok{{color:#16a34a;font-weight:700}}.bad{{color:#dc2626;font-weight:700}}.g{{color:var(--soft);font-size:12px;margin-top:3px}}
.sum{{font-size:20px;font-weight:700;margin:10px 0 16px}}button{{background:var(--card);color:var(--ink);border:1px solid var(--line);border-radius:8px;padding:6px 12px;cursor:pointer}}
html[data-lang=en] .bn,html[data-lang=bn] .en{{display:none}}code{{font-size:12px}}
@media(max-width:700px){{td:nth-child(2),th:nth-child(2){{display:none}}}}</style></head><body><div class="w">
<div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px"><h2 style="margin:0">Learning Mate AI · Automated test report</h2>
<div><button onclick="var h=document.documentElement;h.dataset.lang=h.dataset.lang=='en'?'bn':'en'">বাংলা / English</button>
<button onclick="var h=document.documentElement;h.dataset.theme=h.dataset.theme=='dark'?'light':'dark'">Dark / Light</button></div></div>
<div class="sum {'ok' if ok else 'bad'}">{'ALL PASSED' if ok else 'SOME FAILED'} · {passed} / {len(rows)} test cases · {when}</div>
<table><tr><th>ID</th><th>Suite</th><th>Area</th><th>Owner</th><th>What is checked</th><th>Result</th></tr>{trs}</table>
</div></body></html>"""
    with open(os.path.join(ROOT, "tests", "TEST_REPORT.html"), "w", encoding="utf-8") as f:
        f.write(doc)


if __name__ == "__main__":
    sys.exit(main())

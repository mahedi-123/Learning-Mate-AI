# Learning Mate AI

A YouTube study assistant built on **Retrieval-Augmented Generation (RAG)**. Watch any YouTube video inside the site and ask questions about it — answers come only from what the video actually says, with clickable timestamps and a verification check on every claim.

**Live:** https://learning-mate-ai-cveq.onrender.com  ·  NSU CSE 327 Software Engineering · Section 7 · Group 4

**Team:** Mahedi Hasan Sakib (2312151042) · Tanjim Farah (2411267042) · Namira Nawar (2411514042) · Instructor: RSY

## Features

- **Watch instantly** — search YouTube or paste a link; the video plays right on the site (no download).
- **Demo mode** — try the sample lecture library without an account (a few free questions per day).
- **Ask across all videos** — one question searched over the whole library; the answer cites the exact video + moment and shows which videos cover the topic.
- **Auto chapters + summary** — every video gets timestamped chapters (grounded on real transcript passages) shown on the timeline.
- **Grounded Q&A** — answers with citations `[1] [2]` that jump to the exact moment in the video; says "not found" instead of guessing.
- **Topic timeline** — a heat-map showing where in the video a topic is discussed.
- **Notebook** — type, draw, take screenshots of the player, add timestamps, ask the AI, export to PDF.
- **Study tools** — quiz, "explain this part", watch plan, compare videos.
- **RAG Lab** (`/lab`) — shows every pipeline step live (query rewrite, hybrid retrieval, rerank, grading, answer, claim verification), plus an Evaluation tab with measured Hit@5 / MRR per retrieval mode and a one-click live test run.
- **Bangla / English** — full UI switch; handles Bangla, English and Banglish questions.
- **Written exam + AI grading** — answer in your own words; the AI marks it against a rubric and saves weak topics for revision.
- **Concept map** — the ideas of a lecture as a clickable map; each concept jumps to its timestamp.
- **Study room** — study together: everyone in a room follows the same video moment, chats, and can ask the lecture with `@ai`.
- **Playlist import** — paste a YouTube playlist link and every video is added to the library.
- **Wikipedia sources** — "Outside the video" answers come with a Wikipedia source link.
- **Animated background** — futuristic aurora, neon particles and a moving grid on every page.
- **Sign in with Google** (federated identity) — Google's button gives an ID token; the server checks it with Google (issuer, our client id, expiry, verified email) and finds or creates the account. Set `GOOGLE_CLIENT_ID` to turn it on.
- Accounts, question history, daily usage limit; works on phones and desktop.

## Who built what

| Member | Part | Main files |
|---|---|---|
| Mahedi Hasan Sakib | Backend, security, deployment | `app.py`, `auth.py`, `engines.py`, `pc_server.py`, `Dockerfile`, `render.yaml`, `RUN_PROJECT.bat` |
| Tanjim Farah | AI engine (RAG) | `rag.py`, `features.py`, `asr.py`, `eval.py`, `library/`, `test_mock.py` |
| Namira Nawar | UI / UX, CSE 327 features | `static/`, `study.py`, `extra327.py`, `extension/`, `test_327.py` |

## How the RAG pipeline works

```
captions → semantic chunks → embeddings (dense) + BM25 (sparse)
question → rewrite / HyDE → hybrid search → RRF fusion → LLM rerank
        → relevance grading (corrective RAG) → grounded answer with citations
        → claim-by-claim verification → answer + timestamps
```

Details: [`docs/RAG_ARCHITECTURE.md`](docs/RAG_ARCHITECTURE.md) · Evaluation results: [`docs/EVALUATION.md`](docs/EVALUATION.md)

## Tech stack

Python · FastAPI · Gemini API (OpenAI-compatible) · rank-BM25 · NumPy · yt-dlp / youtube-transcript-api · SQLite / PostgreSQL · vanilla JS · YouTube IFrame API · Docker · Render

## Run locally

**Windows (one click):** double-click `RUN_PROJECT.bat`. The first run installs Python packages and asks once for a free Gemini key (https://aistudio.google.com/apikey); then the site opens at http://localhost:8000.

**Any OS:**
```bash
pip install -r requirements.txt
python first_run.py       # creates .env and asks for the Gemini key once
python run.py             # open http://localhost:8000
```
Tests: double-click `tests/RUN_ALL_TESTS.bat` (or `python tests/run_all.py`) - runs every test offline and writes `tests/TEST_REPORT.html`. How testing works: `tests/TESTING_GUIDE.html`. Deployment guide: [`docs/DEPLOY.md`](docs/DEPLOY.md).

## Project structure

| Path | What it is |
|---|---|
| `rag.py` | chunking, embeddings, hybrid retrieval, rerank, grading, answer, verification |
| `features.py` | YouTube search, quiz, explain, watch plan, comparisons |
| `app.py` | FastAPI server and API |
| `auth.py` | accounts, sessions, usage limits, notes |
| `static/` | web app (`index.html`, notebook, RAG Lab) |
| `extension/` | Chrome extension (side panel on youtube.com) |
| `eval.py`, `eval_set.json` | retrieval and end-to-end evaluation |

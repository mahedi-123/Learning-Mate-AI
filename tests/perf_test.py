"""Performance / load test used for SRS section 5.1 (NFR-PER-1, -2, -6).

Usage:
  python tests/perf_test.py --url https://learning-mate-ai-cveq.onrender.com --users 20 --minutes 5
  python tests/perf_test.py --url http://localhost:8000 --users 20 --minutes 5

Every simulated user opens a demo (guest) session, then asks one question every 30 s about a sample lecture.
Half of the questions repeat earlier ones (cache hits), half are new. It prints p50 / p90 / max response time
for cached and uncached answers, the time to the first streamed byte, and how many 4xx / 5xx answers came back.
Nothing is changed on the site; only demo sessions are used. Needs: pip install httpx
"""
import argparse
import asyncio
import random
import statistics
import time

import httpx

QUESTIONS = ["what is normalization", "what is first normal form", "what is a binary tree",
             "types of binary tree", "what is a computer network", "what is LAN", "what is a variable in python",
             "how does a for loop work", "difference between 2NF and 3NF", "what is a full binary tree"]


def pct(xs, p):
    if not xs:
        return float("nan")
    xs = sorted(xs)
    return xs[min(len(xs) - 1, int(round(p / 100 * (len(xs) - 1))))]


async def user(i, a, stats, stop_at):
    async with httpx.AsyncClient(base_url=a.url, timeout=120) as c:
        await c.post("/api/auth/guest")
        lib = (await c.get("/api/library")).json().get("videos", [])
        if not lib:
            stats["errors"].append("library empty")
            return
        vid = lib[i % len(lib)]["video_id"]
        n = 0
        while time.time() < stop_at:
            cached = n > 0 and random.random() < 0.5
            q = QUESTIONS[0] if cached else random.choice(QUESTIONS) + f" ({i}-{n})"
            t0 = time.perf_counter()
            first = None
            try:
                async with c.stream("POST", "/api/ask_stream", json={"video_id": vid, "question": q, "clip": False}) as r:
                    async for _ in r.aiter_bytes():
                        first = first or time.perf_counter() - t0
                    code = r.status_code
            except Exception as e:
                code, first = 599, None
                stats["errors"].append(str(e)[:80])
            dt = time.perf_counter() - t0
            stats["codes"][code] = stats["codes"].get(code, 0) + 1
            if code == 200:
                stats["cached" if cached else "fresh"].append(dt)
                if first is not None and not cached:
                    stats["first"].append(first)
            n += 1
            await asyncio.sleep(max(0.0, 30 - dt))


async def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--url", default="http://localhost:8000")
    ap.add_argument("--users", type=int, default=20)
    ap.add_argument("--minutes", type=float, default=5)
    a = ap.parse_args()
    stats = {"fresh": [], "cached": [], "first": [], "codes": {}, "errors": []}
    stop_at = time.time() + a.minutes * 60
    await asyncio.gather(*(user(i, a, stats, stop_at) for i in range(a.users)))
    print(f"\n{a.users} users, {a.minutes} min, {a.url}")
    for k, label in (("fresh", "new question (full answer)"), ("cached", "repeated question (cache)"),
                     ("first", "time to first streamed text")):
        xs = stats[k]
        print(f"  {label:32s} n={len(xs):4d}  p50={pct(xs, 50):6.1f}s  p90={pct(xs, 90):6.1f}s  max={max(xs or [0]):6.1f}s")
    print("  HTTP status counts:", dict(sorted(stats["codes"].items())))
    five = sum(v for k, v in stats["codes"].items() if k >= 500 and k != 599)
    print("  RESULT:", "PASS - no HTTP 5xx" if five == 0 else f"FAIL - {five} HTTP 5xx answers")
    if stats["errors"]:
        print("  network errors:", len(stats["errors"]), "e.g.", stats["errors"][0])


if __name__ == "__main__":
    asyncio.run(main())

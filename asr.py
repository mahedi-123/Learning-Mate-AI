"""ASR providers: local faster-whisper, or Sarvam (Bangla-first API). Returns [{start,end,text}]."""
import glob
import os
import subprocess
import tempfile
import time


def pick_provider():
    """ASR_PROVIDER=auto (default): local Whisper if installed (team PC), else Gemini (online site), else Sarvam."""
    p = os.getenv("ASR_PROVIDER", "auto").strip().lower() or "auto"
    if p != "auto":
        return p
    import importlib.util
    if importlib.util.find_spec("faster_whisper") is not None:
        return "local"
    if os.getenv("LLM_API_KEY") and "generativelanguage" in os.getenv("LLM_BASE_URL", ""):
        return "gemini"
    if os.getenv("SARVAM_API_KEY"):
        return "sarvam"
    raise RuntimeError("no speech-to-text engine: install faster-whisper, or set a Gemini key (LLM_API_KEY)")


def transcribe_media(path, provider=None, should_stop=None):
    provider = provider or pick_provider()
    if provider == "sarvam":
        return _sarvam(path)
    if provider == "gemini":
        return _gemini(path, should_stop)
    return _local(path, should_stop)


GEMINI_CHUNK_SEC = 600


def _gemini(path, should_stop=None):
    """Gemini audio understanding: ffmpeg cuts the audio into 10-minute mono MP3 pieces; each piece is sent
    inline and comes back as timed segments, shifted by the piece's start time."""
    import base64
    import json
    import re
    import httpx
    key = os.getenv("LLM_API_KEY")
    models = [m for m in [os.getenv("TRANSCRIBE_MODEL"), "gemini-3.5-flash", "gemini-3.5-flash-lite",
                          "gemini-flash-lite-latest"] if m]
    prompt = ("Transcribe the speech in this audio with timestamps. Keep the spoken language (Bangla in Bangla "
              "script, English in English, keep English technical terms). Segments of about 10-20 seconds. "
              "Return ONLY JSON: {\"segments\": [{\"t\": \"MM:SS\" start time, \"text\": str}]}")
    out = []
    with tempfile.TemporaryDirectory() as d:
        subprocess.run(["ffmpeg", "-v", "error", "-i", str(path), "-vn", "-ac", "1", "-ar", "16000", "-b:a", "48k",
                        "-f", "segment", "-segment_time", str(GEMINI_CHUNK_SEC), os.path.join(d, "p%03d.mp3")],
                       check=True, timeout=1800)
        for i, piece in enumerate(sorted(glob.glob(os.path.join(d, "p*.mp3")))):
            if should_stop and should_stop():
                import rag
                raise rag.JobCancelled()
            data = base64.b64encode(open(piece, "rb").read()).decode()
            body = {"contents": [{"parts": [{"inline_data": {"mime_type": "audio/mp3", "data": data}}, {"text": prompt}]}],
                    "generationConfig": {"responseMimeType": "application/json", "temperature": 0, "maxOutputTokens": 30000}}
            segs, err = None, ""
            for m in models * 2:
                try:
                    r = httpx.post(f"https://generativelanguage.googleapis.com/v1beta/models/{m}:generateContent",
                                   params={"key": key}, json=body, timeout=600)
                    if r.status_code != 200:
                        err = f"{m}: HTTP {r.status_code}"
                        time.sleep(2 if r.status_code in (429, 503) else 0)
                        continue
                    txt = "".join(p.get("text", "") for p in r.json()["candidates"][0]["content"]["parts"])
                    txt = re.sub(r"^```(json)?|```$", "", txt.strip())
                    segs = json.loads(txt).get("segments") or []
                    break
                except Exception as e:
                    err = f"{m}: {str(e)[:80]}"
            if segs is None:
                raise RuntimeError("speech-to-text failed (" + err + ")")
            base = i * GEMINI_CHUNK_SEC
            for x in segs:
                if isinstance(x, dict) and str(x.get("text", "")).strip():
                    t = str(x.get("t", "0"))
                    sec = sum(float(v) * 60 ** k for k, v in enumerate(reversed(t.split(":")))) if re.fullmatch(r"[\d:.]+", t) else 0
                    out.append({"start": base + sec, "text": str(x["text"]).strip()})
    out.sort(key=lambda z: z["start"])
    for a, b in zip(out, out[1:] + [None]):
        a["end"] = max(a["start"] + 1, b["start"] if b else a["start"] + 15)
    return out


def _local(path, should_stop=None):
    from faster_whisper import WhisperModel
    model = WhisperModel(os.getenv("WHISPER_MODEL", "small"), device="auto", compute_type="auto")
    lang = os.getenv("ASR_LANG") or None
    if lang and "-" in lang:  # allow bn-IN style
        lang = lang.split("-")[0]
    if lang == "unknown":
        lang = None
    segs, _ = model.transcribe(str(path), language=lang, vad_filter=True, beam_size=5)
    out = []
    for s in segs:                       # segments are decoded lazily: stop the GPU work as soon as asked
        if should_stop and should_stop():
            import rag
            raise rag.JobCancelled()
        out.append({"start": s.start, "end": s.end, "text": s.text.strip()})
    return out


def _sarvam(path, chunk=None):
    """Sarvam REST accepts <=30s per request -> split with ffmpeg into short WAV chunks."""
    import httpx
    chunk = chunk or int(os.getenv("ASR_CHUNK_SEC", "25"))
    key = os.environ["SARVAM_API_KEY"]
    model = os.getenv("SARVAM_MODEL", "saaras:v3")
    lang = os.getenv("ASR_LANG") or "bn-IN"
    segs = []
    with tempfile.TemporaryDirectory() as d:
        subprocess.run(["ffmpeg", "-y", "-i", str(path), "-vn", "-ac", "1", "-ar", "16000",
                        "-f", "segment", "-segment_time", str(chunk), "-c:a", "pcm_s16le",
                        f"{d}/c_%05d.wav"], check=True, capture_output=True)
        for i, f in enumerate(sorted(glob.glob(f"{d}/c_*.wav"))):
            data = {"language_code": lang, "model": model}
            if model.startswith("saaras"):
                data["mode"] = "transcribe"
            r = None
            for attempt in range(4):
                with open(f, "rb") as fh:
                    r = httpx.post("https://api.sarvam.ai/speech-to-text",
                                   headers={"api-subscription-key": key},
                                   files={"file": (os.path.basename(f), fh, "audio/wav")},
                                   data=data, timeout=120)
                if r.status_code == 429:
                    time.sleep(2 ** attempt * 2)
                    continue
                r.raise_for_status()
                break
            else:
                r.raise_for_status()
            text = (r.json().get("transcript") or "").strip()
            if text:
                segs.append({"start": i * chunk, "end": (i + 1) * chunk, "text": text})
    return segs

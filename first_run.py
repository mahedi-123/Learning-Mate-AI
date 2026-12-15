"""First run on a new PC: makes .env from .env.example and asks for the free Gemini key once.
Called by RUN_PROJECT.bat before the app starts. Safe to run again (does nothing when already set)."""
import getpass
import os
import shutil

from setup_keys import set_env

here = os.path.dirname(os.path.abspath(__file__))
env = os.path.join(here, ".env")
if not os.path.exists(env):
    shutil.copy(os.path.join(here, ".env.example"), env)
text = open(env, encoding="utf-8").read()
if "LLM_API_KEY=your_key_here" in text or "\nLLM_API_KEY=\n" in text:
    print("\nAI answers need a free Gemini key: https://aistudio.google.com/apikey")
    key = getpass.getpass("Paste the key and press Enter (hidden; Enter = skip for now): ").strip()
    if key:
        set_env(env, "LLM_API_KEY", key)
        print("Key saved in .env (this PC only).")
    else:
        print("Skipped. The site opens, but AI answers will fail until you add the key to .env.")

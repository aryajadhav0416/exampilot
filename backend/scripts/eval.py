import argparse
import asyncio
import json
import os
import sys
import httpx
from dotenv import load_dotenv

BACKEND_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PROJECT_DIR = os.path.dirname(BACKEND_DIR)
sys.path.insert(0, BACKEND_DIR)

from app.ask import match_chunks
from app.embed import embed_texts


async def sign_in(email: str, password: str) -> str:
    """Sign in via Supabase password grant and return the user's access token."""
    supabase_url = os.getenv("SUPABASE_URL")
    supabase_anon_key = os.getenv("SUPABASE_ANON_KEY")
    if not supabase_url or not supabase_anon_key:
        raise RuntimeError("SUPABASE_URL and SUPABASE_ANON_KEY must be set.")

    async with httpx.AsyncClient() as client:
        res = await client.post(
            f"{supabase_url.rstrip('/')}/auth/v1/token?grant_type=password",
            headers={
                "apikey": supabase_anon_key,
                "Content-Type": "application/json",
            },
            json={"email": email, "password": password},
            timeout=10.0,
        )

    if res.status_code != 200:
        raise RuntimeError(f"Sign-in failed ({res.status_code}).")

    return res.json()["access_token"]


async def main(show_details: bool):
    load_dotenv(os.path.join(BACKEND_DIR, ".env"))

    email = os.getenv("EVAL_EMAIL")
    password = os.getenv("EVAL_PASSWORD")
    if not email or not password:
        raise RuntimeError("EVAL_EMAIL and EVAL_PASSWORD must be set in backend/.env.")

    token = await sign_in(email, password)

    questions_path = os.path.join(PROJECT_DIR, "eval", "questions.json")
    with open(questions_path, "r", encoding="utf-8") as f:
        questions = json.load(f)

    top1_hits = 0
    top3_hits = 0

    for item in questions:
        question = item["question"]
        needle = item["expectedSnippet"].lower()

        embeddings, _dims = await embed_texts([question])
        chunks = await match_chunks(embeddings[0], token, match_count=3)

        hit_top1 = bool(chunks) and needle in chunks[0]["content"].lower()
        hit_top3 = any(needle in c["content"].lower() for c in chunks[:3])

        if hit_top1:
            top1_hits += 1
        if hit_top3:
            top3_hits += 1

        print(
            f"[top1: {'YES' if hit_top1 else 'NO '}, "
            f"top3: {'YES' if hit_top3 else 'NO '}] {question}"
        )

        if show_details and not hit_top3:
            for idx, c in enumerate(chunks[:3], start=1):
                preview = " ".join(c["content"].split())[:150]
                sim = float(c.get("similarity", 0.0))
                print(f"    #{idx} (sim={sim:.4f}): {preview}...")

    total = len(questions)
    top1_rate = (top1_hits / total) if total else 0.0
    top3_rate = (top3_hits / total) if total else 0.0

    print(f"\nTop-1 Hit Rate: {top1_hits}/{total} ({top1_rate * 100:.1f}%)")
    print(f"Top-3 Hit Rate: {top3_hits}/{total} ({top3_rate * 100:.1f}%)")

    baseline_path = os.path.join(PROJECT_DIR, "eval", "baseline.json")
    with open(baseline_path, "r", encoding="utf-8") as f:
        baseline = json.load(f)

    if baseline["top1"] - top1_rate > 0.05:
        print(
            f"WARNING: Top-1 hit rate ({top1_rate * 100:.1f}%) dropped more than 5 "
            f"percentage points below baseline ({baseline['top1'] * 100:.1f}%)."
        )
    if baseline["top3"] - top3_rate > 0.05:
        print(
            f"WARNING: Top-3 hit rate ({top3_rate * 100:.1f}%) dropped more than 5 "
            f"percentage points below baseline ({baseline['top3'] * 100:.1f}%)."
        )


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="Evaluate retrieval hit rates.")
    parser.add_argument(
        "--details",
        action="store_true",
        help="Print top 3 chunk previews for missed questions.",
    )
    args = parser.parse_args()
    asyncio.run(main(args.details))


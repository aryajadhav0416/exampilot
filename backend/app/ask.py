import asyncio
import json
import logging
import os
import httpx
from fastapi import HTTPException
from pydantic import BaseModel, ValidationError

from app.embed import embed_texts

logger = logging.getLogger(__name__)
RETRY_WAITS_SECONDS = (1, 2, 4)


class LlmAnswer(BaseModel):
    covered: bool
    answer: str
    source_chunk_ids: list[int]


async def match_chunks(
    query_embedding: list[float],
    token: str,
    match_count: int = 4,
) -> list[dict]:
    """Call Supabase match_chunks RPC with the user's access token."""
    supabase_url = os.getenv("SUPABASE_URL")
    supabase_anon_key = os.getenv("SUPABASE_ANON_KEY")
    if not supabase_url or not supabase_anon_key:
        raise HTTPException(
            status_code=500, detail="Supabase environment variables are missing."
        )

    async with httpx.AsyncClient() as client:
        res = await client.post(
            f"{supabase_url.rstrip('/')}/rest/v1/rpc/match_chunks",
            headers={
                "apikey": supabase_anon_key,
                "Authorization": f"Bearer {token}",
                "Content-Type": "application/json",
            },
            json={"query_embedding": query_embedding, "match_count": match_count},
            timeout=15.0,
        )

    if res.status_code != 200:
        logger.error("match_chunks failed with status %s", res.status_code)
        raise HTTPException(status_code=500, detail="Failed to search notes.")

    return res.json()


async def _call_gemini_model(
    client: httpx.AsyncClient,
    model: str,
    prompt: str,
    api_key: str,
) -> str:
    url = (
        f"https://generativelanguage.googleapis.com/v1beta/models/"
        f"{model}:generateContent?key={api_key}"
    )
    payload = {
        "contents": [{"parts": [{"text": prompt}]}],
        "generationConfig": {"responseMimeType": "application/json"},
    }

    last_status: int | None = None
    for attempt in range(len(RETRY_WAITS_SECONDS) + 1):
        res = await client.post(url, json=payload, timeout=30.0)
        last_status = res.status_code

        if res.status_code == 200:
            data = res.json()
            text = (
                data.get("candidates", [{}])[0]
                .get("content", {})
                .get("parts", [{}])[0]
                .get("text")
            )
            if not isinstance(text, str):
                raise HTTPException(
                    status_code=502, detail="LLM returned an empty response."
                )
            return text

        # Fail fast on client/auth errors; never expose raw provider error
        if res.status_code in (400, 401, 403):
            logger.error("Gemini rejected request (%s): %s", res.status_code, res.text)
            raise HTTPException(
                status_code=400, detail="LLM request was rejected by the provider."
            )

        if res.status_code in (429, 503) and attempt < len(RETRY_WAITS_SECONDS):
            logger.warning("Gemini returned %s, retrying...", res.status_code)
            await asyncio.sleep(RETRY_WAITS_SECONDS[attempt])
            continue

        logger.error("Gemini error (%s): %s", res.status_code, res.text)
        break

    if last_status in (429, 503):
        raise HTTPException(
            status_code=503,
            detail="AI service is temporarily unavailable. Please try again.",
        )

    raise HTTPException(status_code=502, detail="Failed to generate an answer.")


async def call_llm(prompt: str) -> str:
    """Call the configured LLM, retrying 429/503 and falling back if configured."""
    api_key = os.getenv("GEMINI_API_KEY")
    if not api_key:
        raise HTTPException(status_code=500, detail="GEMINI_API_KEY is not set.")

    primary_model = os.getenv("GEMINI_MODEL", "gemini-3.5-flash-lite")
    fallback_model = os.getenv("FALLBACK_MODEL", "").strip()

    async with httpx.AsyncClient() as client:
        try:
            return await _call_gemini_model(client, primary_model, prompt, api_key)
        except HTTPException as exc:
            if exc.status_code == 503 and fallback_model:
                logger.warning("Primary model unavailable, trying fallback %s", fallback_model)
                return await _call_gemini_model(
                    client, fallback_model, prompt, api_key
                )
            raise


def _parse_llm_answer(raw_reply: str) -> LlmAnswer:
    data = json.loads(raw_reply)
    return LlmAnswer.model_validate(data)


async def answer_question(question: str, token: str) -> dict:
    embeddings, _dims = await embed_texts([question])
    chunks = await match_chunks(embeddings[0], token, match_count=4)

    threshold = float(os.getenv("SIMILARITY_THRESHOLD", "0.68"))
    best_similarity = float(chunks[0]["similarity"]) if chunks else 0.0

    logger.info(
        "Best similarity score: %.4f | Threshold: %.2f | Retrieved chunks: %d",
        best_similarity,
        threshold,
        len(chunks),
    )

    if not chunks or best_similarity < threshold:
        return {"covered": False, "answer": None, "sources": []}

    context = "\n\n".join(
        f"[Chunk {c['id']}]: {c['content']}" for c in chunks
    )
    base_prompt = (
        "You are a study assistant. Answer the question ONLY using the provided chunks below.\n"
        'If the chunks do not contain enough information to answer the question, set "covered" to false and explain that the notes do not cover it.\n'
        "Reply ONLY with valid JSON matching this exact shape:\n"
        '{ "covered": boolean, "answer": string, "source_chunk_ids": number[] }\n\n'
        f"Chunks:\n{context}\n\nQuestion: {question}"
    )

    raw_reply = await call_llm(base_prompt)
    try:
        parsed = _parse_llm_answer(raw_reply)
    except (json.JSONDecodeError, ValidationError) as err:
        retry_prompt = (
            f"{base_prompt}\n\n"
            f"Your previous response was invalid: {err}\n"
            'Return valid JSON matching { "covered": boolean, "answer": string, "source_chunk_ids": number[] }.'
        )
        raw_reply = await call_llm(retry_prompt)
        try:
            parsed = _parse_llm_answer(raw_reply)
        except (json.JSONDecodeError, ValidationError):
            raise HTTPException(
                status_code=502,
                detail="The AI returned an invalid response format. Please try again.",
            )

    if not parsed.covered:
        return {"covered": False, "answer": None, "sources": []}

    source_ids = set(parsed.source_chunk_ids)
    sources = [c["content"] for c in chunks if c["id"] in source_ids]
    return {"covered": True, "answer": parsed.answer, "sources": sources}


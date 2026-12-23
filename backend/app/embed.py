import asyncio
import os
import httpx
from fastapi import HTTPException
from pydantic import BaseModel

BATCH_SIZE = 5
RETRY_WAITS_SECONDS = (1, 2, 4)


class _GeminiEmbedResponse(BaseModel):
    class _Embedding(BaseModel):
        values: list[float]

    embedding: _Embedding


async def _embed_single(
    client: httpx.AsyncClient,
    text: str,
    model: str,
    dimensions: int,
    api_key: str,
) -> list[float]:
    url = (
        f"https://generativelanguage.googleapis.com/v1beta/models/"
        f"{model}:embedContent?key={api_key}"
    )
    payload = {
        "model": f"models/{model}",
        "content": {"parts": [{"text": text}]},
        "outputDimensionality": dimensions,
    }

    last_status: int | None = None
    for attempt in range(len(RETRY_WAITS_SECONDS) + 1):
        response = await client.post(url, json=payload, timeout=15.0)
        last_status = response.status_code

        if response.status_code == 200:
            parsed = _GeminiEmbedResponse.model_validate(response.json())
            if len(parsed.embedding.values) != dimensions:
                raise HTTPException(
                    status_code=502,
                    detail="Embedding provider returned unexpected dimensions.",
                )
            return parsed.embedding.values

        # Fail fast on client/auth errors
        if response.status_code in (400, 401, 403):
            raise HTTPException(
                status_code=400,
                detail="Embedding request was rejected by the provider.",
            )

        if response.status_code in (429, 503) and attempt < len(RETRY_WAITS_SECONDS):
            await asyncio.sleep(RETRY_WAITS_SECONDS[attempt])
            continue

        break

    if last_status in (429, 503):
        raise HTTPException(
            status_code=503,
            detail="Embedding service is temporarily unavailable. Please try again.",
        )

    raise HTTPException(
        status_code=502,
        detail="Failed to generate embeddings.",
    )


async def embed_texts(texts: list[str]) -> tuple[list[list[float]], int]:
    """Embed a list of texts in small batches using Gemini."""
    api_key = os.getenv("GEMINI_API_KEY")
    if not api_key:
        raise HTTPException(status_code=500, detail="GEMINI_API_KEY is not set.")

    model = os.getenv("GEMINI_EMBEDDING_MODEL", "gemini-embedding-001")
    dimensions = int(os.getenv("EMBEDDING_DIMENSIONS", "768"))

    embeddings: list[list[float]] = []
    async with httpx.AsyncClient() as client:
        for i in range(0, len(texts), BATCH_SIZE):
            batch = texts[i : i + BATCH_SIZE]
            batch_results = await asyncio.gather(
                *[
                    _embed_single(client, text, model, dimensions, api_key)
                    for text in batch
                ]
            )
            embeddings.extend(batch_results)

    return embeddings, dimensions


import os
import fitz
import httpx
from dotenv import load_dotenv
from fastapi import Depends, FastAPI, File, Header, HTTPException, UploadFile
from pydantic import BaseModel, Field, field_validator, model_validator

from app.ask import answer_question, match_chunks
from app.chunking import chunk_text
from app.embed import embed_texts
load_dotenv()

MAX_FILE_BYTES = 5 * 1024 * 1024  # 5 MB

app = FastAPI()

import logging

logging.basicConfig(
    level=logging.INFO,
    format="%(levelname)s: %(name)s: %(message)s",
    force=True
)
async def verify_supabase_token(
    authorization: str | None = Header(default=None),
) -> str:
    """Verify the Bearer token against Supabase Auth and return the token."""
    if not authorization or not authorization.startswith("Bearer "):
        raise HTTPException(status_code=401, detail="Missing or invalid token.")

    token = authorization.removeprefix("Bearer ").strip()
    if not token:
        raise HTTPException(status_code=401, detail="Missing or invalid token.")

    supabase_url = os.getenv("SUPABASE_URL")
    supabase_anon_key = os.getenv("SUPABASE_ANON_KEY")
    if not supabase_url or not supabase_anon_key:
        raise HTTPException(
            status_code=500, detail="Supabase environment variables are missing."
        )

    async with httpx.AsyncClient() as client:
        response = await client.get(
            f"{supabase_url.rstrip('/')}/auth/v1/user",
            headers={
                "Authorization": f"Bearer {token}",
                "apikey": supabase_anon_key,
            },
            timeout=10.0,
        )

    if response.status_code != 200:
        raise HTTPException(status_code=401, detail="Invalid or expired token.")

    return token


@app.get("/health")
def health():
    return {"status": "ok"}


async def _extract_pdf_text(file: UploadFile) -> tuple[str, int]:
    """Validate an uploaded PDF (max 5 MB) and return (text, page_count)."""
    is_pdf = file.content_type == "application/pdf" or (
        file.filename is not None and file.filename.lower().endswith(".pdf")
    )
    if not is_pdf:
        raise HTTPException(
            status_code=400, detail="Wrong file type. Only PDF files are allowed."
        )

    contents = await file.read()
    if len(contents) > MAX_FILE_BYTES:
        raise HTTPException(
            status_code=400, detail="File is too large. Maximum size is 5 MB."
        )

    try:
        doc = fitz.open(stream=contents, filetype="pdf")
    except Exception:
        raise HTTPException(status_code=400, detail="Failed to read the PDF file.")

    try:
        pages = len(doc)
        text = "\n".join(page.get_text() for page in doc).strip()
    finally:
        doc.close()

    if not text:
        raise HTTPException(
            status_code=400,
            detail="No text found in this PDF. Please upload a text-based PDF.",
        )

    return text, pages


@app.post("/extract")
async def extract_pdf(
    file: UploadFile = File(...),
    _token: str = Depends(verify_supabase_token),
):
    text, pages = await _extract_pdf_text(file)
    return {"text": text, "characters": len(text), "pages": pages}


class ChunkRequest(BaseModel):
    text: str
    chunk_size_words: int = Field(default=200, ge=50, le=1000)
    overlap_words: int = Field(default=40, ge=0)

    @model_validator(mode="after")
    def check_overlap(self):
        if self.overlap_words >= self.chunk_size_words:
            raise ValueError("overlap_words must be less than chunk_size_words.")
        return self


@app.post("/chunk")
def chunk_endpoint(
    body: ChunkRequest,
    _token: str = Depends(verify_supabase_token),
):
    chunks = chunk_text(
        body.text,
        chunk_size_words=body.chunk_size_words,
        overlap_words=body.overlap_words,
    )
    return {"chunks": chunks, "count": len(chunks)}

class EmbedRequest(BaseModel):
    texts: list[str] = Field(..., min_length=1,max_length=100)

    @model_validator(mode="after")
    def validate_texts(self):
        if any(not text.strip() for text in self.texts):
            raise ValueError("Texts cannot contain blank items.")
        return self


@app.post("/embed")
async def embed_endpoint(
    body: EmbedRequest,
    _token: str = Depends(verify_supabase_token),
):
    embeddings, dimensions = await embed_texts(body.texts)

    return {
        "embeddings": embeddings,
        "dimensions": dimensions,
    }


CHUNK_INSERT_BATCH_SIZE = 50


@app.post("/ingest")
async def ingest_pdf(
    file: UploadFile = File(...),
    token: str = Depends(verify_supabase_token),
):
    supabase_url = os.getenv("SUPABASE_URL")
    supabase_anon_key = os.getenv("SUPABASE_ANON_KEY")
    if not supabase_url or not supabase_anon_key:
        raise HTTPException(
            status_code=500, detail="Supabase environment variables are missing."
        )

    text, _pages = await _extract_pdf_text(file)
    chunks = chunk_text(text)

    rest_base = f"{supabase_url.rstrip('/')}/rest/v1"
    headers = {
        "apikey": supabase_anon_key,
        "Authorization": f"Bearer {token}",
        "Content-Type": "application/json",
    }

    async with httpx.AsyncClient() as client:
        # Insert document row; user_id is filled by auth.uid() column default
        doc_res = await client.post(
            f"{rest_base}/documents",
            headers={**headers, "Prefer": "return=representation"},
            json={"title": file.filename or "Untitled"},
            timeout=10.0,
        )
        if doc_res.status_code not in (200, 201) or not doc_res.json():
            raise HTTPException(
                status_code=500, detail="Failed to save document record."
            )

        document_id = doc_res.json()[0]["id"]

        try:
            embeddings, _dims = await embed_texts(chunks)
            chunk_rows = [
                {
                    "document_id": document_id,
                    "content": chunk,
                    "chunk_index": idx,
                    "embedding": embedding,
                }
                for idx, (chunk, embedding) in enumerate(zip(chunks, embeddings))
            ]

            for i in range(0, len(chunk_rows), CHUNK_INSERT_BATCH_SIZE):
                batch = chunk_rows[i : i + CHUNK_INSERT_BATCH_SIZE]
                chunk_res = await client.post(
                    f"{rest_base}/chunks",
                    headers=headers,
                    json=batch,
                    timeout=15.0,
                )
                if chunk_res.status_code not in (200, 201):
                    raise HTTPException(
                        status_code=500, detail="Failed to save document chunks."
                    )
        except HTTPException:
            # Clean up the document row; ON DELETE CASCADE removes any chunks
            await client.delete(
                f"{rest_base}/documents?id=eq.{document_id}",
                headers=headers,
                timeout=10.0,
            )
            raise
        except Exception:
            await client.delete(
                f"{rest_base}/documents?id=eq.{document_id}",
                headers=headers,
                timeout=10.0,
            )
            raise HTTPException(
                status_code=500, detail="Failed to process document chunks."
            )

    return {
        "document_id": document_id,
        "chunks_saved": len(chunks),
        "characters": len(text),
    }


class AskRequest(BaseModel):
    question: str = Field(..., min_length=1,max_length=1000)

    @field_validator("question")
    @classmethod
    def check_non_empty(cls, value: str) -> str:
        trimmed = value.strip()
        if not trimmed:
            raise ValueError("Question cannot be blank.")
        return trimmed


@app.post("/search")
async def search_endpoint(
    body: AskRequest,
    token: str = Depends(verify_supabase_token),
):
    embeddings, _dims = await embed_texts([body.question])
    chunks = await match_chunks(embeddings[0], token, match_count=4)
    return {"chunks": chunks}


@app.post("/ask")
async def ask_endpoint(
    body: AskRequest,
    token: str = Depends(verify_supabase_token),
):
    return await answer_question(body.question, token)

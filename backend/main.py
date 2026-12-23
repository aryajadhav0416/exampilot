import os
import fitz
import httpx
from dotenv import load_dotenv
from fastapi import Depends, FastAPI, File, Header, HTTPException, UploadFile

load_dotenv()

MAX_FILE_BYTES = 5 * 1024 * 1024  # 5 MB

app = FastAPI()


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


@app.post("/extract")
async def extract_pdf(
    file: UploadFile = File(...),
    _token: str = Depends(verify_supabase_token),
):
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

    return {"text": text, "characters": len(text), "pages": pages}


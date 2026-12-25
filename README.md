# ExamPilot

ExamPilot is a study assistant where you upload your own text-based PDF notes, ask questions, and get answers grounded only in what you uploaded—with the source chunks shown. If your notes do not cover a question, ExamPilot says `"Not found in your uploaded notes."` instead of guessing.

## Screenshot

![ExamPilot Screenshot](./screenshot.png)

## Architecture

```text
Browser (Next.js App Router)
   │  Supabase Auth (cookies / access token)
   ▼
Next.js API Routes (/api/upload, /api/ask, /api/documents)
   │  Forwards user access token
   ▼
FastAPI Backend (exampilot/backend)
   ├── POST /ingest  ──► PyMuPDF extract ─► word chunker ─► Gemini embed ─► Supabase PostgREST
   └── POST /ask     ──► Gemini embed ─► Supabase match_chunks ─► threshold check (0.68) ─► Gemini LLM
```

## Tech Stack

- **Frontend:** Next.js (App Router), TypeScript, Tailwind CSS, `@supabase/ssr`, `zod`, `vitest`
- **Backend:** Python, FastAPI, Uvicorn, PyMuPDF, `httpx`, `pydantic`, `pytest`
- **Database & Auth:** Supabase (Postgres, `pgvector`, Row Level Security, Auth)
- **AI:** Google Gemini API (`gemini-embedding-001` at 768 dimensions, `gemini-3.5-flash-lite`)

## Setup Instructions

### 1. Supabase
1. Create a Supabase project and run the SQL migrations in `exampilot/supabase/migrations/` in order in the SQL Editor.
2. Enable Email/Password auth and configure your Site URL and Redirect URLs.

### 2. Backend (`exampilot/backend/`)
```bash
cd exampilot/backend
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements-dev.txt   # development & tests
# For production: pip install -r requirements.txt
cp .env.example .env
# Fill SUPABASE_URL, SUPABASE_ANON_KEY, GEMINI_API_KEY in .env
uvicorn main:app --reload --port 8000
```

### 3. Frontend (`exampilot/`)
```bash
cd exampilot
npm install
# Create .env.local with NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_ANON_KEY, BACKEND_URL=http://localhost:8000
npm run dev
```

## Evaluation

Retrieval is evaluated against `eval/questions.json` using `exampilot/backend/scripts/eval.py` with baseline targets in `eval/baseline.json` (`top1: 0.85`, `top3: 0.90`).

```bash
cd exampilot/backend
.venv/bin/python scripts/eval.py
```

## Known Limitations

- **Short notes give short answers:** Answers only use the uploaded text, so sparse notes produce brief answers.
- **Text PDFs only:** Scanned or image-only PDFs are not supported (no OCR).
- **Similarity threshold can be wrong:** The `0.68` cosine similarity threshold may occasionally reject a relevant question or pass an unrelated one.

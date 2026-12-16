# ExamPilot

ExamPilot is a study assistant where you upload your own text-based PDF notes, ask questions, and get answers grounded only in what you uploaded—with the source chunks shown. If your notes do not cover a question, ExamPilot says `"Not found in your uploaded notes."` instead of guessing.

## Screenshot

![ExamPilot Screenshot](./screenshot.png)

## Architecture

1. **Auth:** Email and password sign-up/login via Supabase Auth (`@supabase/ssr`), with user sessions stored in cookies.
2. **Upload & Indexing:** Uploaded text-based PDFs (max 5 MB) are parsed with `unpdf`, split into overlapping word chunks (`lib/chunk.ts`), embedded with Gemini `gemini-embedding-001` (`768` dimensions), and stored in Supabase (`documents` and `chunks` tables with `pgvector`).
3. **Retrieval:** Incoming questions are embedded and matched against your chunks using `match_chunks` (cosine distance `<=>`). If the top similarity score is below `0.68`, ExamPilot returns `{ covered: false }` without calling the LLM.
4. **Grounded Answer:** Otherwise, the top chunks are sent to Gemini (`gemini-3.5-flash-lite`) with strict JSON output validated by `zod`, returning the answer and the source chunk texts.

## Setup Instructions

1. **Install dependencies:**
   ```bash
   npm install
   ```
2. **Configure environment variables:**
   Create `.env.local` in `exampilot/`:
   ```env
   NEXT_PUBLIC_SUPABASE_URL=your_supabase_project_url
   NEXT_PUBLIC_SUPABASE_ANON_KEY=your_supabase_anon_key
   GEMINI_API_KEY=your_gemini_api_key
   ```
3. **Run Supabase migrations:**
   Execute the SQL files in `supabase/migrations/` in order in the Supabase SQL Editor.
4. **Run locally:**
   ```bash
   npm run dev
   ```
5. **Run tests:**
   ```bash
   npx vitest run
   ```

## Known Limitations

- **Short notes give short answers:** Answers only use the uploaded text, so sparse notes produce brief answers.
- **Text PDFs only:** Scanned or image-only PDFs are not supported (no OCR).
- **Similarity threshold can be wrong:** The `0.68` cosine similarity threshold may occasionally reject a relevant question or pass an unrelated one.

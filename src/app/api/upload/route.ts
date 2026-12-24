import { NextResponse } from "next/server";
import { createClient } from "../../../../lib/supabase/server";
import { chunkText } from "../../../../lib/chunk";
import { embedText } from "../../../../lib/embed";

// Polyfill global Iterator for Node < 22 before unpdf loads pdfjs
if (typeof (globalThis as Record<string, unknown>).Iterator === "undefined") {
  (globalThis as Record<string, unknown>).Iterator = class {};
}

const MAX_FILE_BYTES = 5 * 1024 * 1024; // 5 MB
const EMBED_BATCH_SIZE = 5;

export async function POST(request: Request) {
  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const formData = await request.formData();
    const file = formData.get("file");

    if (!(file instanceof File)) {
      return NextResponse.json(
        { error: "Please upload a PDF file." },
        { status: 400 }
      );
    }

    // Check MIME type and extension because some browsers omit MIME type
    const isPdf =
      file.type === "application/pdf" ||
      file.name.toLowerCase().endsWith(".pdf");

    if (!isPdf) {
      return NextResponse.json(
        { error: "Wrong file type. Only PDF files are allowed." },
        { status: 400 }
      );
    }

    if (file.size > MAX_FILE_BYTES) {
      return NextResponse.json(
        { error: "File is too large. Maximum size is 5 MB." },
        { status: 400 }
      );
    }

    if (process.env.USE_FASTAPI_INGEST === "true") {
      const {
        data: { session },
      } = await supabase.auth.getSession();

      if (!session?.access_token) {
        return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
      }

      const backendUrl = (
        process.env.BACKEND_URL || "http://localhost:8000"
      ).replace(/\/$/, "");
      const ingestForm = new FormData();
      ingestForm.append("file", file);

      const ingestRes = await fetch(`${backendUrl}/ingest`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${session.access_token}`,
        },
        body: ingestForm,
      });

      const ingestData = await ingestRes.json();
      if (!ingestRes.ok) {
        return NextResponse.json(
          { error: ingestData.detail ?? "Failed to ingest PDF." },
          { status: ingestRes.status }
        );
      }

      return NextResponse.json({
        documentId: ingestData.document_id,
        chunksSaved: ingestData.chunks_saved,
        characterCount: ingestData.characters,
      });
    }

    let cleaned = "";
    if (process.env.USE_FASTAPI_EXTRACT === "true") {
      const {
        data: { session },
      } = await supabase.auth.getSession();

      if (!session?.access_token) {
        return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
      }

      const backendUrl = (
        process.env.BACKEND_URL || "http://localhost:8000"
      ).replace(/\/$/, "");
      const extractForm = new FormData();
      extractForm.append("file", file);

      const extractRes = await fetch(`${backendUrl}/extract`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${session.access_token}`,
        },
        body: extractForm,
      });

      const extractData = await extractRes.json();
      if (!extractRes.ok) {
        return NextResponse.json(
          { error: extractData.detail ?? "Failed to extract PDF text." },
          { status: extractRes.status }
        );
      }
      cleaned = String(extractData.text ?? "").trim();
    } else {
      const bytes = new Uint8Array(await file.arrayBuffer());
      const { extractText } = await import("unpdf");
      // mergePages: true returns a single combined string instead of string[]
      const { text } = await extractText(bytes, { mergePages: true });
      cleaned = text.trim();
    }

    if (!cleaned) {
      return NextResponse.json(
        { error: "No text found in this PDF. Please upload a text-based PDF." },
        { status: 400 }
      );
    }

    const { data: doc, error: docError } = await supabase
      .from("documents")
      .insert({ title: file.name })
      .select("id")
      .single();

    if (docError || !doc) {
      console.error("Document insert error:", docError);
      return NextResponse.json(
        { error: "Failed to save document record." },
        { status: 500 }
      );
    }

    let chunks: string[] = [];
    if (process.env.USE_FASTAPI_CHUNK === "true") {
      const {
        data: { session },
      } = await supabase.auth.getSession();

      if (!session?.access_token) {
        return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
      }

      const backendUrl = (
        process.env.BACKEND_URL || "http://localhost:8000"
      ).replace(/\/$/, "");

      const chunkRes = await fetch(`${backendUrl}/chunk`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${session.access_token}`,
        },
        body: JSON.stringify({ text: cleaned }),
      });

      const chunkData = await chunkRes.json();
      if (!chunkRes.ok) {
        return NextResponse.json(
          { error: chunkData.detail ?? "Failed to chunk text." },
          { status: chunkRes.status }
        );
      }
      chunks = chunkData.chunks ?? [];
    } else {
      chunks = chunkText(cleaned);
    }
    const chunkRows: {
      document_id: string;
      content: string;
      chunk_index: number;
      embedding: number[];
    }[] = [];

    // Embed in small batches to respect Gemini API rate limits
    if (process.env.USE_FASTAPI_EMBED === "true") {
      const {
        data: { session },
      } = await supabase.auth.getSession();

      if (!session?.access_token) {
        return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
      }

      const backendUrl = (
        process.env.BACKEND_URL || "http://localhost:8000"
      ).replace(/\/$/, "");

      const embedRes = await fetch(`${backendUrl}/embed`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${session.access_token}`,
        },
        body: JSON.stringify({ texts: chunks }),
      });

      const embedData = await embedRes.json();
      if (!embedRes.ok) {
        return NextResponse.json(
          { error: embedData.detail ?? "Failed to embed chunks." },
          { status: embedRes.status }
        );
      }

      const embeddings: number[][] = embedData.embeddings ?? [];
      for (let j = 0; j < chunks.length; j++) {
        chunkRows.push({
          document_id: doc.id,
          content: chunks[j],
          chunk_index: j,
          embedding: embeddings[j],
        });
      }
    } else {
      for (let i = 0; i < chunks.length; i += EMBED_BATCH_SIZE) {
        const batch = chunks.slice(i, i + EMBED_BATCH_SIZE);
        const embeddings = await Promise.all(
          batch.map((content) => embedText(content))
        );

        for (let j = 0; j < batch.length; j++) {
          chunkRows.push({
            document_id: doc.id,
            content: batch[j],
            chunk_index: i + j,
            embedding: embeddings[j],
          });
        }
      }
    }

    const { error: chunksError } = await supabase
      .from("chunks")
      .insert(chunkRows);

    if (chunksError) {
      console.error("Chunks insert error:", chunksError);
      return NextResponse.json(
        { error: "Failed to save document chunks." },
        { status: 500 }
      );
    }

    return NextResponse.json({
      text: cleaned,
      characterCount: cleaned.length,
      chunksSaved: chunkRows.length,
    });
  } catch (err) {
    console.error("Upload processing error:", err);
    return NextResponse.json(
      { error: "Failed to process the PDF file." },
      { status: 500 }
    );
  }
}

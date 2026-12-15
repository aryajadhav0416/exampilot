import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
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
    const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const supabaseKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
    if (!supabaseUrl || !supabaseKey) {
      return NextResponse.json(
        { error: "Supabase environment variables are missing." },
        { status: 500 }
      );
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

    const bytes = new Uint8Array(await file.arrayBuffer());
    const { extractText } = await import("unpdf");
    // mergePages: true returns a single combined string instead of string[]
    const { text } = await extractText(bytes, { mergePages: true });
    const cleaned = text.trim();

    if (!cleaned) {
      return NextResponse.json(
        { error: "No text found in this PDF. Please upload a text-based PDF." },
        { status: 400 }
      );
    }

    const supabase = createClient(supabaseUrl, supabaseKey);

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

    const chunks = chunkText(cleaned);
    const chunkRows: {
      document_id: string;
      content: string;
      chunk_index: number;
      embedding: number[];
    }[] = [];

    // Embed in small batches to respect Gemini API rate limits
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

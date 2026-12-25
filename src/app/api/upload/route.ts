import { NextResponse } from "next/server";
import { createClient } from "../../../../lib/supabase/server";

const MAX_FILE_BYTES = 5 * 1024 * 1024; // 5 MB

export async function POST(request: Request) {
  try {
    const supabase = await createClient();
    const {
      data: { session },
    } = await supabase.auth.getSession();

    if (!session?.access_token) {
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

    if (file.size > MAX_FILE_BYTES) {
      return NextResponse.json(
        { error: "File is too large. Maximum size is 5 MB." },
        { status: 400 }
      );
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
  } catch (err) {
    console.error("Upload forwarding error:", err);
    return NextResponse.json(
      { error: "Failed to process the PDF file." },
      { status: 500 }
    );
  }
}

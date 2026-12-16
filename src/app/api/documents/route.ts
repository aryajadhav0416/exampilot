import { NextResponse } from "next/server";
import { createClient } from "../../../../lib/supabase/server";

export async function GET() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  // Rely on RLS to return only the logged-in user's documents
  const { data, error } = await supabase
    .from("documents")
    .select("id, title, created_at, chunks(count)")
    .order("created_at", { ascending: false });

  if (error) {
    console.error("Fetch documents error:", error);
    return NextResponse.json(
      { error: "Failed to load documents." },
      { status: 500 }
    );
  }

  const documents = (data ?? []).map((doc) => ({
    id: doc.id,
    title: doc.title,
    created_at: doc.created_at,
    chunkCount: doc.chunks?.[0]?.count ?? 0,
  }));

  return NextResponse.json({ documents });
}


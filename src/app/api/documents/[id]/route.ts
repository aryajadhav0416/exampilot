import { NextResponse } from "next/server";
import { createClient } from "../../../../../lib/supabase/server";

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { id } = await context.params;
  // Chunks are removed automatically by ON DELETE CASCADE; RLS enforces ownership
  const { error } = await supabase.from("documents").delete().eq("id", id);

  if (error) {
    console.error("Delete document error:", error);
    return NextResponse.json(
      { error: "Failed to delete document." },
      { status: 500 }
    );
  }

  return NextResponse.json({ deleted: true });
}


import { NextResponse } from "next/server";
import { z } from "zod";
import { createClient } from "../../../../lib/supabase/server";

const RequestSchema = z.object({
  question: z.string().trim().min(1, "Question is required."),
});

export async function POST(request: Request) {
  try {
    const supabase = await createClient();
    const {
      data: { session },
    } = await supabase.auth.getSession();

    if (!session?.access_token) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const body = await request.json();
    const parsedReq = RequestSchema.safeParse(body);
    if (!parsedReq.success) {
      return NextResponse.json(
        { error: "Please enter a valid question." },
        { status: 400 }
      );
    }

    const backendUrl = (
      process.env.BACKEND_URL || "http://localhost:8000"
    ).replace(/\/$/, "");

    const askRes = await fetch(`${backendUrl}/ask`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${session.access_token}`,
      },
      body: JSON.stringify({ question: parsedReq.data.question }),
    });

    const askData = await askRes.json();
    if (!askRes.ok) {
      return NextResponse.json(
        { error: askData.detail ?? "Failed to answer the question." },
        { status: askRes.status }
      );
    }

    return NextResponse.json(askData);
  } catch (err) {
    console.error("Ask forwarding error:", err);
    return NextResponse.json(
      { error: "Failed to answer the question." },
      { status: 500 }
    );
  }
}

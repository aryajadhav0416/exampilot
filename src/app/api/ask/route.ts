import { NextResponse } from "next/server";
import { z } from "zod";
import { createClient } from "../../../../lib/supabase/server";
import { embedText } from "../../../../lib/embed";

const SIMILARITY_THRESHOLD = 0.68; // Chosen from my test scores
const GEMINI_MODEL = "gemini-3.5-flash-lite";

const RequestSchema = z.object({
  question: z.string().trim().min(1, "Question is required."),
});

const LlmResponseSchema = z.object({
  covered: z.boolean(),
  answer: z.string(),
  sourceChunkIds: z.array(z.number()),
});

type ChunkRow = {
  id: number;
  content: string;
  similarity: number;
};

async function callGemini(prompt: string, apiKey: string): Promise<string> {
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}:generateContent?key=${apiKey}`;

  const response = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      contents: [{ parts: [{ text: prompt }] }],
      generationConfig: {
        responseMimeType: "application/json",
      },
    }),
  });

  if (!response.ok) {
    const errorText = await response.text();
    throw new Error(`Gemini error (${response.status}): ${errorText}`);
  }

  const data = await response.json();
  const text = data?.candidates?.[0]?.content?.parts?.[0]?.text;
  if (typeof text !== "string") {
    throw new Error("Gemini returned an empty response.");
  }
  return text;
}

export async function POST(request: Request) {
  try {
    const geminiKey = process.env.GEMINI_API_KEY;
    if (!geminiKey) {
      return NextResponse.json(
        { error: "Missing required environment variables." },
        { status: 500 }
      );
    }

    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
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

    const { question } = parsedReq.data;

    if (process.env.USE_FASTAPI_ASK === "true") {
      const {
        data: { session },
      } = await supabase.auth.getSession();

      if (!session?.access_token) {
        return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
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
        body: JSON.stringify({ question }),
      });

      const askData = await askRes.json();
      if (!askRes.ok) {
        return NextResponse.json(
          { error: askData.detail ?? "Failed to answer the question." },
          { status: askRes.status }
        );
      }

      return NextResponse.json(askData);
    }

    let queryEmbedding: number[];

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
        body: JSON.stringify({ texts: [question] }),
      });

      const embedData = await embedRes.json();
      if (!embedRes.ok) {
        return NextResponse.json(
          { error: embedData.detail ?? "Failed to embed question." },
          { status: embedRes.status }
        );
      }
      queryEmbedding = embedData.embeddings?.[0] ?? [];
    } else {
      queryEmbedding = await embedText(question);
    }

    const { data, error: rpcError } = await supabase.rpc("match_chunks", {
      query_embedding: queryEmbedding,
      match_count: 4,
    });

    if (rpcError) {
      console.error("match_chunks error:", rpcError);
      return NextResponse.json(
        { error: "Failed to search notes." },
        { status: 500 }
      );
    }

    const chunks = (data ?? []) as ChunkRow[];
    const bestSimilarity = chunks.length > 0 ? chunks[0].similarity : 0;
    console.log("Best similarity score:", bestSimilarity);

    if (chunks.length === 0 || bestSimilarity < SIMILARITY_THRESHOLD) {
      return NextResponse.json({ covered: false });
    }

    const context = chunks
      .map((c) => `[Chunk ${c.id}]: ${c.content}`)
      .join("\n\n");

    const basePrompt = `You are a study assistant. Answer the question ONLY using the provided chunks below.
If the chunks do not contain enough information to answer the question, set "covered" to false and explain that the notes do not cover it.
Reply ONLY with valid JSON matching this exact shape:
{ "covered": boolean, "answer": string, "sourceChunkIds": number[] }

Chunks:
${context}

Question: ${question}`;

    let rawReply = await callGemini(basePrompt, geminiKey);
    let parsedLlm = LlmResponseSchema.safeParse(JSON.parse(rawReply));

    // Retry once with the validation error if the first JSON output is invalid
    if (!parsedLlm.success) {
      const retryPrompt = `${basePrompt}

Your previous response was invalid: ${parsedLlm.error.message}
Return valid JSON matching { "covered": boolean, "answer": string, "sourceChunkIds": number[] }.`;
      rawReply = await callGemini(retryPrompt, geminiKey);
      parsedLlm = LlmResponseSchema.safeParse(JSON.parse(rawReply));
      if (!parsedLlm.success) {
        throw parsedLlm.error;
      }
    }

    const result = parsedLlm.data;
    if (!result.covered) {
      return NextResponse.json({ covered: false });
    }

    const sourceIdSet = new Set(result.sourceChunkIds);
    const sources = chunks
      .filter((c) => sourceIdSet.has(c.id))
      .map((c) => c.content);

    return NextResponse.json({
      covered: true,
      answer: result.answer,
      sources,
    });
  } catch (err) {
    console.error("Ask route error:", err);
    return NextResponse.json(
      { error: "Failed to answer the question." },
      { status: 500 }
    );
  }
}

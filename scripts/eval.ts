import { readFileSync } from "fs";
import { resolve } from "path";
import { createClient } from "@supabase/supabase-js";
import { embedText } from "../lib/embed";

type EvalQuestion = {
  question: string;
  expectedSnippet: string;
};

// Load .env.local into process.env when running outside Next.js
function loadEnvLocal() {
  const envPath = resolve(process.cwd(), ".env.local");
  const lines = readFileSync(envPath, "utf8").split("\n");
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const eqIndex = trimmed.indexOf("=");
    if (eqIndex === -1) continue;
    const key = trimmed.slice(0, eqIndex).trim();
    const value = trimmed.slice(eqIndex + 1).trim();
    if (!process.env[key]) {
      process.env[key] = value;
    }
  }
}

async function main() {
  loadEnvLocal();

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const supabaseKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!supabaseUrl || !supabaseKey) {
    throw new Error("Missing Supabase environment variables in .env.local");
  }

  // Polyfill WebSocket for Node 20 so supabase-js RealtimeClient initializes
  if (typeof globalThis.WebSocket === "undefined") {
    (globalThis as Record<string, unknown>).WebSocket = class {};
  }

  const supabase = createClient(supabaseUrl, supabaseKey);

  const questionsPath = resolve(process.cwd(), "eval/questions.json");
  const questions = JSON.parse(
    readFileSync(questionsPath, "utf8")
  ) as EvalQuestion[];

  let top1Hits = 0;
  let top3Hits = 0;

  for (const item of questions) {
    const embedding = await embedText(item.question);
    const { data, error } = await supabase.rpc("match_chunks", {
      query_embedding: embedding,
      match_count: 3,
    });

    if (error) {
      console.error(`Error for "${item.question}":`, error.message);
      continue;
    }

    const chunks = (data ?? []) as { content: string }[];
    const needle = item.expectedSnippet.toLowerCase();

    const hitTop1 =
      chunks.length > 0 && chunks[0].content.toLowerCase().includes(needle);
    const hitTop3 = chunks
      .slice(0, 3)
      .some((c) => c.content.toLowerCase().includes(needle));

    if (hitTop1) top1Hits++;
    if (hitTop3) top3Hits++;

    console.log(
      `[top1: ${hitTop1 ? "YES" : "NO "}, top3: ${hitTop3 ? "YES" : "NO "}] ${item.question}`
    );
  }

  const total = questions.length;
  const top1Rate = total > 0 ? ((top1Hits / total) * 100).toFixed(1) : "0.0";
  const top3Rate = total > 0 ? ((top3Hits / total) * 100).toFixed(1) : "0.0";

  console.log(`\nTop-1 Hit Rate: ${top1Hits}/${total} (${top1Rate}%)`);
  console.log(`Top-3 Hit Rate: ${top3Hits}/${total} (${top3Rate}%)`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});


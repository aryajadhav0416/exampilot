import { readFileSync } from "fs";
import { resolve } from "path";
import { createClient } from "@supabase/supabase-js";
import { embedText } from "../lib/embed";

const TEST_QUESTIONS = [
  "Explain Unsupervised Learning, its Importance with real time applications.",
  "Explain Important Clustering Methods with proper Examples.",
  "Describe anomaly Detection and its types.",
  "Discuss Popular Anomaly Detection Techniques with their use cases. 5. Discuss Advantages and Disadvantages of Un-Supervised Learning in Depth.",
  "What is reinforcement learning?", 
  "Explain the Transformer architecture",
  "How do I cook rice?"
];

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

  for (const question of TEST_QUESTIONS) {
    console.log(`\n=== Question: ${question} ===`);
    const embedding = await embedText(question);

    const { data, error } = await supabase.rpc("match_chunks", {
      query_embedding: embedding,
      match_count: 3,
    });

    if (error) {
      console.error("Search error:", error.message);
      continue;
    }

    for (const row of data ?? []) {
      const preview = String(row.content).slice(0, 150).replace(/\s+/g, " ");
      console.log(
        `[similarity: ${Number(row.similarity).toFixed(4)}] ${preview}...`
      );
    }
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});

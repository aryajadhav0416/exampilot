import { z } from "zod";

const GEMINI_EMBEDDING_MODEL = "gemini-embedding-001";
const EMBEDDING_DIMENSIONS = 768;

const EmbedResponseSchema = z.object({
  embedding: z.object({
    values: z.array(z.number()).length(EMBEDDING_DIMENSIONS),
  }),
});

/**
 * Generates a 768-dimensional embedding for the given text using Gemini.
 */
export async function embedText(text: string): Promise<number[]> {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error("GEMINI_API_KEY is not set.");
  }

  const url = `https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_EMBEDDING_MODEL}:embedContent?key=${apiKey}`;

  const response = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      model: `models/${GEMINI_EMBEDDING_MODEL}`,
      content: { parts: [{ text }] },
      // Match the vector(768) column in Supabase
      outputDimensionality: EMBEDDING_DIMENSIONS,
    }),
  });

  if (!response.ok) {
    const errorText = await response.text();
    throw new Error(`Gemini embedding failed (${response.status}): ${errorText}`);
  }

  const data = await response.json();
  const parsed = EmbedResponseSchema.parse(data);
  return parsed.embedding.values;
}


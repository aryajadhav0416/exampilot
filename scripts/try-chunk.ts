import { readFileSync } from "node:fs";
import { chunkText } from "../lib/chunk";

const text = readFileSync("sample/notes.txt", "utf-8");
const chunks = chunkText(text, 200, 40);

console.log(`Total chunks: ${chunks.length}`);
chunks.forEach((c, i) => {
    console.log(`\n--- Chunk ${i + 1} (${c.split(/\s+/).length} words) ---\n${c}`);
});
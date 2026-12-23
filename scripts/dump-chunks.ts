import { readFileSync } from "node:fs";
import { chunkText } from "../lib/chunk";
const text = readFileSync(process.argv[2], "utf-8");
console.log(JSON.stringify(chunkText(text, Number(process.argv[3] ?? 200), Number(process.argv[4] ?? 40))));

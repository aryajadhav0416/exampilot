/**
 * Splits text into overlapping word-based chunks.
 */
export function chunkText(
  text: string,
  chunkSizeWords = 200,
  overlapWords = 40
): string[] {
  const trimmed = text.trim();
  if (!trimmed) {
    return [];
  }

  const words = trimmed.split(/\s+/);
  if (words.length <= chunkSizeWords) {
    return [words.join(" ")];
  }

  // Ensure we always advance by at least 1 word to avoid an infinite loop
  const step = Math.max(1, chunkSizeWords - overlapWords);
  const chunks: string[] = [];

  for (let i = 0; i < words.length; i += step) {
    chunks.push(words.slice(i, i + chunkSizeWords).join(" "));
    // Stop once this chunk reaches the end of the text
    if (i + chunkSizeWords >= words.length) {
      break;
    }
  }

  return chunks;
}


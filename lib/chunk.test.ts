import { describe, it, expect } from "vitest";
import { chunkText } from "./chunk";

describe("chunkText", () => {
  it("returns an empty array for empty or whitespace-only text", () => {
    expect(chunkText("")).toEqual([]);
    expect(chunkText("   \n\t  ")).toEqual([]);
  });

  it("returns a single chunk when text is shorter than chunkSizeWords", () => {
    const text = "one two three four five";
    expect(chunkText(text, 10, 2)).toEqual(["one two three four five"]);
  });

  it("creates overlapping consecutive chunks", () => {
    const text = "w1 w2 w3 w4 w5 w6 w7 w8";
    // chunkSizeWords = 5, overlapWords = 2 -> step = 3
    expect(chunkText(text, 5, 2)).toEqual([
      "w1 w2 w3 w4 w5",
      "w4 w5 w6 w7 w8",
    ]);
  });
});

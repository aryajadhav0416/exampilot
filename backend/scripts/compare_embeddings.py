import asyncio
import math
import os
import sys
from dotenv import load_dotenv

sys.path.insert(0, os.path.dirname(os.path.dirname(__file__)))
from app.embed import embed_texts

SAMPLE_SENTENCES = [
    "Unsupervised learning finds hidden patterns without labeled outputs.",
    "K-Means partitions data into K spherical clusters using centroids.",
    "PCA reduces dimensionality by projecting onto principal components.",
]

# Paste the 3 vectors from the TypeScript embedText() output here to compare:
TS_VECTORS: list[list[float]] = []


def cosine_similarity(a: list[float], b: list[float]) -> float:
    dot = sum(x * y for x, y in zip(a, b))
    norm_a = math.sqrt(sum(x * x for x in a))
    norm_b = math.sqrt(sum(y * y for y in b))
    if norm_a == 0 or norm_b == 0:
        return 0.0
    return dot / (norm_a * norm_b)


async def main():
    load_dotenv()
    py_vectors, dims = await embed_texts(SAMPLE_SENTENCES)
    print(f"Generated {len(py_vectors)} Python embeddings ({dims} dimensions).\n")

    for idx, (sentence, py_vec) in enumerate(zip(SAMPLE_SENTENCES, py_vectors)):
        print(f"Sentence {idx + 1}: {sentence}")
        print(f"Python first 5 values: {py_vec[:5]}")
        if idx < len(TS_VECTORS) and len(TS_VECTORS[idx]) == len(py_vec):
            sim = cosine_similarity(py_vec, TS_VECTORS[idx])
            print(f"TypeScript first 5 values: {TS_VECTORS[idx][:5]}")
            print(f"Cosine similarity: {sim:.6f}")
        else:
            print("TypeScript vector not pasted yet.")
        print()


if __name__ == "__main__":
    asyncio.run(main())


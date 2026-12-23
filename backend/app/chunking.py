def chunk_text(
    text: str,
    chunk_size_words: int = 200,
    overlap_words: int = 40,
) -> list[str]:
    """Split text into overlapping word-based chunks."""
    if chunk_size_words <= 0:
        raise ValueError("chunk_size_words must be greater than 0.")
    if overlap_words < 0 or overlap_words >= chunk_size_words:
        raise ValueError(
            "overlap_words must be >= 0 and less than chunk_size_words."
        )

    trimmed = text.strip()
    if not trimmed:
        return []

    words = trimmed.split()
    if len(words) <= chunk_size_words:
        return [" ".join(words)]

    step = chunk_size_words - overlap_words
    chunks: list[str] = []

    for i in range(0, len(words), step):
        chunks.append(" ".join(words[i : i + chunk_size_words]))
        # Stop once this chunk reaches the end of the text
        if i + chunk_size_words >= len(words):
            break

    return chunks


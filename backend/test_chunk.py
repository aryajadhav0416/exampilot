import pytest
from fastapi.testclient import TestClient

from app.chunking import chunk_text
from main import app, verify_supabase_token

client = TestClient(app)


def test_empty_text():
    assert chunk_text("") == []
    assert chunk_text("   \n\t  ") == []


def test_text_shorter_than_one_chunk():
    text = "one two three four five"
    assert chunk_text(text, chunk_size_words=10, overlap_words=2) == [
        "one two three four five"
    ]


def test_overlap_between_consecutive_chunks():
    text = "w1 w2 w3 w4 w5 w6 w7 w8"
    # chunk_size_words = 5, overlap_words = 2 -> step = 3
    assert chunk_text(text, chunk_size_words=5, overlap_words=2) == [
        "w1 w2 w3 w4 w5",
        "w4 w5 w6 w7 w8",
    ]


def test_invalid_sizes_raise():
    with pytest.raises(ValueError):
        chunk_text("hello", chunk_size_words=0, overlap_words=0)
    with pytest.raises(ValueError):
        chunk_text("hello", chunk_size_words=10, overlap_words=10)


def test_500_words_matches_typescript_count():
    text = " ".join(f"w{i}" for i in range(500))
    chunks = chunk_text(text, chunk_size_words=200, overlap_words=40)
    # TypeScript chunkText(500 words, 200, 40) returns 3 chunks
    assert len(chunks) == 3


def test_chunk_endpoint_requires_auth():
    response = client.post("/chunk", json={"text": "hello world"})
    assert response.status_code == 401


def test_chunk_endpoint_returns_chunks():
    app.dependency_overrides[verify_supabase_token] = lambda: "test-token"
    try:
        text = " ".join(f"w{i}" for i in range(500))
        response = client.post(
            "/chunk",
            json={"text": text, "chunk_size_words": 200, "overlap_words": 40},
        )
        assert response.status_code == 200
        data = response.json()
        assert data["count"] == 3
        assert len(data["chunks"]) == 3
    finally:
        app.dependency_overrides.clear()


import httpx
from fastapi.testclient import TestClient
import app.embed as embed_module
from main import app, verify_supabase_token
from app.embed import embed_texts
client = TestClient(app)


class FakeResponse:
    def __init__(self, status_code: int, body: dict):
        self.status_code = status_code
        self._body = body

    def json(self):
        return self._body


def test_embed_rejects_empty_input():
    app.dependency_overrides[verify_supabase_token] = lambda: "test-token"
    try:
        res_empty_list = client.post("/embed", json={"texts": []})
        assert res_empty_list.status_code == 422

        res_blank_item = client.post("/embed", json={"texts": ["   "]})
        assert res_blank_item.status_code == 422
    finally:
        app.dependency_overrides.clear()


def test_embed_batching_works(monkeypatch):
    monkeypatch.setenv("GEMINI_API_KEY", "fake-key")
    monkeypatch.setenv("EMBEDDING_DIMENSIONS", "768")

    calls = 0

    async def fake_post(self, url, json=None, timeout=None):
        nonlocal calls
        calls += 1
        return FakeResponse(200, {"embedding": {"values": [0.1] * 768}})

    monkeypatch.setattr(httpx.AsyncClient, "post", fake_post)
    app.dependency_overrides[verify_supabase_token] = lambda: "test-token"
    try:
        texts = [f"sentence {i}" for i in range(7)]  # 2 batches (5 + 2)
        res = client.post("/embed", json={"texts": texts})
        assert res.status_code == 200
        data = res.json()
        assert len(data["embeddings"]) == 7
        assert data["dimensions"] == 768
        assert calls == 7
    finally:
        app.dependency_overrides.clear()


def test_embed_retries_on_503(monkeypatch):
    monkeypatch.setenv("GEMINI_API_KEY", "fake-key")
    monkeypatch.setenv("EMBEDDING_DIMENSIONS", "768")

    async def fake_sleep(_seconds):
        return None

    monkeypatch.setattr(embed_module.asyncio, "sleep", fake_sleep)

    attempts = 0

    async def fake_post(self, url, json=None, timeout=None):
        nonlocal attempts
        attempts += 1
        if attempts == 1:
            return FakeResponse(503, {"error": "unavailable"})
        return FakeResponse(200, {"embedding": {"values": [0.2] * 768}})

    monkeypatch.setattr(httpx.AsyncClient, "post", fake_post)
    app.dependency_overrides[verify_supabase_token] = lambda: "test-token"
    try:
        res = client.post("/embed", json={"texts": ["hello"]})
        assert res.status_code == 200
        assert attempts == 2
    finally:
        app.dependency_overrides.clear()


def test_embed_fails_fast_on_400(monkeypatch):
    monkeypatch.setenv("GEMINI_API_KEY", "fake-key")
    monkeypatch.setenv("EMBEDDING_DIMENSIONS", "768")

    attempts = 0

    async def fake_post(self, url, json=None, timeout=None):
        nonlocal attempts
        attempts += 1
        return FakeResponse(400, {"error": "bad request"})

    monkeypatch.setattr(httpx.AsyncClient, "post", fake_post)
    app.dependency_overrides[verify_supabase_token] = lambda: "test-token"
    try:
        res = client.post("/embed", json={"texts": ["hello"]})
        assert res.status_code == 400
        assert attempts == 1
    finally:
        app.dependency_overrides.clear()


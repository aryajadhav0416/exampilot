import json
import httpx
from fastapi.testclient import TestClient

import app.ask as ask_module
from main import app, verify_supabase_token

client = TestClient(app)


class FakeResponse:
    def __init__(self, status_code: int, body: dict, text: str = ""):
        self.status_code = status_code
        self._body = body
        self.text = text

    def json(self):
        return self._body


def test_ask_below_threshold_skips_llm(monkeypatch):
    monkeypatch.setenv("SIMILARITY_THRESHOLD", "0.68")

    async def fake_embed_texts(_texts):
        return [[0.1] * 768], 768

    async def fake_match_chunks(_emb, _token, match_count=4):
        return [{"id": 1, "content": "unrelated", "similarity": 0.42}]

    llm_called = False

    async def fake_call_llm(_prompt):
        nonlocal llm_called
        llm_called = True
        return "{}"

    monkeypatch.setattr(ask_module, "embed_texts", fake_embed_texts)
    monkeypatch.setattr(ask_module, "match_chunks", fake_match_chunks)
    monkeypatch.setattr(ask_module, "call_llm", fake_call_llm)
    app.dependency_overrides[verify_supabase_token] = lambda: "user-token"
    try:
        res = client.post("/ask", json={"question": "What is PCA?"})
        assert res.status_code == 200
        assert res.json() == {"covered": False, "answer": None, "sources": []}
        assert llm_called is False
    finally:
        app.dependency_overrides.clear()


def test_ask_invalid_json_then_valid_retries_once(monkeypatch):
    monkeypatch.setenv("SIMILARITY_THRESHOLD", "0.68")

    async def fake_embed_texts(_texts):
        return [[0.1] * 768], 768

    async def fake_match_chunks(_emb, _token, match_count=4):
        return [{"id": 10, "content": "PCA reduces dimensions.", "similarity": 0.85}]

    calls = 0

    async def fake_call_llm(_prompt):
        nonlocal calls
        calls += 1
        if calls == 1:
            return "not valid json"
        return json.dumps(
            {
                "covered": True,
                "answer": "PCA reduces dimensions.",
                "source_chunk_ids": [10],
            }
        )

    monkeypatch.setattr(ask_module, "embed_texts", fake_embed_texts)
    monkeypatch.setattr(ask_module, "match_chunks", fake_match_chunks)
    monkeypatch.setattr(ask_module, "call_llm", fake_call_llm)
    app.dependency_overrides[verify_supabase_token] = lambda: "user-token"
    try:
        res = client.post("/ask", json={"question": "What is PCA?"})
        assert res.status_code == 200
        assert calls == 2
        assert res.json() == {
            "covered": True,
            "answer": "PCA reduces dimensions.",
            "sources": ["PCA reduces dimensions."],
        }
    finally:
        app.dependency_overrides.clear()


def test_ask_invalid_twice_returns_502(monkeypatch):
    monkeypatch.setenv("SIMILARITY_THRESHOLD", "0.68")

    async def fake_embed_texts(_texts):
        return [[0.1] * 768], 768

    async def fake_match_chunks(_emb, _token, match_count=4):
        return [{"id": 10, "content": "PCA reduces dimensions.", "similarity": 0.85}]

    async def fake_call_llm(_prompt):
        return "still not json"

    monkeypatch.setattr(ask_module, "embed_texts", fake_embed_texts)
    monkeypatch.setattr(ask_module, "match_chunks", fake_match_chunks)
    monkeypatch.setattr(ask_module, "call_llm", fake_call_llm)
    app.dependency_overrides[verify_supabase_token] = lambda: "user-token"
    try:
        res = client.post("/ask", json={"question": "What is PCA?"})
        assert res.status_code == 502
    finally:
        app.dependency_overrides.clear()


def test_ask_503_triggers_retry_then_fallback(monkeypatch):
    monkeypatch.setenv("SIMILARITY_THRESHOLD", "0.68")
    monkeypatch.setenv("GEMINI_API_KEY", "fake-key")
    monkeypatch.setenv("GEMINI_MODEL", "primary-model")
    monkeypatch.setenv("FALLBACK_MODEL", "fallback-model")

    async def fake_sleep(_seconds):
        return None

    monkeypatch.setattr(ask_module.asyncio, "sleep", fake_sleep)

    async def fake_embed_texts(_texts):
        return [[0.1] * 768], 768

    async def fake_match_chunks(_emb, _token, match_count=4):
        return [{"id": 10, "content": "PCA reduces dimensions.", "similarity": 0.85}]

    monkeypatch.setattr(ask_module, "embed_texts", fake_embed_texts)
    monkeypatch.setattr(ask_module, "match_chunks", fake_match_chunks)

    urls_called: list[str] = []

    async def fake_post(self, url, json=None, timeout=None):
        urls_called.append(url)
        if "primary-model" in url:
            return FakeResponse(503, {}, text="overloaded")
        return FakeResponse(
            200,
            {
                "candidates": [
                    {
                        "content": {
                            "parts": [
                                {
                                    "text": '{"covered": true, "answer": "From fallback.", "source_chunk_ids": [10]}'
                                }
                            ]
                        }
                    }
                ]
            },
        )

    monkeypatch.setattr(httpx.AsyncClient, "post", fake_post)
    app.dependency_overrides[verify_supabase_token] = lambda: "user-token"
    try:
        res = client.post("/ask", json={"question": "What is PCA?"})
        assert res.status_code == 200
        assert res.json()["answer"] == "From fallback."
        assert sum("primary-model" in u for u in urls_called) == 4  # 1 + 3 retries
        assert sum("fallback-model" in u for u in urls_called) == 1
    finally:
        app.dependency_overrides.clear()


import fitz
import httpx
from fastapi.testclient import TestClient

import main as main_module
from main import app, verify_supabase_token

client = TestClient(app)


def make_sample_pdf(text: str) -> bytes:
    doc = fitz.open()
    page = doc.new_page()
    page.insert_text((72, 72), text)
    pdf_bytes = doc.tobytes()
    doc.close()
    return pdf_bytes


class FakeResponse:
    def __init__(self, status_code: int, body):
        self.status_code = status_code
        self._body = body

    def json(self):
        return self._body


def test_ingest_missing_token_returns_401():
    pdf_bytes = make_sample_pdf("Hello ExamPilot")
    res = client.post(
        "/ingest",
        files={"file": ("notes.pdf", pdf_bytes, "application/pdf")},
    )
    assert res.status_code == 401


def test_ingest_success(monkeypatch):
    monkeypatch.setenv("SUPABASE_URL", "https://example.supabase.co")
    monkeypatch.setenv("SUPABASE_ANON_KEY", "anon-key")

    async def fake_embed_texts(texts):
        return [[0.1] * 768 for _ in texts], 768

    monkeypatch.setattr(main_module, "embed_texts", fake_embed_texts)

    async def fake_post(self, url, headers=None, json=None, timeout=None):
        if url.endswith("/rest/v1/documents"):
            return FakeResponse(201, [{"id": "doc-123"}])
        if url.endswith("/rest/v1/chunks"):
            return FakeResponse(201, [])
        return FakeResponse(404, {})

    monkeypatch.setattr(httpx.AsyncClient, "post", fake_post)
    app.dependency_overrides[verify_supabase_token] = lambda: "user-token"
    try:
        pdf_bytes = make_sample_pdf("Unsupervised learning finds patterns.")
        res = client.post(
            "/ingest",
            files={"file": ("notes.pdf", pdf_bytes, "application/pdf")},
        )
        assert res.status_code == 200
        data = res.json()
        assert data["document_id"] == "doc-123"
        assert data["chunks_saved"] == 1
        assert data["characters"] > 0
    finally:
        app.dependency_overrides.clear()


def test_ingest_embedding_failure_triggers_cleanup(monkeypatch):
    monkeypatch.setenv("SUPABASE_URL", "https://example.supabase.co")
    monkeypatch.setenv("SUPABASE_ANON_KEY", "anon-key")

    async def failing_embed_texts(_texts):
        raise RuntimeError("Gemini failed")

    monkeypatch.setattr(main_module, "embed_texts", failing_embed_texts)

    deleted_urls: list[str] = []

    async def fake_post(self, url, headers=None, json=None, timeout=None):
        if url.endswith("/rest/v1/documents"):
            return FakeResponse(201, [{"id": "doc-to-delete"}])
        return FakeResponse(500, {})

    async def fake_delete(self, url, headers=None, timeout=None):
        deleted_urls.append(url)
        return FakeResponse(204, {})

    monkeypatch.setattr(httpx.AsyncClient, "post", fake_post)
    monkeypatch.setattr(httpx.AsyncClient, "delete", fake_delete)
    app.dependency_overrides[verify_supabase_token] = lambda: "user-token"
    try:
        pdf_bytes = make_sample_pdf("Unsupervised learning finds patterns.")
        res = client.post(
            "/ingest",
            files={"file": ("notes.pdf", pdf_bytes, "application/pdf")},
        )
        assert res.status_code == 500
        assert any("documents?id=eq.doc-to-delete" in u for u in deleted_urls)
    finally:
        app.dependency_overrides.clear()


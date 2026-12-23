import fitz
from fastapi.testclient import TestClient
from main import app, verify_supabase_token

client = TestClient(app)


def make_sample_pdf(text: str) -> bytes:
    """Create a minimal in-memory PDF containing the given text."""
    doc = fitz.open()
    page = doc.new_page()
    page.insert_text((72, 72), text)
    pdf_bytes = doc.tobytes()
    doc.close()
    return pdf_bytes


def test_health():
    response = client.get("/health")
    assert response.status_code == 200
    assert response.json() == {"status": "ok"}


def test_extract_missing_token_returns_401():
    pdf_bytes = make_sample_pdf("Hello ExamPilot")
    response = client.post(
        "/extract",
        files={"file": ("notes.pdf", pdf_bytes, "application/pdf")},
    )
    assert response.status_code == 401


def test_extract_sample_pdf():
    app.dependency_overrides[verify_supabase_token] = lambda: "test-token"
    try:
        pdf_bytes = make_sample_pdf("Hello ExamPilot")
        response = client.post(
            "/extract",
            files={"file": ("notes.pdf", pdf_bytes, "application/pdf")},
        )
        assert response.status_code == 200
        data = response.json()
        assert "Hello ExamPilot" in data["text"]
        assert data["characters"] > 0
        assert data["pages"] == 1
    finally:
        app.dependency_overrides.clear()


def test_extract_rejects_non_pdf():
    app.dependency_overrides[verify_supabase_token] = lambda: "test-token"
    try:
        response = client.post(
            "/extract",
            files={"file": ("notes.txt", b"just plain text", "text/plain")},
        )
        assert response.status_code == 400
    finally:
        app.dependency_overrides.clear()


"use client";

import { useState } from "react";

const MAX_FILE_BYTES = 5 * 1024 * 1024; // 5 MB

type UploadResult = {
  text: string;
  characterCount: number;
};

export default function UploadPage() {
  const [file, setFile] = useState<File | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<UploadResult | null>(null);

  function handleFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    setError(null);
    setResult(null);

    const selected = e.target.files?.[0] ?? null;
    if (!selected) {
      setFile(null);
      return;
    }

    const isPdf =
      selected.type === "application/pdf" ||
      selected.name.toLowerCase().endsWith(".pdf");

    if (!isPdf) {
      setFile(null);
      setError("Wrong file type. Please select a PDF file.");
      return;
    }

    if (selected.size > MAX_FILE_BYTES) {
      setFile(null);
      setError("File is too large. Maximum size is 5 MB.");
      return;
    }

    setFile(selected);
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!file) {
      setError("Please select a PDF file first.");
      return;
    }

    setLoading(true);
    setError(null);
    setResult(null);

    try {
      const formData = new FormData();
      formData.append("file", file);

      const response = await fetch("/api/upload", {
        method: "POST",
        body: formData,
      });

      const data = await response.json();

      if (!response.ok) {
        setError(data.error ?? "Upload failed.");
        return;
      }

      setResult({
        text: data.text,
        characterCount: data.characterCount,
      });
    } catch {
      setError("Something went wrong while uploading the file.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="mx-auto max-w-2xl p-6">
      <h1 className="mb-4 text-2xl font-semibold">Upload Study Notes (PDF)</h1>

      <form onSubmit={handleSubmit} className="space-y-4">
        <input
          type="file"
          accept="application/pdf,.pdf"
          onChange={handleFileChange}
          className="block w-full text-sm file:mr-4 file:rounded file:border-0 file:bg-zinc-900 file:px-4 file:py-2 file:text-sm file:font-medium file:text-white hover:file:bg-zinc-700"
        />

        <button
          type="submit"
          disabled={!file || loading}
          className="rounded bg-zinc-900 px-4 py-2 text-sm font-medium text-white disabled:opacity-50"
        >
          {loading ? "Extracting..." : "Extract Text"}
        </button>
      </form>

      {error && (
        <p className="mt-4 rounded border border-red-300 bg-red-50 p-3 text-sm text-red-700">
          {error}
        </p>
      )}

      {result && (
        <section className="mt-6 space-y-2">
          <p className="text-sm font-medium text-zinc-400">
            Character count: {result.characterCount}
          </p>
          <pre className="max-h-96 overflow-auto whitespace-pre-wrap rounded border border-zinc-200 bg-zinc-50 p-4 text-sm text-zinc-900">
            {result.text}
          </pre>
        </section>
      )}
    </main>
  );
}


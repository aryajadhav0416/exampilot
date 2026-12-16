"use client";

import { useState } from "react";

type AskResponse =
  | { covered: false }
  | { covered: true; answer: string; sources: string[] };

export function AskPanel() {
  const [question, setQuestion] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<AskResponse | null>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const trimmed = question.trim();
    if (!trimmed) {
      setError("Please enter a question.");
      return;
    }

    setLoading(true);
    setError(null);
    setResult(null);

    try {
      const response = await fetch("/api/ask", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ question: trimmed }),
      });

      const data = await response.json();
      if (!response.ok) {
        setError(data.error ?? "Failed to get an answer.");
        return;
      }

      setResult(data as AskResponse);
    } catch {
      setError("Something went wrong while asking your question.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <section className="space-y-4">
      <h1 className="text-2xl font-semibold text-slate-900">Ask Your Notes</h1>

      <form onSubmit={handleSubmit} className="flex gap-2">
        <input
          type="text"
          value={question}
          onChange={(e) => setQuestion(e.target.value)}
          placeholder="Ask a question about your uploaded notes..."
          className="flex-1 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
        />
        <button
          type="submit"
          disabled={loading}
          className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-700 disabled:opacity-50"
        >
          {loading ? "Thinking..." : "Ask"}
        </button>
      </form>

      {error && (
        <p className="rounded border border-red-300 bg-red-50 p-3 text-sm text-red-700">
          {error}
        </p>
      )}

      {result && !result.covered && (
        <p className="rounded-lg border border-slate-200 bg-slate-50 p-4 text-sm text-slate-800">
          Not found in your uploaded notes.
        </p>
      )}

      {result && result.covered && (
        <div className="space-y-4">
          <div className="rounded-lg border border-slate-200 bg-slate-50 p-4 text-sm text-slate-900">
            <h2 className="mb-1 font-semibold">Answer</h2>
            <p className="whitespace-pre-wrap">{result.answer}</p>
          </div>

          {result.sources.length > 0 && (
            <div className="space-y-2">
              <h2 className="text-sm font-semibold text-slate-600">Sources</h2>
              {result.sources.map((src, index) => (
                <p
                  key={index}
                  className="whitespace-pre-wrap rounded-lg border border-slate-200 bg-white p-3 text-xs text-slate-700"
                >
                  {src}
                </p>
              ))}
            </div>
          )}
        </div>
      )}
    </section>
  );
}


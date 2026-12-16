"use client";

import { useState } from "react";

export type NoteItem = {
  id: string;
  title: string | null;
  created_at: string;
  chunkCount: number;
};

export function NotesPanel({
  notes,
  loading,
  error,
  onRefresh,
  onGoToUpload,
}: {
  notes: NoteItem[];
  loading: boolean;
  error: string | null;
  onRefresh: () => Promise<void>;
  onGoToUpload: () => void;
}) {
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  async function handleDelete(id: string, title: string | null) {
    if (!window.confirm(`Delete "${title ?? "Untitled"}"?`)) {
      return;
    }

    setDeletingId(id);
    setDeleteError(null);

    try {
      const response = await fetch(`/api/documents/${id}`, {
        method: "DELETE",
      });
      if (!response.ok) {
        const data = await response.json();
        setDeleteError(data.error ?? "Failed to delete note.");
        return;
      }
      await onRefresh();
    } catch {
      setDeleteError("Something went wrong while deleting.");
    } finally {
      setDeletingId(null);
    }
  }

  return (
    <section className="space-y-4">
      <h1 className="text-2xl font-semibold text-slate-900">My Notes</h1>

      {(error || deleteError) && (
        <p className="rounded border border-red-300 bg-red-50 p-3 text-sm text-red-700">
          {error ?? deleteError}
        </p>
      )}

      {loading ? (
        <p className="text-sm text-slate-500">Loading notes...</p>
      ) : notes.length === 0 ? (
        <div className="rounded-lg border border-slate-200 bg-slate-50 p-6 text-sm text-slate-600">
          <p>No notes uploaded yet.</p>
          <button
            type="button"
            onClick={onGoToUpload}
            className="mt-3 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-700"
          >
            Upload notes
          </button>
        </div>
      ) : (
        <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white shadow-sm">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-slate-200 bg-slate-50 text-xs text-slate-500">
              <tr>
                <th className="px-4 py-3">Title</th>
                <th className="px-4 py-3">Chunks</th>
                <th className="px-4 py-3">Uploaded</th>
                <th className="px-4 py-3 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {notes.map((note) => (
                <tr key={note.id}>
                  <td className="px-4 py-3 font-medium text-slate-900">
                    {note.title ?? "Untitled"}
                  </td>
                  <td className="px-4 py-3 text-slate-600">
                    {note.chunkCount}
                  </td>
                  <td className="px-4 py-3 text-slate-600">
                    {new Date(note.created_at).toLocaleDateString()}
                  </td>
                  <td className="px-4 py-3 text-right">
                    <button
                      type="button"
                      disabled={deletingId === note.id}
                      onClick={() => handleDelete(note.id, note.title)}
                      className="rounded border border-red-300 px-2.5 py-1 text-xs font-medium text-red-600 hover:bg-red-50 disabled:opacity-50"
                    >
                      {deletingId === note.id ? "Deleting..." : "Delete"}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}


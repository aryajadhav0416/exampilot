"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { LogoutButton } from "../../components/LogoutButton";
import { NotesPanel, type NoteItem } from "../../components/NotesPanel";
import { UploadPanel } from "../../components/UploadPanel";
import { AskPanel } from "../../components/AskPanel";

type View = "notes" | "upload" | "ask";

const NAV_ITEMS: { id: View; label: string }[] = [
  { id: "notes", label: "My notes" },
  { id: "upload", label: "Upload notes" },
  { id: "ask", label: "Ask a question" },
];

function parseView(param: string | null): View {
  if (param === "upload" || param === "ask") return param;
  return "notes";
}

export default function DashboardClient({ userEmail }: { userEmail: string }) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [activeView, setActiveView] = useState<View>(() =>
    parseView(searchParams.get("view"))
  );

  const [notes, setNotes] = useState<NoteItem[]>([]);
  const [notesLoading, setNotesLoading] = useState(true);
  const [notesError, setNotesError] = useState<string | null>(null);

  useEffect(() => {
    setActiveView(parseView(searchParams.get("view")));
  }, [searchParams]);

  const refreshNotes = useCallback(async () => {
    setNotesLoading(true);
    setNotesError(null);
    try {
      const response = await fetch("/api/documents");
      const data = await response.json();
      if (!response.ok) {
        setNotesError(data.error ?? "Failed to load notes.");
        return;
      }
      setNotes(data.documents ?? []);
    } catch {
      setNotesError("Failed to load notes.");
    } finally {
      setNotesLoading(false);
    }
  }, []);

  useEffect(() => {
    refreshNotes();
  }, [refreshNotes]);

  function switchView(view: View) {
    setActiveView(view);
    router.replace(`/dashboard?view=${view}`);
  }

  async function handleUploadSuccess() {
    await refreshNotes();
    switchView("notes");
  }

  return (
    <div className="flex min-h-screen flex-col bg-white text-slate-900 md:flex-row">
      {/* Mobile top bar + horizontal tabs */}
      <header className="border-b border-slate-200 bg-slate-50 p-4 md:hidden">
        <div className="mb-3 flex items-center justify-between">
          <span className="text-lg font-bold tracking-tight">ExamPilot</span>
          <LogoutButton />
        </div>
        <nav className="flex gap-2">
          {NAV_ITEMS.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => switchView(item.id)}
              className={`rounded-lg px-3 py-1.5 text-xs font-medium ${
                activeView === item.id
                  ? "bg-indigo-600 text-white"
                  : "bg-white text-slate-700 border border-slate-200"
              }`}
            >
              {item.label}
            </button>
          ))}
        </nav>
      </header>

      {/* Desktop left sidebar */}
      <aside className="hidden w-64 shrink-0 flex-col justify-between border-r border-slate-200 bg-slate-50 p-5 md:flex">
        <div className="space-y-6">
          <span className="block text-xl font-bold tracking-tight text-slate-900">
            ExamPilot
          </span>
          <nav className="space-y-1">
            {NAV_ITEMS.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => switchView(item.id)}
                className={`block w-full rounded-lg px-3 py-2 text-left text-sm ${
                  activeView === item.id
                    ? "bg-indigo-50 font-medium text-indigo-700"
                    : "text-slate-700 hover:bg-slate-100"
                }`}
              >
                {item.label}
              </button>
            ))}
          </nav>
        </div>

        <div className="space-y-3 border-t border-slate-200 pt-4">
          <p className="truncate text-xs text-slate-500">{userEmail}</p>
          <LogoutButton />
        </div>
      </aside>

      {/* Main content area */}
      <main className="flex-1 p-6 md:p-10">
        <div className="mx-auto max-w-3xl">
          {activeView === "notes" && (
            <NotesPanel
              notes={notes}
              loading={notesLoading}
              error={notesError}
              onRefresh={refreshNotes}
              onGoToUpload={() => switchView("upload")}
            />
          )}
          {activeView === "upload" && (
            <UploadPanel onUploadSuccess={handleUploadSuccess} />
          )}
          {activeView === "ask" && <AskPanel />}
        </div>
      </main>
    </div>
  );
}


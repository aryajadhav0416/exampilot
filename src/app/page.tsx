import Link from "next/link";

export default function HomePage() {
  return (
    <div className="min-h-screen bg-white text-slate-900">
      {/* 1. Top navigation bar */}
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-5xl items-center justify-between px-6 py-4">
          <span className="text-lg font-bold tracking-tight text-slate-900">
            ExamPilot
          </span>
          <div className="flex items-center gap-3">
            <Link
              href="/login"
              className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              Log in
            </Link>
            <Link
              href="/signup"
              className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white shadow-sm hover:bg-indigo-700"
            >
              Sign up
            </Link>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-5xl space-y-20 px-6 py-16">
        {/* 2. Hero */}
        <section className="mx-auto max-w-2xl space-y-6 text-center">
          <h1 className="text-4xl font-bold tracking-tight text-slate-900 sm:text-5xl">
            Study from your own notes, not from guesses.
          </h1>
          <p className="text-lg text-slate-600">
            Upload your notes, ask a question, and get an answer taken only from
            what you uploaded, with the source shown.
          </p>
          <div className="flex flex-wrap justify-center gap-4 pt-2">
            <Link
              href="/signup"
              className="rounded-lg bg-indigo-600 px-6 py-3 text-base font-medium text-white shadow-sm hover:bg-indigo-700"
            >
              Sign up free
            </Link>
            <Link
              href="/login"
              className="rounded-lg border border-slate-300 bg-white px-6 py-3 text-base font-medium text-slate-700 shadow-sm hover:bg-slate-50"
            >
              Log in
            </Link>
          </div>
        </section>

        {/* 3. What it does */}
        <section className="space-y-6">
          <div className="max-w-2xl space-y-2">
            <h2 className="text-2xl font-semibold text-slate-900">
              What it does
            </h2>
            <p className="text-slate-600">
              ExamPilot searches your uploaded study notes and answers questions
              strictly from your material.
            </p>
          </div>

          <div className="grid gap-6 sm:grid-cols-3">
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-6 shadow-sm">
              <h3 className="font-semibold text-slate-900">
                Answers from your material
              </h3>
              <p className="mt-2 text-sm text-slate-600">
                Responses are built only from the text in your uploaded PDFs.
              </p>
            </div>
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-6 shadow-sm">
              <h3 className="font-semibold text-slate-900">
                Sources shown for every answer
              </h3>
              <p className="mt-2 text-sm text-slate-600">
                See the exact chunks from your notes used to write the answer.
              </p>
            </div>
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-6 shadow-sm">
              <h3 className="font-semibold text-slate-900">
                Says so when your notes don&apos;t cover it
              </h3>
              <p className="mt-2 text-sm text-slate-600">
                If a topic is missing from your notes, ExamPilot tells you
                instead of making something up.
              </p>
            </div>
          </div>
        </section>

        {/* 4. How it works */}
        <section className="space-y-6">
          <h2 className="text-2xl font-semibold text-slate-900">
            How it works
          </h2>
          <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
            {[
              { step: "1", title: "Create an account" },
              { step: "2", title: "Upload your notes (text PDF)" },
              { step: "3", title: "Ask a question" },
              { step: "4", title: "Read the answer and check the source" },
            ].map((item) => (
              <div
                key={item.step}
                className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm"
              >
                <span className="inline-flex h-8 w-8 items-center justify-center rounded-full bg-indigo-50 text-sm font-semibold text-indigo-600">
                  {item.step}
                </span>
                <p className="mt-3 font-medium text-slate-900">{item.title}</p>
              </div>
            ))}
          </div>
        </section>

        {/* 5. How you can use it */}
        <section className="space-y-6">
          <h2 className="text-2xl font-semibold text-slate-900">
            How you can use it
          </h2>
          <div className="grid gap-6 sm:grid-cols-3">
            <div className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
              <h3 className="font-semibold text-slate-900">Exam revision</h3>
              <p className="mt-2 text-sm text-slate-600">
                Quickly find what your notes say about a topic.
              </p>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
              <h3 className="font-semibold text-slate-900">
                Checking your notes
              </h3>
              <p className="mt-2 text-sm text-slate-600">
                See whether a topic is covered at all.
              </p>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
              <h3 className="font-semibold text-slate-900">Quick lookups</h3>
              <p className="mt-2 text-sm text-slate-600">
                Get a short answer with its source instead of searching through
                pages.
              </p>
            </div>
          </div>
        </section>

        {/* 6. Closing call to action */}
        <section className="rounded-2xl border border-slate-200 bg-slate-50 p-8 text-center shadow-sm sm:p-12">
          <h2 className="text-2xl font-semibold text-slate-900">
            Ready to study from your own notes?
          </h2>
          <div className="mt-6 flex flex-wrap justify-center gap-4">
            <Link
              href="/signup"
              className="rounded-lg bg-indigo-600 px-6 py-3 text-sm font-medium text-white shadow-sm hover:bg-indigo-700"
            >
              Sign up
            </Link>
            <Link
              href="/login"
              className="rounded-lg border border-slate-300 bg-white px-6 py-3 text-sm font-medium text-slate-700 shadow-sm hover:bg-slate-50"
            >
              Log in
            </Link>
          </div>
          <p className="mx-auto mt-6 max-w-xl text-xs text-slate-500">
            Answers are limited to your notes. If your notes don&apos;t cover a
            question, ExamPilot says so instead of guessing. Works with
            text-based PDFs.
          </p>
        </section>
      </main>
    </div>
  );
}

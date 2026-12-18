"use client";

export default function ErrorPage({ error, reset }: { error: Error; reset: () => void }) {
  return (
    <main className="crash">
      <h1>DNCP TERMINAL</h1>
      <p>{error.message || "The tape failed to load."}</p>
      <button type="button" onClick={reset}>
        RETRY
      </button>
    </main>
  );
}

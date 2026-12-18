"use client";

export default function ErrorPage({ reset }: { error: Error; reset: () => void }) {
  return (
    <main className="crash">
      <h1>DNCP TERMINAL</h1>
      <p>No se pudieron cargar los llamados.</p>
      <button type="button" onClick={reset}>
        REINTENTAR
      </button>
    </main>
  );
}

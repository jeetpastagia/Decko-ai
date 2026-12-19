"use client";

/**
 * Last-resort error screen when the root layout itself fails. It replaces the
 * whole document, so it can't rely on the app's CSS or fonts.
 */
export default function GlobalError({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <html lang="en">
      <body style={{ margin: 0, minHeight: "100vh", display: "grid", placeItems: "center", background: "#f4f3f9", fontFamily: "system-ui, sans-serif", color: "#25233a" }}>
        <main style={{ maxWidth: 400, padding: 28, background: "#fff", borderRadius: 16, border: "1px solid #e9e6f2", textAlign: "center" }}>
          <h1 style={{ margin: 0, fontSize: 22 }}>Decko couldn&apos;t load</h1>
          <p style={{ color: "#6e6c80", fontSize: 14 }}>Something went wrong on our side. Your saved presentations are safe.</p>
          <button type="button" onClick={reset} style={{ border: 0, borderRadius: 8, background: "#6246dc", color: "#fff", padding: "10px 18px", fontSize: 14, fontWeight: 600, cursor: "pointer" }}>Try again</button>
        </main>
      </body>
    </html>
  );
}

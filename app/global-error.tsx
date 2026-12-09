"use client";

import Link from "next/link";

export default function GlobalError({
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <html lang="en">
      <body>
        <main className="error-page">
          <div>
            <span className="section-kicker">Contained application failure</span>
            <h1>Nodezuno could not render this request.</h1>
            <p>
              Try again. If the problem persists, check the{" "}
              <Link href="/status">public service status</Link> and retry later.
            </p>
            <button className="button button-solid" onClick={reset} type="button">
              Retry application
            </button>
          </div>
        </main>
      </body>
    </html>
  );
}

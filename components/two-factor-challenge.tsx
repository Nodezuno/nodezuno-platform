"use client";

import { useState } from "react";
import styles from "./auth-experience.module.css";

type Props = { returnTo: string };

export function TwoFactorChallenge({ returnTo }: Props) {
  const [code, setCode] = useState("");
  const [backupCode, setBackupCode] = useState("");
  const [useBackup, setUseBackup] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function verify(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      const response = await fetch(
        `/api/auth/two-factor/${useBackup ? "verify-backup-code" : "verify-totp"}`,
        {
          method: "POST",
          cache: "no-store",
          credentials: "same-origin",
          headers: { Accept: "application/json", "Content-Type": "application/json" },
          body: JSON.stringify({
            code: useBackup ? backupCode.trim() : code.replace(/\s/g, ""),
            trustDevice: false,
          }),
        },
      );
      const payload = await response.json().catch(() => null) as { message?: string; error?: string } | null;
      if (!response.ok) throw new Error(payload?.message ?? payload?.error ?? "The verification code was not accepted.");
      window.location.replace(returnTo);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "The verification code was not accepted.");
      setBusy(false);
    }
  }

  return (
    <main className={styles.page} id="main-content">
      <section aria-labelledby="two-factor-title" className={styles.shell}>
        <div className={styles.story}>
          <span className={styles.eyebrow}>ACCOUNT SECURITY</span>
          <h1>Verify it is you.</h1>
          <p>Your password was accepted. Complete the second factor to open your Nodezuno account.</p>
        </div>
        <div className={`${styles.card} auth-card`}>
          <div className="auth-card-heading">
            <h2 id="two-factor-title">Two-factor verification</h2>
            <p>Enter the current code from your authenticator app. This browser will not be remembered as a trusted device.</p>
          </div>
          <form onSubmit={(event) => void verify(event)}>
            {useBackup ? (
              <label><span>Backup code</span><input autoComplete="one-time-code" maxLength={64} onChange={(event) => setBackupCode(event.target.value)} required value={backupCode} /></label>
            ) : (
              <label><span>Authenticator code</span><input autoComplete="one-time-code" inputMode="numeric" maxLength={8} onChange={(event) => setCode(event.target.value)} pattern="[0-9 ]{6,8}" required value={code} /></label>
            )}
            {error ? <p role="alert">{error}</p> : null}
            <button className="button button-solid" disabled={busy} type="submit">{busy ? "Verifying…" : "Verify and continue"}</button>
          </form>
          <button className="button button-outline" onClick={() => setUseBackup((current) => !current)} type="button">{useBackup ? "Use authenticator code" : "Use a backup code"}</button>
        </div>
      </section>
    </main>
  );
}

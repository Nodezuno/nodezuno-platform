"use client";

import { useEffect, useState } from "react";

type Enrollment = { totpURI: string; backupCodes: string[] };

export function AccountTwoFactor() {
  const [loading, setLoading] = useState(true);
  const [enabled, setEnabled] = useState(false);
  const [password, setPassword] = useState("");
  const [code, setCode] = useState("");
  const [enrollment, setEnrollment] = useState<Enrollment | null>(null);
  const [recoveryCodes, setRecoveryCodes] = useState<string[]>([]);
  const [pending, setPending] = useState(false);
  const [notice, setNotice] = useState<{ error: boolean; text: string } | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    void fetch("/api/auth/get-session", { cache: "no-store", credentials: "same-origin", signal: controller.signal })
      .then(async (response) => {
        if (!response.ok) throw new Error("Sign in again to manage two-factor authentication.");
        const payload = await response.json() as { user?: { twoFactorEnabled?: boolean } };
        setEnabled(payload.user?.twoFactorEnabled === true);
      })
      .catch((error: unknown) => {
        if (!controller.signal.aborted) setNotice({ error: true, text: error instanceof Error ? error.message : "Two-factor status could not be loaded." });
      })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, []);

  async function post<T>(path: string, body: Record<string, unknown>): Promise<T> {
    const response = await fetch(path, {
      method: "POST", cache: "no-store", credentials: "same-origin",
      headers: { Accept: "application/json", "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    const payload = await response.json().catch(() => null) as (T & { message?: string; error?: string }) | null;
    if (!response.ok) throw new Error(payload?.message ?? payload?.error ?? "Two-factor settings could not be changed.");
    return payload as T;
  }

  async function beginEnrollment(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPending(true); setNotice(null);
    try {
      const result = await post<Enrollment>("/api/auth/two-factor/enable", {
        method: "totp", ...(password ? { password } : {}),
      });
      setEnrollment(result);
      setPassword("");
      setNotice({ error: false, text: "Scan the code with an authenticator app, then enter a current code to confirm setup." });
    } catch (error) {
      setNotice({ error: true, text: error instanceof Error ? error.message : "Two-factor setup could not be started." });
    } finally { setPending(false); }
  }

  async function confirmEnrollment(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault(); setPending(true); setNotice(null);
    try {
      await post("/api/auth/two-factor/verify-totp", { code: code.replace(/\s/g, ""), trustDevice: false });
      setRecoveryCodes(enrollment?.backupCodes ?? []);
      setEnabled(true); setCode(""); setEnrollment(null);
      setNotice({ error: false, text: "Authenticator-based two-factor verification is enabled for password sign-ins. Save the recovery codes shown during setup." });
    } catch (error) {
      setNotice({ error: true, text: error instanceof Error ? error.message : "The authenticator code was not accepted." });
    } finally { setPending(false); }
  }

  async function disable() {
    if (!window.confirm("Disable authenticator-based two-factor verification for this account?")) return;
    setPending(true); setNotice(null);
    try {
      await post("/api/auth/two-factor/disable", password ? { password } : {});
      setPassword(""); setEnabled(false); setEnrollment(null);
      setNotice({ error: false, text: "Two-factor verification is disabled." });
    } catch (error) {
      setNotice({ error: true, text: error instanceof Error ? error.message : "Two-factor verification could not be disabled." });
    } finally { setPending(false); }
  }

  return (
    <article className="security-panel security-panel-wide">
      <span className="security-panel-label">Multi-factor authentication</span>
      <h3>Protect password sign-ins with an authenticator.</h3>
      <p>TOTP codes are generated on your device. Codes are required after a password sign-in; wallet signatures and Google authentication continue to use their provider&apos;s own sign-in flow.</p>
      {loading ? <p>Checking two-factor status…</p> : enabled ? <p role="status">Authenticator-based two-factor verification is enabled.</p> : <p>Authenticator-based two-factor verification is not enabled.</p>}
      {notice ? <p role={notice.error ? "alert" : "status"}>{notice.text}</p> : null}
      {!loading && !enabled && !enrollment ? (
        <form className="security-password-form" onSubmit={(event) => void beginEnrollment(event)}>
          <label><span>Current password, if this account has one</span><input autoComplete="current-password" disabled={pending} maxLength={128} onChange={(event) => setPassword(event.target.value)} type="password" value={password} /></label>
          <button className="button button-outline" disabled={pending} type="submit">{pending ? "Preparing…" : "Set up authenticator"}</button>
        </form>
      ) : null}
      {enrollment ? <div className="security-password-form">
        <p>In your authenticator app, add a time-based (TOTP) account for Nodezuno and enter this private setup key. Keep it private and never send it to support.</p>
        <label><span>Private authenticator setup key</span><textarea autoComplete="off" readOnly rows={2} value={new URL(enrollment.totpURI).searchParams.get("secret") ?? ""} /></label>
        {enrollment.backupCodes.length ? <details><summary>View one-time recovery codes</summary><p>Store these codes privately. Each code can be used once.</p><ul>{enrollment.backupCodes.map((backup) => <li key={backup}><code>{backup}</code></li>)}</ul></details> : null}
        <form onSubmit={(event) => void confirmEnrollment(event)}>
          <label><span>Current authenticator code</span><input autoComplete="one-time-code" inputMode="numeric" maxLength={8} onChange={(event) => setCode(event.target.value)} pattern="[0-9 ]{6,8}" required value={code} /></label>
          <button className="button button-solid" disabled={pending} type="submit">{pending ? "Verifying…" : "Verify and enable"}</button>
        </form>
        <button className="button button-outline" disabled={pending} onClick={() => { setEnrollment(null); setCode(""); }} type="button">Cancel setup</button>
      </div> : null}
      {recoveryCodes.length ? <details open><summary>Save your one-time recovery codes</summary><p>These codes are shown only during this setup. Store them in your password manager.</p><ul>{recoveryCodes.map((backup) => <li key={backup}><code>{backup}</code></li>)}</ul><button className="button button-outline" onClick={() => setRecoveryCodes([])} type="button">I saved these codes</button></details> : null}
      {!loading && enabled ? <div className="security-password-form">
        <label><span>Current password, if this account has one</span><input autoComplete="current-password" disabled={pending} maxLength={128} onChange={(event) => setPassword(event.target.value)} type="password" value={password} /></label>
        <button className="button button-outline" disabled={pending} onClick={() => void disable()} type="button">{pending ? "Updating…" : "Disable authenticator"}</button>
      </div> : null}
    </article>
  );
}

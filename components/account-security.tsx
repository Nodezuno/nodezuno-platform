"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  type FormEvent,
  type RefObject,
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";

type AuthMethod = "evm" | "solana" | "chatgpt";

type AccountSecurityProps = {
  authMethod: AuthMethod;
  betterAuthManaged: boolean;
  hostSignOutPath: string | null;
  identifier: string;
};

type StoredSession = {
  createdAt: string;
  expiresAt: string;
  id: string;
  ipAddress?: string | null;
  token: string;
  updatedAt: string;
  userAgent?: string | null;
  userId: string;
};

type CurrentSessionPayload = {
  session: StoredSession;
  user: {
    id: string;
    name: string;
    twoFactorEnabled?: boolean;
  };
};

type TwoFactorSetup = {
  backupCodes: string[];
  secret: string;
};

type SessionHistoryState =
  | { status: "idle" | "loading" }
  | {
      current: StoredSession | null;
      historyLocked: boolean;
      sessions: StoredSession[];
      status: "ready";
    }
  | { message: string; status: "error" };

type Notice = {
  message: string;
  tone: "error" | "success";
};

const requestTimeoutMs = 15_000;

export function AccountSecurity({
  authMethod,
  betterAuthManaged,
  hostSignOutPath,
  identifier,
}: AccountSecurityProps) {
  const router = useRouter();
  const [sessionState, setSessionState] =
    useState<SessionHistoryState>({
      status: betterAuthManaged ? "loading" : "idle",
    });
  const [twoFactorEnabled, setTwoFactorEnabled] = useState<boolean | null>(
    betterAuthManaged ? null : false,
  );
  const [twoFactorSetup, setTwoFactorSetup] = useState<TwoFactorSetup | null>(
    null,
  );
  const [twoFactorCode, setTwoFactorCode] = useState("");
  const [visibleBackupCodes, setVisibleBackupCodes] = useState<string[] | null>(
    null,
  );
  const [confirmBackupCodeRotation, setConfirmBackupCodeRotation] =
    useState(false);
  const [confirmDisableTwoFactor, setConfirmDisableTwoFactor] =
    useState(false);
  const [notice, setNotice] = useState<Notice | null>(null);
  const [pendingAction, setPendingAction] = useState<string | null>(null);
  const [confirmSessionToken, setConfirmSessionToken] =
    useState<string | null>(null);
  const [confirmEverywhere, setConfirmEverywhere] = useState(false);
  const [confirmDeleteAccount, setConfirmDeleteAccount] = useState(false);
  const [deleteConfirmation, setDeleteConfirmation] = useState("");
  const deleteConfirmationRef = useRef<HTMLInputElement | null>(null);
  const revokeConfirmRef = useRef<HTMLButtonElement | null>(null);
  const revokeEverywhereConfirmRef = useRef<HTMLButtonElement | null>(null);
  const confirmationTriggerRef = useRef<HTMLButtonElement | null>(null);

  const loadSessions = useCallback(async () => {
    if (!betterAuthManaged) return;
    setSessionState({ status: "loading" });
    try {
      const currentResponse = await authFetch("/api/auth/get-session");
      if (currentResponse.status === 401 || currentResponse.status === 403) {
        throw new AuthRequestError(
          currentResponse.status,
          "Your session has expired. Sign in again to continue.",
        );
      }
      const currentPayload =
        (await readResponse<CurrentSessionPayload | null>(
          currentResponse,
          "We could not load this session.",
        )) ?? null;
      setTwoFactorEnabled(Boolean(currentPayload?.user.twoFactorEnabled));

      const historyResponse = await authFetch("/api/auth/list-sessions");
      if (historyResponse.status === 403) {
        setSessionState({
          current: currentPayload?.session ?? null,
          historyLocked: true,
          sessions: currentPayload?.session
            ? [currentPayload.session]
            : [],
          status: "ready",
        });
        return;
      }
      if (historyResponse.status === 401) {
        throw new AuthRequestError(
          historyResponse.status,
          "Your session has expired. Sign in again to continue.",
        );
      }
      const sessions = await readResponse<StoredSession[]>(
        historyResponse,
        "We could not load your active sessions.",
      );
      setSessionState({
        current: currentPayload?.session ?? null,
        historyLocked: false,
        sessions: sortSessions(sessions),
        status: "ready",
      });
    } catch (error) {
      setSessionState({
        message: errorMessage(
          error,
          "We could not load your security information.",
        ),
        status: "error",
      });
    }
  }, [betterAuthManaged]);

  useEffect(() => {
    if (!betterAuthManaged) return;
    const timer = window.setTimeout(() => void loadSessions(), 0);
    return () => window.clearTimeout(timer);
  }, [betterAuthManaged, loadSessions]);

  useEffect(() => {
    if (confirmSessionToken) revokeConfirmRef.current?.focus();
  }, [confirmSessionToken]);

  useEffect(() => {
    if (confirmEverywhere) revokeEverywhereConfirmRef.current?.focus();
  }, [confirmEverywhere]);

  useEffect(() => {
    function cancelConfirmation(event: KeyboardEvent) {
      if (
        event.key !== "Escape" ||
        (!confirmSessionToken &&
          !confirmEverywhere &&
          !confirmDeleteAccount)
      ) {
        return;
      }
      setConfirmSessionToken(null);
      setConfirmEverywhere(false);
      setConfirmDeleteAccount(false);
      setDeleteConfirmation("");
      const trigger = confirmationTriggerRef.current;
      confirmationTriggerRef.current = null;
      window.requestAnimationFrame(() => trigger?.focus());
    }
    document.addEventListener("keydown", cancelConfirmation);
    return () => document.removeEventListener("keydown", cancelConfirmation);
  }, [confirmDeleteAccount, confirmEverywhere, confirmSessionToken]);

  useEffect(() => {
    if (confirmDeleteAccount) deleteConfirmationRef.current?.focus();
  }, [confirmDeleteAccount]);

  function closeConfirmation() {
    setConfirmSessionToken(null);
    setConfirmEverywhere(false);
    setConfirmDeleteAccount(false);
    setDeleteConfirmation("");
    const trigger = confirmationTriggerRef.current;
    confirmationTriggerRef.current = null;
    window.requestAnimationFrame(() => trigger?.focus());
  }

  async function revokeSession(session: StoredSession) {
    setPendingAction(session.token);
    setNotice(null);
    try {
      await postAuth(
        "/api/auth/revoke-session",
        { token: session.token },
        "We could not revoke that session.",
      );
      setConfirmSessionToken(null);
      confirmationTriggerRef.current = null;
      setNotice({
        message: "The selected session was signed out.",
        tone: "success",
      });
      await loadSessions();
    } catch (error) {
      setNotice({
        message: errorMessage(error, "We could not revoke that session."),
        tone: "error",
      });
    } finally {
      setPendingAction(null);
    }
  }

  async function revokeOtherSessions() {
    setPendingAction("others");
    setNotice(null);
    try {
      await postAuth(
        "/api/auth/revoke-other-sessions",
        {},
        "We could not sign out the other sessions.",
      );
      setNotice({
        message: "Every other Nodezuno session was signed out.",
        tone: "success",
      });
      await loadSessions();
    } catch (error) {
      setNotice({
        message: errorMessage(
          error,
          "We could not sign out the other sessions.",
        ),
        tone: "error",
      });
    } finally {
      setPendingAction(null);
    }
  }

  async function revokeEverySession() {
    setPendingAction("everywhere");
    setNotice(null);
    try {
      await postAuth(
        "/api/auth/revoke-sessions",
        {},
        "We could not sign out every session.",
      );
      await postAuth(
        "/api/auth/sign-out",
        {},
        "Your sessions were revoked, but the browser cookie could not be cleared.",
      );
      router.push("/login?return_to=%2Faccount");
    } catch (error) {
      setNotice({
        message: errorMessage(
          error,
          "We could not sign out every session.",
        ),
        tone: "error",
      });
      setPendingAction(null);
    }
  }

  async function reauthenticate() {
    setPendingAction("reauthenticate");
    setNotice(null);
    try {
      await postAuth(
        "/api/auth/sign-out",
        {},
        "We could not close this session.",
      );
      router.push("/login?return_to=%2Faccount");
    } catch (error) {
      setNotice({
        message: errorMessage(
          error,
          "We could not close this session.",
        ),
        tone: "error",
      });
      setPendingAction(null);
    }
  }

  async function deleteAccount(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setNotice(null);
    if (deleteConfirmation !== "DELETE") {
      setNotice({
        message: "Type DELETE exactly as shown to confirm account deletion.",
        tone: "error",
      });
      return;
    }
    setPendingAction("delete-account");
    try {
      await postAuth(
        "/api/auth/delete-user",
        {},
        "We could not delete this account.",
      );
      window.location.replace("/account/deleted");
    } catch (error) {
      setNotice({
        message: accountDeletionErrorMessage(error),
        tone: "error",
      });
      setPendingAction(null);
    }
  }

  async function startTwoFactorSetup() {
    setPendingAction("two-factor-setup");
    setNotice(null);
    try {
      const result = (await postAuth(
        "/api/auth/two-factor/enable",
        { method: "totp", issuer: "Nodezuno" },
        "We could not start authenticator setup.",
      )) as { backupCodes?: string[]; totpURI?: string };
      const secret = result.totpURI
        ? new URL(result.totpURI).searchParams.get("secret")
        : null;
      if (!secret || !result.backupCodes?.length) {
        throw new Error("The authenticator setup response was incomplete.");
      }
      setTwoFactorSetup({ secret, backupCodes: result.backupCodes });
      setTwoFactorCode("");
      setVisibleBackupCodes(null);
      setNotice({
        message: "Authenticator setup started. Save the recovery codes before continuing.",
        tone: "success",
      });
    } catch (error) {
      setNotice({
        message: errorMessage(error, "We could not start authenticator setup."),
        tone: "error",
      });
    } finally {
      setPendingAction(null);
    }
  }

  async function verifyTwoFactorSetup(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPendingAction("two-factor-verify");
    setNotice(null);
    try {
      await postAuth(
        "/api/auth/two-factor/verify-totp",
        { code: twoFactorCode.replace(/\s/g, ""), trustDevice: false },
        "That authenticator code was not accepted.",
      );
      setTwoFactorEnabled(true);
      setTwoFactorCode("");
      setNotice({
        message: "Authenticator verification is active for wallet sign-in.",
        tone: "success",
      });
    } catch (error) {
      setNotice({
        message: errorMessage(error, "That authenticator code was not accepted."),
        tone: "error",
      });
    } finally {
      setPendingAction(null);
    }
  }

  async function rotateTwoFactorBackupCodes() {
    setPendingAction("two-factor-backups");
    setNotice(null);
    try {
      const result = (await postAuth(
        "/api/auth/two-factor/generate-backup-codes",
        {},
        "We could not replace the backup codes.",
      )) as { backupCodes?: string[] };
      if (!result.backupCodes?.length) {
        throw new Error("The backup-code response was incomplete.");
      }
      setVisibleBackupCodes(result.backupCodes);
      setConfirmBackupCodeRotation(false);
      setNotice({
        message: "New backup codes are ready. Previous codes no longer work.",
        tone: "success",
      });
    } catch (error) {
      setNotice({
        message: errorMessage(error, "We could not replace the backup codes."),
        tone: "error",
      });
    } finally {
      setPendingAction(null);
    }
  }

  async function disableTwoFactor() {
    setPendingAction("two-factor-disable");
    setNotice(null);
    try {
      await postAuth(
        "/api/auth/two-factor/disable",
        {},
        "We could not disable authenticator verification.",
      );
      setTwoFactorEnabled(false);
      setTwoFactorSetup(null);
      setVisibleBackupCodes(null);
      setConfirmDisableTwoFactor(false);
      setNotice({
        message: "Authenticator verification is disabled for this account.",
        tone: "success",
      });
      await loadSessions();
    } catch (error) {
      setNotice({
        message: errorMessage(error, "We could not disable authenticator verification."),
        tone: "error",
      });
    } finally {
      setPendingAction(null);
    }
  }

  function dismissTwoFactorSetup() {
    setTwoFactorSetup(null);
    setTwoFactorCode("");
    setVisibleBackupCodes(null);
  }

  if (!betterAuthManaged) {
    return (
      <section
        aria-labelledby="account-security-title"
        className="account-security"
        id="security"
      >
        <SecurityHeading authMethod={authMethod} identifier={identifier} />
        <div className="account-security-grid">
          <article className="security-panel security-panel-wide">
            <span className="security-panel-label">Hosted identity</span>
            <h3>ChatGPT manages this session.</h3>
            <p>
              Nodezuno receives a verified hosted identity for this visit. Your
              recovery methods and session controls remain in your
              ChatGPT account.
            </p>
            {hostSignOutPath ? (
              <Link className="button button-outline" href={hostSignOutPath}>
                Sign out of this session
              </Link>
            ) : null}
          </article>
          <ProviderGuidance
            authMethod={authMethod}
          />
        </div>
      </section>
    );
  }

  const currentSession =
    sessionState.status === "ready" ? sessionState.current : null;
  const otherSessions =
    sessionState.status === "ready"
      ? sessionState.sessions.filter(
          (session) => !isCurrentSession(session, currentSession),
        )
      : [];
  const historyLocked =
    sessionState.status === "ready" && sessionState.historyLocked;

  return (
    <section
      aria-labelledby="account-security-title"
      className="account-security"
      id="security"
    >
      <SecurityHeading authMethod={authMethod} identifier={identifier} />

      {notice ? (
        <div
          className={`security-notice security-notice-${notice.tone}`}
          role={notice.tone === "error" ? "alert" : "status"}
        >
          <span aria-hidden="true" />
          <p>{notice.message}</p>
          <button
            aria-label="Dismiss security message"
            onClick={() => setNotice(null)}
            type="button"
          >
            ×
          </button>
        </div>
      ) : null}

      <div className="account-security-grid">
        <article className="security-panel security-panel-wide">
          <div className="security-panel-heading">
            <div>
              <span className="security-panel-label">Active sessions</span>
              <h3>Know where your account is open.</h3>
            </div>
            {sessionState.status === "ready" &&
            !sessionState.historyLocked ? (
              <button
                className="security-text-button"
                disabled={pendingAction !== null}
                onClick={() => void loadSessions()}
                type="button"
              >
                Refresh
              </button>
            ) : null}
          </div>

          {sessionState.status === "idle" ||
          sessionState.status === "loading" ? (
            <div className="security-loading" role="status">
              <span aria-hidden="true" />
              <p>Loading active sessions</p>
            </div>
          ) : sessionState.status === "error" ? (
            <div className="security-inline-state" role="alert">
              <strong>Session details are unavailable.</strong>
              <p>{sessionState.message}</p>
              <div className="security-inline-actions">
                <button
                  className="button button-outline"
                  disabled={pendingAction !== null}
                  onClick={() => void loadSessions()}
                  type="button"
                >
                  Retry
                </button>
                <button
                  className="security-text-link"
                  disabled={pendingAction !== null}
                  onClick={() => void reauthenticate()}
                  type="button"
                >
                  {pendingAction === "reauthenticate"
                    ? "Closing session..."
                    : "Sign in again"}
                </button>
              </div>
            </div>
          ) : (
            <>
              {currentSession ? (
                <SessionRow
                  current
                  session={currentSession}
                />
              ) : (
                <div className="security-inline-state">
                  <strong>Current session details are unavailable.</strong>
                  <p>You can still sign out this account below.</p>
                </div>
              )}

              {historyLocked ? (
                <div className="security-inline-state security-fresh-state">
                  <strong>Sign in again to review every session.</strong>
                  <p>
                    For your protection, Nodezuno only reveals full session
                    history shortly after authentication. Your current session
                    remains visible above.
                  </p>
                  <button
                    className="button button-outline"
                    disabled={pendingAction !== null}
                    onClick={() => void reauthenticate()}
                    type="button"
                  >
                    {pendingAction === "reauthenticate"
                      ? "Closing session..."
                      : "Sign in again"}
                  </button>
                </div>
              ) : otherSessions.length ? (
                <div
                  aria-label="Other active sessions"
                  className="security-session-list"
                  role="list"
                >
                  {otherSessions.map((session) => (
                    <SessionRow
                      confirmationOpen={
                        confirmSessionToken === session.token
                      }
                      disabled={pendingAction !== null}
                      key={session.id}
                      onCancel={closeConfirmation}
                      onConfirm={() => void revokeSession(session)}
                      onRequestConfirmation={() => {
                        confirmationTriggerRef.current =
                          document.activeElement instanceof HTMLButtonElement
                            ? document.activeElement
                            : null;
                        setConfirmEverywhere(false);
                        setConfirmSessionToken(session.token);
                      }}
                      pending={pendingAction === session.token}
                      session={session}
                      confirmRef={
                        confirmSessionToken === session.token
                          ? revokeConfirmRef
                          : undefined
                      }
                    />
                  ))}
                </div>
              ) : (
                <div className="security-inline-state security-all-clear">
                  <strong>No other active sessions.</strong>
                  <p>This account is open only in the session shown above.</p>
                </div>
              )}

              {!historyLocked && otherSessions.length ? (
                <div className="security-session-actions">
                  <button
                    className="button button-outline"
                    disabled={pendingAction !== null}
                    onClick={() => void revokeOtherSessions()}
                    type="button"
                  >
                    {pendingAction === "others"
                      ? "Signing out..."
                      : "Sign out other sessions"}
                  </button>
                </div>
              ) : null}
            </>
          )}
        </article>

        <article className="security-panel security-factor-panel">
          <span className="security-panel-label">Wallet sign-in protection</span>
          <h3>
            {twoFactorEnabled
              ? "Authenticator verification is active."
              : "Add an authenticator app."}
          </h3>
          <p>
            Use a TOTP authenticator app and one-use backup codes. Nodezuno
            does not send verification codes. This browser is not saved as a
            trusted device.
          </p>

          {twoFactorEnabled === null ? (
            <div className="security-loading" role="status">
              <span aria-hidden="true" />
              <p>Loading authenticator status</p>
            </div>
          ) : twoFactorSetup ? (
            <div className="security-factor-setup">
              <ol>
                <li>Add Nodezuno to an authenticator app using this setup key.</li>
                <li>Store the backup codes somewhere private and recoverable.</li>
                <li>Enter the current authenticator code to enable the factor.</li>
              </ol>
              <div className="security-factor-secret">
                <span>Authenticator setup key</span>
                <code>{twoFactorSetup.secret}</code>
              </div>
              <BackupCodeList codes={twoFactorSetup.backupCodes} />
              {twoFactorEnabled ? (
                <div className="security-inline-actions">
                  <button
                    className="button button-solid"
                    disabled={pendingAction !== null}
                    onClick={dismissTwoFactorSetup}
                    type="button"
                  >
                    I saved the recovery codes
                  </button>
                </div>
              ) : (
                <form
                  className="security-factor-form"
                  onSubmit={(event) => void verifyTwoFactorSetup(event)}
                >
                  <label>
                    <span>Current authenticator code</span>
                    <input
                      autoComplete="one-time-code"
                      disabled={pendingAction !== null}
                      inputMode="numeric"
                      maxLength={8}
                      onChange={(event) => setTwoFactorCode(event.target.value)}
                      pattern="[0-9 ]{6,8}"
                      required
                      value={twoFactorCode}
                    />
                  </label>
                  <div className="security-inline-actions">
                    <button
                      className="button button-solid"
                      disabled={pendingAction !== null}
                      type="submit"
                    >
                      {pendingAction === "two-factor-verify"
                        ? "Verifying..."
                        : "Verify and enable"}
                    </button>
                    <button
                      className="security-text-button"
                      disabled={pendingAction !== null}
                      onClick={dismissTwoFactorSetup}
                      type="button"
                    >
                      Cancel setup
                    </button>
                  </div>
                </form>
              )}
            </div>
          ) : twoFactorEnabled ? (
            <div className="security-factor-management">
              {visibleBackupCodes ? (
                <BackupCodeList codes={visibleBackupCodes} />
              ) : (
                <p>Backup codes are shown only when first created or replaced.</p>
              )}
              {confirmBackupCodeRotation ? (
                <div className="security-confirmation" role="group">
                  <p>
                    Replacing backup codes immediately invalidates every code
                    previously issued.
                  </p>
                  <div>
                    <button
                      className="button button-solid"
                      disabled={pendingAction !== null}
                      onClick={() => void rotateTwoFactorBackupCodes()}
                      type="button"
                    >
                      {pendingAction === "two-factor-backups"
                        ? "Replacing codes..."
                        : "Replace backup codes"}
                    </button>
                    <button
                      className="security-text-button"
                      disabled={pendingAction !== null}
                      onClick={() => setConfirmBackupCodeRotation(false)}
                      type="button"
                    >
                      Cancel
                    </button>
                  </div>
                </div>
              ) : (
                <button
                  className="button button-outline"
                  disabled={pendingAction !== null}
                  onClick={() => setConfirmBackupCodeRotation(true)}
                  type="button"
                >
                  Replace backup codes
                </button>
              )}
              {confirmDisableTwoFactor ? (
                <div className="security-confirmation" role="group">
                  <p>
                    Wallet sign-in will no longer require an authenticator code.
                    A fresh session is required to confirm this change.
                  </p>
                  <div>
                    <button
                      className="button security-danger-button"
                      disabled={pendingAction !== null}
                      onClick={() => void disableTwoFactor()}
                      type="button"
                    >
                      {pendingAction === "two-factor-disable"
                        ? "Disabling..."
                        : "Disable authenticator verification"}
                    </button>
                    <button
                      className="security-text-button"
                      disabled={pendingAction !== null}
                      onClick={() => setConfirmDisableTwoFactor(false)}
                      type="button"
                    >
                      Cancel
                    </button>
                  </div>
                </div>
              ) : (
                <button
                  className="button security-danger-button"
                  disabled={pendingAction !== null}
                  onClick={() => setConfirmDisableTwoFactor(true)}
                  type="button"
                >
                  Disable authenticator verification
                </button>
              )}
            </div>
          ) : (
            <button
              className="button button-solid"
              disabled={pendingAction !== null}
              onClick={() => void startTwoFactorSetup()}
              type="button"
            >
              {pendingAction === "two-factor-setup"
                ? "Starting setup..."
                : "Set up authenticator"}
            </button>
          )}
        </article>

        <ProviderGuidance authMethod={authMethod} />

        <article className="security-panel security-danger-panel">
          <span className="security-panel-label">Account-wide sign out</span>
          <h3>Sign out everywhere.</h3>
          <p>
            Revoke every Nodezuno session, including this browser. Use this if
            a device is lost or any session looks unfamiliar.
          </p>
          {confirmEverywhere ? (
            <div className="security-confirmation" role="group">
              <p>
                Confirm sign out everywhere. You will return to the sign-in
                page.
              </p>
              <div>
                <button
                  className="button security-danger-button"
                  disabled={pendingAction !== null}
                  onClick={() => void revokeEverySession()}
                  ref={revokeEverywhereConfirmRef}
                  type="button"
                >
                  {pendingAction === "everywhere"
                    ? "Signing out..."
                    : "Confirm sign out"}
                </button>
                <button
                  className="security-text-button"
                  disabled={pendingAction !== null}
                  onClick={closeConfirmation}
                  type="button"
                >
                  Cancel
                </button>
              </div>
            </div>
          ) : (
            <button
              className="button security-danger-button"
              disabled={pendingAction !== null}
              onClick={() => {
                confirmationTriggerRef.current =
                  document.activeElement instanceof HTMLButtonElement
                    ? document.activeElement
                    : null;
                setConfirmSessionToken(null);
                setConfirmEverywhere(true);
              }}
              type="button"
            >
              Sign out everywhere
            </button>
          )}
        </article>

        <article className="security-panel security-danger-panel">
          <span className="security-panel-label">Permanent account action</span>
          <h3>Delete your Nodezuno account.</h3>
          <p>
            This permanently removes your Nodezuno sign-in, linked wallet
            identities, and active sessions. Account-linked website enquiries
            are deleted too.
          </p>
          <small>
            Existing review orders and payment records are not cancelled or
            erased. They may be retained for delivery, disputes, abuse
            prevention, or legal and accounting needs. Saved private order links
            may remain usable. Confirm account deletion with a wallet
            sign-in from the last 15 minutes.
          </small>
          {confirmDeleteAccount ? (
            <form
              className="security-password-form security-delete-form"
              onSubmit={(event) => void deleteAccount(event)}
            >
              <label>
                <span>Type DELETE to confirm</span>
                <input
                  autoComplete="off"
                  disabled={pendingAction !== null}
                  onChange={(event) =>
                    setDeleteConfirmation(event.target.value)
                  }
                  ref={deleteConfirmationRef}
                  required
                  value={deleteConfirmation}
                />
              </label>
              <div className="security-inline-actions">
                <button
                  className="button security-danger-button"
                  disabled={
                    pendingAction !== null ||
                    deleteConfirmation !== "DELETE"
                  }
                  type="submit"
                >
                  {pendingAction === "delete-account"
                    ? "Deleting account..."
                    : "Permanently delete account"}
                </button>
                <button
                  className="security-text-button"
                  disabled={pendingAction !== null}
                  onClick={closeConfirmation}
                  type="button"
                >
                  Cancel
                </button>
              </div>
            </form>
          ) : (
            <button
              className="button security-danger-button"
              disabled={pendingAction !== null}
              onClick={() => {
                confirmationTriggerRef.current =
                  document.activeElement instanceof HTMLButtonElement
                    ? document.activeElement
                    : null;
                setDeleteConfirmation("");
                setConfirmDeleteAccount(true);
                setConfirmEverywhere(false);
                setConfirmSessionToken(null);
              }}
              type="button"
            >
              Continue to account deletion
            </button>
          )}
        </article>
      </div>
    </section>
  );
}

function SecurityHeading({
  authMethod,
  identifier,
}: {
  authMethod: AuthMethod;
  identifier: string;
}) {
  return (
    <div className="account-security-heading">
      <div>
        <span className="section-kicker">Account security</span>
        <h2 id="account-security-title">Protect the account you build with.</h2>
      </div>
      <dl>
        <div>
          <dt>Identity</dt>
          <dd>{authMethodLabel(authMethod)}</dd>
        </div>
        <div>
          <dt>Signed in as</dt>
          <dd>{identifier}</dd>
        </div>
      </dl>
    </div>
  );
}

function ProviderGuidance({
  authMethod,
}: {
  authMethod: AuthMethod;
}) {
  if (authMethod === "evm" || authMethod === "solana") {
    return (
      <article className="security-panel">
        <span className="security-panel-label">Wallet identity</span>
        <h3>Your wallet signature is the credential.</h3>
        <p>
          Nodezuno sign-in never needs a seed phrase, token approval, gas, or a
          transaction. Keep the wallet recovery material offline and reject any
          request that asks for more than the sign-in message.
        </p>
        <small>
          Provider linking is not available in the review portal yet, so return
          with the same wallet.
        </small>
      </article>
    );
  }

  return (
    <article className="security-panel">
      <span className="security-panel-label">Hosted provider</span>
      <h3>Recovery stays with ChatGPT.</h3>
      <p>
        Review password, multifactor authentication, and recovery settings in
        the ChatGPT account that opened this Nodezuno session.
      </p>
    </article>
  );
}

function BackupCodeList({ codes }: { codes: string[] }) {
  return (
    <div className="security-factor-recovery" role="status">
      <strong>Save these one-use backup codes.</strong>
      <p>They are displayed only during setup or replacement.</p>
      <ul className="security-factor-codes">
        {codes.map((code) => (
          <li key={code}>
            <code>{code}</code>
          </li>
        ))}
      </ul>
    </div>
  );
}

function SessionRow({
  confirmRef,
  confirmationOpen = false,
  current = false,
  disabled = false,
  onCancel,
  onConfirm,
  onRequestConfirmation,
  pending = false,
  session,
}: {
  confirmRef?: RefObject<HTMLButtonElement | null>;
  confirmationOpen?: boolean;
  current?: boolean;
  disabled?: boolean;
  onCancel?: () => void;
  onConfirm?: () => void;
  onRequestConfirmation?: () => void;
  pending?: boolean;
  session: StoredSession;
}) {
  const sessionLabel = describeUserAgent(session.userAgent);
  return (
    <article
      className={`security-session-row${current ? " security-current-session" : ""}`}
      role={current ? undefined : "listitem"}
    >
      <div className="security-session-icon" aria-hidden="true">
        {current ? "●" : "○"}
      </div>
      <div className="security-session-main">
        <div>
          <strong>{sessionLabel}</strong>
          {current ? <span>This session</span> : null}
        </div>
        <dl>
          <div>
            <dt>Started</dt>
            <dd>{formatDate(session.createdAt)}</dd>
          </div>
          <div>
            <dt>Last refreshed</dt>
            <dd>{formatDate(session.updatedAt)}</dd>
          </div>
          <div>
            <dt>Expires</dt>
            <dd>{formatDate(session.expiresAt)}</dd>
          </div>
          <div>
            <dt>Network</dt>
            <dd>{session.ipAddress?.trim() || "Unavailable"}</dd>
          </div>
        </dl>
      </div>
      {!current && onRequestConfirmation ? (
        <div className="security-session-control">
          {confirmationOpen ? (
            <div className="security-session-confirm" role="group">
              <span>Sign out this session?</span>
              <div>
                <button
                  className="security-danger-link"
                  disabled={pending || disabled}
                  onClick={onConfirm}
                  ref={confirmRef}
                  type="button"
                >
                  {pending ? "Signing out..." : "Confirm"}
                </button>
                <button
                  className="security-text-button"
                  disabled={pending || disabled}
                  onClick={onCancel}
                  type="button"
                >
                  Cancel
                </button>
              </div>
            </div>
          ) : (
            <button
              className="security-text-button"
              disabled={disabled}
              onClick={onRequestConfirmation}
              type="button"
            >
              Sign out
            </button>
          )}
        </div>
      ) : null}
    </article>
  );
}

function authMethodLabel(authMethod: AuthMethod): string {
  const labels: Record<AuthMethod, string> = {
    chatgpt: "ChatGPT hosted identity",
    evm: "EVM wallet",
    solana: "Solana wallet",
  };
  return labels[authMethod];
}

function describeUserAgent(userAgent?: string | null): string {
  if (!userAgent?.trim()) return "Unknown browser";
  const browser = /Edg\//.test(userAgent)
    ? "Edge"
    : /Chrome\//.test(userAgent) && !/Chromium\//.test(userAgent)
      ? "Chrome"
      : /Firefox\//.test(userAgent)
        ? "Firefox"
        : /Safari\//.test(userAgent) && /Version\//.test(userAgent)
          ? "Safari"
          : "Browser";
  const platform = /iPhone/.test(userAgent)
    ? "iPhone"
    : /iPad/.test(userAgent)
      ? "iPad"
      : /Android/.test(userAgent)
        ? "Android"
        : /Macintosh|Mac OS X/.test(userAgent)
          ? "macOS"
          : /Windows/.test(userAgent)
            ? "Windows"
            : /Linux/.test(userAgent)
              ? "Linux"
              : null;
  return platform ? `${browser} on ${platform}` : browser;
}

function formatDate(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "Unavailable";
  return new Intl.DateTimeFormat("en", {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(date);
}

function isCurrentSession(
  session: StoredSession,
  current: StoredSession | null,
): boolean {
  if (!current) return false;
  return session.id === current.id || session.token === current.token;
}

function sortSessions(sessions: StoredSession[]): StoredSession[] {
  return [...sessions].sort(
    (left, right) =>
      new Date(right.updatedAt).getTime() -
      new Date(left.updatedAt).getTime(),
  );
}

async function authFetch(
  path: string,
  init?: RequestInit,
): Promise<Response> {
  const controller = new AbortController();
  const timeout = window.setTimeout(
    () => controller.abort(),
    requestTimeoutMs,
  );
  try {
    return await fetch(path, {
      ...init,
      cache: "no-store",
      credentials: "same-origin",
      headers: {
        Accept: "application/json",
        ...init?.headers,
      },
      signal: controller.signal,
    });
  } catch (error) {
    if (controller.signal.aborted) {
      throw new Error(
        "The security request timed out. Check your connection and try again.",
      );
    }
    if (error instanceof TypeError) {
      throw new Error(
        "Nodezuno could not be reached. Check your connection and try again.",
        { cause: error },
      );
    }
    throw error;
  } finally {
    window.clearTimeout(timeout);
  }
}

async function postAuth(
  path: string,
  body: Record<string, unknown>,
  fallback: string,
): Promise<unknown> {
  const response = await authFetch(path, {
    body: JSON.stringify(body),
    headers: { "Content-Type": "application/json" },
    method: "POST",
  });
  return readResponse(response, fallback);
}

async function readResponse<T>(
  response: Response,
  fallback: string,
): Promise<T> {
  let payload: unknown = null;
  try {
    payload = await response.json();
  } catch {
    payload = null;
  }
  if (!response.ok) {
    throw new AuthRequestError(
      response.status,
      problemMessage(payload, fallback),
      problemCode(payload),
    );
  }
  return payload as T;
}

class AuthRequestError extends Error {
  code: string | null;
  status: number;

  constructor(status: number, message: string, code: string | null = null) {
    super(message);
    this.name = "AuthRequestError";
    this.status = status;
    this.code = code;
  }
}

function problemCode(payload: unknown): string | null {
  if (!payload || typeof payload !== "object") return null;
  const value = (payload as Record<string, unknown>).code;
  return typeof value === "string" ? value : null;
}

function problemMessage(payload: unknown, fallback: string): string {
  if (!payload || typeof payload !== "object") return fallback;
  const candidate = payload as Record<string, unknown>;
  for (const key of ["message", "detail", "title", "error"]) {
    const value = candidate[key];
    if (typeof value === "string" && value.trim()) return value.trim();
  }
  return fallback;
}

function accountDeletionErrorMessage(error: unknown): string {
  if (error instanceof AuthRequestError && error.code === "SESSION_EXPIRED") {
    return "For your security, sign in again and retry account deletion.";
  }
  return errorMessage(error, "We could not delete this account.");
}

function errorMessage(error: unknown, fallback: string): string {
  return error instanceof Error && error.message.trim()
    ? error.message
    : fallback;
}

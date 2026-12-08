import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";
import { createNodezunoAuth } from "../lib/server/auth.ts";

const localOrigin = "http://localhost:3000";
const authSecret =
  "account-security-runtime-secret-with-more-than-32-characters";
const originalPassword = "correct horse battery staple";
const replacementPassword = "different horse battery staple";

test("account security endpoints manage real sessions and passwords", async () => {
  const database = await createMigratedD1();
  const previousEnvironment = {
    NODEZUNO_RUNTIME: process.env.NODEZUNO_RUNTIME,
    NODEZUNO_LOCAL_PREVIEW: process.env.NODEZUNO_LOCAL_PREVIEW,
    BETTER_AUTH_SECRET: process.env.BETTER_AUTH_SECRET,
    BETTER_AUTH_URL: process.env.BETTER_AUTH_URL,
    GOOGLE_CLIENT_ID: process.env.GOOGLE_CLIENT_ID,
    GOOGLE_CLIENT_SECRET: process.env.GOOGLE_CLIENT_SECRET,
    ZOHO_SMTP_PASSWORD: process.env.ZOHO_SMTP_PASSWORD,
    ZOHO_SMTP_HOST: process.env.ZOHO_SMTP_HOST,
  };

  try {
    process.env.NODEZUNO_RUNTIME = "container";
    process.env.NODEZUNO_LOCAL_PREVIEW = "true";
    process.env.BETTER_AUTH_SECRET = authSecret;
    process.env.BETTER_AUTH_URL = localOrigin;
    delete process.env.GOOGLE_CLIENT_ID;
    delete process.env.GOOGLE_CLIENT_SECRET;
    delete process.env.ZOHO_SMTP_PASSWORD;
    delete process.env.ZOHO_SMTP_HOST;

    const auth = await createNodezunoAuth(
      new Request(`${localOrigin}/api/auth/get-session`),
      database,
    );
    const first = await authRequest(auth, "/sign-up/email", {
      body: {
        callbackURL: "/account",
        email: "security@example.com",
        name: "Security Tester",
        password: originalPassword,
      },
      userAgent: "First browser",
    });
    assert.equal(first.response.status, 200);
    const firstCookie = requestCookie(first.cookie);

    const second = await authRequest(auth, "/sign-in/email", {
      body: {
        callbackURL: "/account",
        email: "security@example.com",
        password: originalPassword,
      },
      userAgent: "Second browser",
    });
    assert.equal(second.response.status, 200);
    const secondCookie = requestCookie(second.cookie);

    const current = await authRequest(auth, "/get-session", {
      cookie: secondCookie,
      method: "GET",
      userAgent: "Second browser",
    });
    assert.equal(current.response.status, 200);
    assert.equal(current.payload.user.email, "security@example.com");
    assert.equal(current.payload.session.userAgent, "Second browser");

    const listed = await authRequest(auth, "/list-sessions", {
      cookie: secondCookie,
      method: "GET",
      userAgent: "Second browser",
    });
    assert.equal(listed.response.status, 200);
    assert.equal(listed.payload.length, 2);
    assert.ok(
      listed.payload.some(
        (session) => session.id === current.payload.session.id,
      ),
    );
    const firstSession = listed.payload.find(
      (session) => session.id !== current.payload.session.id,
    );
    assert.ok(firstSession?.token);

    const revoked = await authRequest(auth, "/revoke-session", {
      body: { token: firstSession.token },
      cookie: secondCookie,
      userAgent: "Second browser",
    });
    assert.equal(revoked.response.status, 200);
    assert.deepEqual(revoked.payload, { status: true });
    assert.equal(
      (
        await authRequest(auth, "/get-session", {
          cookie: firstCookie,
          method: "GET",
          userAgent: "First browser",
        })
      ).payload,
      null,
    );

    const wrongPassword = await authRequest(auth, "/change-password", {
      body: {
        currentPassword: "a password that is not correct",
        newPassword: replacementPassword,
        revokeOtherSessions: true,
      },
      cookie: secondCookie,
      userAgent: "Second browser",
    });
    assert.equal(wrongPassword.response.status, 400);
    assert.equal(wrongPassword.payload.code, "INVALID_PASSWORD");

    const changed = await authRequest(auth, "/change-password", {
      body: {
        currentPassword: originalPassword,
        newPassword: replacementPassword,
        revokeOtherSessions: true,
      },
      cookie: secondCookie,
      userAgent: "Second browser",
    });
    assert.equal(changed.response.status, 200);
    assert.equal(typeof changed.payload.token, "string");
    assert.match(changed.cookie, /nodezuno\.session_token=/);
    const changedCookie = requestCookie(changed.cookie);
    assert.equal(
      (
        await authRequest(auth, "/get-session", {
          cookie: secondCookie,
          method: "GET",
          userAgent: "Second browser",
        })
      ).payload,
      null,
    );
    assert.equal(
      (
        await authRequest(auth, "/list-sessions", {
          cookie: changedCookie,
          method: "GET",
          userAgent: "Second browser",
        })
      ).payload.length,
      1,
    );

    const oldPasswordLogin = await authRequest(auth, "/sign-in/email", {
      body: {
        callbackURL: "/account",
        email: "security@example.com",
        password: originalPassword,
      },
      userAgent: "Third browser",
    });
    assert.equal(oldPasswordLogin.response.status, 401);

    const third = await authRequest(auth, "/sign-in/email", {
      body: {
        callbackURL: "/account",
        email: "security@example.com",
        password: replacementPassword,
      },
      userAgent: "Third browser",
    });
    assert.equal(third.response.status, 200);
    const thirdCookie = requestCookie(third.cookie);

    const revokedOthers = await authRequest(
      auth,
      "/revoke-other-sessions",
      {
        body: {},
        cookie: changedCookie,
        userAgent: "Second browser",
      },
    );
    assert.equal(revokedOthers.response.status, 200);
    assert.deepEqual(revokedOthers.payload, { status: true });
    assert.equal(
      (
        await authRequest(auth, "/get-session", {
          cookie: thirdCookie,
          method: "GET",
          userAgent: "Third browser",
        })
      ).payload,
      null,
    );
    assert.notEqual(
      (
        await authRequest(auth, "/get-session", {
          cookie: changedCookie,
          method: "GET",
          userAgent: "Second browser",
        })
      ).payload,
      null,
    );

    const finalSession = await authRequest(auth, "/sign-in/email", {
      body: {
        callbackURL: "/account",
        email: "security@example.com",
        password: replacementPassword,
      },
      userAgent: "Final browser",
    });
    assert.equal(finalSession.response.status, 200);
    const finalCookie = requestCookie(finalSession.cookie);
    const revokedEverywhere = await authRequest(auth, "/revoke-sessions", {
      body: {},
      cookie: finalCookie,
      userAgent: "Final browser",
    });
    assert.equal(revokedEverywhere.response.status, 200);
    assert.deepEqual(revokedEverywhere.payload, { status: true });

    const clearedCookie = await authRequest(auth, "/sign-out", {
      body: {},
      cookie: finalCookie,
      userAgent: "Final browser",
    });
    assert.equal(clearedCookie.response.status, 200);
    assert.equal(clearedCookie.payload.success, true);
    assert.match(clearedCookie.cookie, /nodezuno\.session_token=/);
    assert.match(clearedCookie.cookie, /Max-Age=0/i);
    for (const cookie of [changedCookie, finalCookie]) {
      assert.equal(
        (
          await authRequest(auth, "/get-session", {
            cookie,
            method: "GET",
            userAgent: "Final browser",
          })
        ).payload,
        null,
      );
    }
  } finally {
    for (const [name, value] of Object.entries(previousEnvironment)) {
      if (value === undefined) delete process.env[name];
      else process.env[name] = value;
    }
  }
});

test("authenticator enrollment is verified and password sign-ins require the second factor", async () => {
  const database = await createMigratedD1();
  const names = ["NODEZUNO_RUNTIME", "NODEZUNO_LOCAL_PREVIEW", "BETTER_AUTH_SECRET", "BETTER_AUTH_URL", "GOOGLE_CLIENT_ID", "GOOGLE_CLIENT_SECRET", "ZOHO_SMTP_PASSWORD", "ZOHO_SMTP_HOST"];
  const previous = Object.fromEntries(names.map((name) => [name, process.env[name]]));
  try {
    process.env.NODEZUNO_RUNTIME = "container";
    process.env.NODEZUNO_LOCAL_PREVIEW = "true";
    process.env.BETTER_AUTH_SECRET = authSecret;
    process.env.BETTER_AUTH_URL = localOrigin;
    for (const name of ["GOOGLE_CLIENT_ID", "GOOGLE_CLIENT_SECRET", "ZOHO_SMTP_PASSWORD", "ZOHO_SMTP_HOST"]) delete process.env[name];
    const auth = await createNodezunoAuth(new Request(`${localOrigin}/api/auth/get-session`), database);
    const signup = await authRequest(auth, "/sign-up/email", { body: { email: "mfa@example.com", name: "MFA Tester", password: originalPassword } });
    assert.equal(signup.response.status, 200);
    let cookie = requestCookie(signup.cookie);

    const enrolled = await authRequest(auth, "/two-factor/enable", { body: { method: "totp", password: originalPassword }, cookie });
    assert.equal(enrolled.response.status, 200);
    assert.match(enrolled.payload.totpURI, /^otpauth:\/\/totp\//);
    assert.ok(enrolled.payload.backupCodes.length >= 8);
    const secret = new URL(enrolled.payload.totpURI).searchParams.get("secret");
    assert.ok(secret);
    const rawSecret = decodeBase32Secret(secret);
    const setupCode = (await auth.api.generateTOTP({ body: { secret: rawSecret } })).code;
    assert.match(setupCode, /^\d{6}$/);
    const confirmed = await authRequest(auth, "/two-factor/verify-totp", { body: { code: setupCode, trustDevice: false }, cookie });
    assert.equal(confirmed.response.status, 200, JSON.stringify(confirmed.payload));
    cookie = requestCookie(confirmed.cookie) || cookie;
    assert.equal((await authRequest(auth, "/get-session", { cookie, method: "GET" })).payload.user.twoFactorEnabled, true);

    await authRequest(auth, "/sign-out", { cookie });
    const challenge = await authRequest(auth, "/sign-in/email", { body: { email: "mfa@example.com", password: originalPassword } });
    assert.equal(challenge.response.status, 200);
    assert.equal(challenge.payload.twoFactorRedirect, true);
    const pendingCookie = requestCookie(challenge.cookie);
    assert.ok(pendingCookie);
    const signInCode = (await auth.api.generateTOTP({ body: { secret: rawSecret } })).code;
    const verified = await authRequest(auth, "/two-factor/verify-totp", { body: { code: signInCode, trustDevice: false }, cookie: pendingCookie });
    assert.equal(verified.response.status, 200, JSON.stringify(verified.payload));
    cookie = requestCookie(verified.cookie);
    assert.equal((await authRequest(auth, "/get-session", { cookie, method: "GET" })).payload.user.twoFactorEnabled, true);
    await authRequest(auth, "/sign-out", { cookie });
    const recoveryChallenge = await authRequest(auth, "/sign-in/email", { body: { email: "mfa@example.com", password: originalPassword } });
    const recoveryCookie = requestCookie(recoveryChallenge.cookie);
    const recoveryCode = enrolled.payload.backupCodes[0];
    const recovered = await authRequest(auth, "/two-factor/verify-backup-code", { body: { code: recoveryCode, trustDevice: false }, cookie: recoveryCookie });
    assert.equal(recovered.response.status, 200);
    await authRequest(auth, "/sign-out", { cookie: requestCookie(recovered.cookie) });
    const replayChallenge = await authRequest(auth, "/sign-in/email", { body: { email: "mfa@example.com", password: originalPassword } });
    const replay = await authRequest(auth, "/two-factor/verify-backup-code", { body: { code: recoveryCode, trustDevice: false }, cookie: requestCookie(replayChallenge.cookie) });
    assert.equal(replay.response.status, 401);
    assert.equal(replay.payload.code, "INVALID_BACKUP_CODE");
  } finally {
    for (const [name, value] of Object.entries(previous)) {
      if (value === undefined) delete process.env[name];
      else process.env[name] = value;
    }
  }
});

test("account deletion requires the account password and removes linked data", async () => {
  const database = await createMigratedD1();
  const names = [
    "NODEZUNO_RUNTIME",
    "NODEZUNO_LOCAL_PREVIEW",
    "BETTER_AUTH_SECRET",
    "BETTER_AUTH_URL",
    "GOOGLE_CLIENT_ID",
    "GOOGLE_CLIENT_SECRET",
    "ZOHO_SMTP_PASSWORD",
    "ZOHO_SMTP_HOST",
  ];
  const previousEnvironment = Object.fromEntries(
    names.map((name) => [name, process.env[name]]),
  );

  try {
    process.env.NODEZUNO_RUNTIME = "container";
    process.env.NODEZUNO_LOCAL_PREVIEW = "true";
    process.env.BETTER_AUTH_SECRET = authSecret;
    process.env.BETTER_AUTH_URL = localOrigin;
    for (const name of [
      "GOOGLE_CLIENT_ID",
      "GOOGLE_CLIENT_SECRET",
      "ZOHO_SMTP_PASSWORD",
      "ZOHO_SMTP_HOST",
    ]) {
      delete process.env[name];
    }

    const auth = await createNodezunoAuth(
      new Request(`${localOrigin}/api/auth/get-session`),
      database,
    );
    const created = await authRequest(auth, "/sign-up/email", {
      body: {
        callbackURL: "/account",
        email: "delete-me@example.com",
        name: "Delete Me",
        password: originalPassword,
      },
    });
    assert.equal(created.response.status, 200);
    const cookie = requestCookie(created.cookie);
    const session = await authRequest(auth, "/get-session", {
      cookie,
      method: "GET",
    });
    const userId = session.payload.user.id;

    await database.prepare(
      `INSERT INTO submissions
        (id, kind, status, name, email, email_hash, company, team_type,
         message, source_path, metadata_json, consent_version, consented_at,
         submitted_by_account_id, submitted_by_email, idempotency_key,
         request_hash, ip_hash, user_agent_hash, created_at, updated_at, expires_at)
       VALUES (?, 'sales', 'received', ?, ?, ?, ?, ?, ?, ?, '{}', 'test-v1',
         ?, ?, ?, ?, ?, ?, NULL, ?, ?, ?)`,
    ).bind(
      "submission-account-delete",
      "Delete Me",
      "delete-me@example.com",
      "email-hash",
      "Example Co",
      "protocol team",
      "Please contact me",
      "/company/contact",
      Date.now(),
      userId,
      "delete-me@example.com",
      "idempotency-key",
      "request-hash",
      "ip-hash",
      Date.now(),
      Date.now(),
      Date.now() + 60_000,
    ).run();
    await database.prepare(
      `INSERT INTO notification_outbox
        (id, topic, entity_id, state, attempts, payload_json, available_at,
         created_at, updated_at)
       VALUES (?, 'submission.received', ?, 'pending', 0, '{}', ?, ?, ?)`,
    ).bind(
      "submission-outbox-account-delete",
      "submission-account-delete",
      Date.now(),
      Date.now(),
      Date.now(),
    ).run();
    await database.prepare(
      `INSERT INTO developer_workspaces
        (id, slug, name, status, created_at, updated_at)
       VALUES (?, ?, ?, 'active', ?, ?)`,
    ).bind(
      "workspace-account-delete",
      "workspace-account-delete",
      "Temporary workspace",
      Date.now(),
      Date.now(),
    ).run();
    await database.prepare(
      `INSERT INTO developer_audit_events
        (id, workspace_id, actor_email, api_key_id, action, entity_type,
         entity_id, detail_json, created_at, actor_account_id)
       VALUES (?, ?, ?, NULL, ?, ?, ?, '{}', ?, ?)`,
    ).bind(
      "audit-account-delete",
      "workspace-account-delete",
      "delete-me@example.com",
      "test.action",
      "test",
      "test-entity",
      Date.now(),
      userId,
    ).run();
    const projectId = "a1111111-1111-4111-8111-111111111111";
    const engagementId = "b2222222-2222-4222-8222-222222222222";
    const findingId = "c3333333-3333-4333-8333-333333333333";
    const retainedAt = Date.now();
    await database.prepare(`INSERT INTO auth_users (id, name, email, email_verified, created_at, updated_at)
      VALUES ('deletion-successor', 'Deletion successor', 'successor@example.test', 1, ?, ?)`).bind(retainedAt, retainedAt).run();
    await database.prepare(`INSERT INTO security_organizations (id, name, kind, created_by_account_id, created_at, updated_at)
      VALUES ('org-account-delete', 'Deletion workspace', 'shared', ?, ?, ?)`).bind(userId, retainedAt, retainedAt).run();
    await database.prepare(`INSERT INTO security_organization_members (organization_id, account_id, role, joined_at)
      VALUES ('org-account-delete', ?, 'owner', ?)`).bind(userId, retainedAt).run();
    await database.prepare(`INSERT INTO security_organization_members (organization_id, account_id, role, joined_at)
      VALUES ('org-account-delete', 'deletion-successor', 'admin', ?)`).bind(retainedAt + 1).run();
    await database.prepare(`INSERT INTO security_organization_events (id, organization_id, actor_account_id, event_type, detail_json, created_at)
      VALUES ('org-event-account-delete', 'org-account-delete', ?, 'organization.created', '{}', ?)`).bind(userId, retainedAt).run();
    await database.prepare(`INSERT INTO security_watchlists
      (id, owner_account_id, label, network, target_type, target_value, notes,
       idempotency_key, request_hash, created_at)
      VALUES ('d4444444-4444-4444-8444-444444444444', ?, 'Delete me', 'Ethereum',
       'address', '0x1111111111111111111111111111111111111111', '', ?, ?, ?)`)
      .bind(userId, "delete-watchlist-idempotency-key", "f".repeat(64), retainedAt).run();
    await database.prepare(`INSERT INTO security_projects
      (id, owner_account_id, organization_id, name, summary, idempotency_key, request_hash, created_at, updated_at)
      VALUES (?, ?, 'org-account-delete', 'Deletion retention project', 'Contract record retained after account deletion', ?, ?, ?, ?)`)
      .bind(projectId, userId, "delete-account-project-key", "a".repeat(64), retainedAt, retainedAt).run();
    await database.prepare(`INSERT INTO security_engagements
      (id, project_id, created_by_account_id, service_area, ecosystem, scope_text, status,
       authorization_state, authorization_statement, authorization_attested_at,
       quote_json, quote_hash, quote_version, quote_expires_at, accepted_at,
       accepted_by_account_id, idempotency_key, request_hash, created_at, updated_at)
      VALUES (?, ?, ?, 'smart_contract', 'Ethereum',
       'Retained accepted engagement scope for account deletion privacy regression coverage.',
       'accepted', 'customer_attested', 'Customer attests authorized request; testing waits for review.', ?,
       '{}', ?, 1, ?, ?, ?, ?, ?, ?, ?)`)
      .bind(engagementId, projectId, userId, retainedAt, "b".repeat(64), retainedAt + 86_400_000,
        retainedAt, userId, "delete-account-engagement-key", "c".repeat(64), retainedAt, retainedAt).run();
    await database.prepare(`INSERT INTO security_engagement_events
      (id, engagement_id, event_type, actor_account_hash, detail_json, created_at)
      VALUES ('engagement-event-delete', ?, 'quote.accepted', ?, '{}', ?)`)
      .bind(engagementId, "e".repeat(64), retainedAt).run();
    await database.prepare(`INSERT INTO security_findings
      (id, engagement_id, finding_code, title, category, severity, confidence, summary,
       impact, recommendation, severity_rationale, state, created_by, confirmed_by,
       evidence_reference, risk_accepted_by_account_id, risk_accepted_at, confirmed_at,
       created_at, updated_at)
      VALUES (?, ?, 'F-DELETE', 'Retained accepted risk record', 'access_control', 'medium', 'high',
       'Retained finding summary with enough text to satisfy the required minimum length.',
       'Impact record retained for the accepted historical engagement after account deletion.',
       'Recommendation record retained for the accepted historical engagement after account deletion.',
       'Severity rationale retained with the accepted risk record for audit purposes.', 'accepted_risk',
       'reviewer@example.com', 'reviewer@example.com', 'retained-evidence-reference-0001', ?, ?, ?, ?, ?)`)
      .bind(findingId, engagementId, userId, retainedAt, retainedAt, retainedAt, retainedAt).run();
    await database.prepare(`INSERT INTO security_finding_events
      (id, finding_id, event_type, actor_account_hash, actor_email, detail_json, created_at)
      VALUES ('finding-event-delete', ?, 'finding.risk_accepted', ?, 'customer', '{}', ?)`)
      .bind(findingId, "d".repeat(64), retainedAt).run();

    const wrongPassword = await authRequest(auth, "/delete-user", {
      body: { password: "wrong password" },
      cookie,
    });
    assert.equal(wrongPassword.response.status, 400);
    assert.equal(wrongPassword.payload.code, "INVALID_PASSWORD");
    assert.ok(await database.prepare(
      "SELECT id FROM auth_users WHERE id = ?",
    ).bind(userId).first());

    const deleted = await authRequest(auth, "/delete-user", {
      body: { password: originalPassword },
      cookie,
    });
    assert.equal(deleted.response.status, 200);
    assert.equal(deleted.payload.success, true);
    assert.equal(deleted.payload.message, "User deleted");
    assert.match(deleted.cookie, /Max-Age=0/i);
    assert.equal(await database.prepare(
      "SELECT id FROM auth_users WHERE id = ?",
    ).bind(userId).first(), null);
    assert.equal(await database.prepare(
      "SELECT id FROM auth_sessions WHERE user_id = ?",
    ).bind(userId).first(), null);
    assert.equal(await database.prepare(
      "SELECT id FROM submissions WHERE id = ?",
    ).bind("submission-account-delete").first(), null);
    assert.equal(await database.prepare(
      "SELECT id FROM security_watchlists WHERE owner_account_id = ?",
    ).bind(userId).first(), null);
    assert.equal((await database.prepare("SELECT role FROM security_organization_members WHERE organization_id = 'org-account-delete' AND account_id = 'deletion-successor'").first()).role, "owner");
    assert.equal((await database.prepare("SELECT actor_account_id FROM security_organization_events WHERE id = 'org-event-account-delete'").first()).actor_account_id, null);
    assert.equal((await database.prepare("SELECT COUNT(*) AS count FROM security_organization_events WHERE organization_id = 'org-account-delete' AND event_type = 'organization.owner_transferred'").first()).count, 1);
    assert.equal(await database.prepare(
      "SELECT id FROM notification_outbox WHERE id = ?",
    ).bind("submission-outbox-account-delete").first(), null);
    const auditRecord = await database.prepare(
      "SELECT actor_account_id, actor_email FROM developer_audit_events WHERE id = ?",
    ).bind("audit-account-delete").first();
    assert.equal(auditRecord.actor_account_id, null);
    assert.equal(auditRecord.actor_email, null);
    const retainedProject = await database.prepare("SELECT owner_account_id FROM security_projects WHERE id = ?").bind(projectId).first();
    assert.equal(retainedProject.owner_account_id, `deleted:${projectId}`);
    const retainedEngagement = await database.prepare(`SELECT created_by_account_id, accepted_by_account_id
      FROM security_engagements WHERE id = ?`).bind(engagementId).first();
    assert.equal(retainedEngagement.created_by_account_id, `deleted:${projectId}`);
    assert.equal(retainedEngagement.accepted_by_account_id, `deleted:${projectId}`);
    const retainedEngagementEvent = await database.prepare(`SELECT actor_account_hash FROM security_engagement_events WHERE id = 'engagement-event-delete'`).first();
    assert.equal(retainedEngagementEvent.actor_account_hash, "e".repeat(64));
    const retainedRisk = await database.prepare(`SELECT risk_accepted_by_account_id, state
      FROM security_findings WHERE id = ?`).bind(findingId).first();
    assert.equal(retainedRisk.risk_accepted_by_account_id, `deleted:${projectId}`);
    assert.equal(retainedRisk.state, "accepted_risk");
    const retainedDecision = await database.prepare(`SELECT actor_account_hash FROM security_finding_events WHERE id = 'finding-event-delete'`).first();
    assert.equal(retainedDecision.actor_account_hash, "d".repeat(64));
    assert.equal(
      (await authRequest(auth, "/get-session", {
        cookie,
        method: "GET",
      })).payload,
      null,
    );
  } finally {
    for (const [name, value] of Object.entries(previousEnvironment)) {
      if (value === undefined) delete process.env[name];
      else process.env[name] = value;
    }
  }
});

async function authRequest(
  auth,
  pathname,
  {
    body,
    cookie,
    method = "POST",
    userAgent = "Nodezuno security test",
  },
) {
  const headers = new Headers({
    Accept: "application/json",
    "cf-connecting-ip": "203.0.113.12",
    Origin: localOrigin,
    "User-Agent": userAgent,
  });
  if (body !== undefined) {
    headers.set("Content-Type", "application/json");
  }
  if (cookie) headers.set("Cookie", cookie);
  const response = await auth.handler(
    new Request(`${localOrigin}/api/auth${pathname}`, {
      body: body === undefined ? undefined : JSON.stringify(body),
      headers,
      method,
    }),
  );
  let payload = null;
  try {
    payload = await response.clone().json();
  } catch {
    payload = null;
  }
  return {
    cookie: response.headers.getSetCookie().join(", "),
    payload,
    response,
  };
}

function requestCookie(setCookie) {
  return setCookie
    .split(/,\s*(?=[^;,]+=)/)
    .map((cookie) => cookie.split(";", 1)[0])
    .join("; ");
}

function decodeBase32Secret(value) {
  const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
  const output = [];
  let buffer = 0;
  let bits = 0;
  for (const character of value.toUpperCase().replace(/=+$/, "")) {
    const digit = alphabet.indexOf(character);
    if (digit < 0) throw new Error("The authenticator URI contains an invalid Base32 secret.");
    buffer = (buffer << 5) | digit;
    bits += 5;
    if (bits >= 8) {
      bits -= 8;
      output.push((buffer >> bits) & 255);
    }
  }
  return new TextDecoder().decode(Uint8Array.from(output));
}

async function createMigratedD1() {
  const sqlite = new DatabaseSync(":memory:");
  sqlite.exec("PRAGMA foreign_keys = ON");
  const migrationDirectory = path.resolve("drizzle");
  const migrationFiles = (await readdir(migrationDirectory))
    .filter((file) => /^\d+.*\.sql$/.test(file))
    .sort();
  for (const file of migrationFiles) {
    const source = await readFile(
      path.join(migrationDirectory, file),
      "utf8",
    );
    for (const statement of source.split("--> statement-breakpoint")) {
      const sql = statement.trim();
      if (sql) sqlite.exec(sql);
    }
  }
  assert.deepEqual(sqlite.prepare("PRAGMA foreign_key_check").all(), []);
  return new MemoryD1Database(sqlite);
}

class MemoryD1Database {
  constructor(database) {
    this.database = database;
  }

  prepare(sql) {
    return new MemoryD1Statement(this.database, sql);
  }

  async batch(statements) {
    this.database.exec("BEGIN IMMEDIATE");
    try {
      const results = [];
      for (const statement of statements) {
        results.push(await statement.run());
      }
      this.database.exec("COMMIT");
      return results;
    } catch (error) {
      this.database.exec("ROLLBACK");
      throw error;
    }
  }
}

class MemoryD1Statement {
  constructor(database, sql, bindings = []) {
    this.database = database;
    this.sql = sql;
    this.bindings = bindings;
  }

  bind(...bindings) {
    return new MemoryD1Statement(
      this.database,
      this.sql,
      bindings.map(normalizeBinding),
    );
  }

  async first(column) {
    const row =
      this.database.prepare(this.sql).get(...this.bindings) ?? null;
    if (typeof column === "string") return row?.[column] ?? null;
    return row;
  }

  async all() {
    const results = this.database.prepare(this.sql).all(...this.bindings);
    return {
      meta: { changes: 0 },
      results,
      success: true,
    };
  }

  async raw() {
    const rows = this.database.prepare(this.sql).all(...this.bindings);
    return rows.map((row) => Object.values(row));
  }

  async run() {
    if (
      /^\s*(SELECT|PRAGMA|WITH)\b/i.test(this.sql) ||
      /\bRETURNING\b/i.test(this.sql)
    ) {
      const results = this.database.prepare(this.sql).all(...this.bindings);
      return {
        meta: { changes: results.length },
        results,
        success: true,
      };
    }
    const result = this.database.prepare(this.sql).run(...this.bindings);
    return {
      meta: {
        changes: Number(result.changes),
        last_row_id: Number(result.lastInsertRowid),
      },
      results: [],
      success: true,
    };
  }
}

function normalizeBinding(value) {
  if (typeof value === "boolean") return value ? 1 : 0;
  if (value instanceof Date) return value.getTime();
  if (value instanceof Uint8Array) return Buffer.from(value);
  return value;
}

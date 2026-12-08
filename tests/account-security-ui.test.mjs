import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

test("account page mounts provider-aware security for every identity", async () => {
  const source = await readFile("app/account/page.tsx", "utf8");
  assert.match(source, /<AccountSecurity/);
  assert.match(source, /authMethod=\{\s*user\.authMethod === "evm"/);
  assert.match(source, /betterAuthManaged=\{Boolean\(user\.accountId\)\}/);
  assert.match(source, /identitySignOutPath\("\/"\)/);
  assert.match(source, /href="\/account#security"/);
});

test("incident response workspace renders only recorded engagement milestones", async () => {
  const page = await readFile("app/account/page.tsx", "utf8");
  const workspace = await readFile("components/security-workspace.tsx", "utf8");
  assert.match(page, /getCustomerEngagement\(engagement\.id, user\.accountId!\)/);
  assert.match(workspace, /engagement\.serviceArea === "incident_response"/);
  assert.match(workspace, /This timeline shows recorded engagement milestones only/);
  assert.match(workspace, /It is not a live incident feed or response-time commitment/);
  assert.match(workspace, /engagement\.events\.map/);
});

test("security controls call supported Better Auth routes", async () => {
  const source = await readFile("components/account-security.tsx", "utf8");
  for (const route of [
    "/api/auth/get-session",
    "/api/auth/list-sessions",
    "/api/auth/revoke-session",
    "/api/auth/revoke-other-sessions",
    "/api/auth/revoke-sessions",
    "/api/auth/delete-user",
    "/api/auth/sign-out",
  ]) {
    assert.match(source, new RegExp(route.replaceAll("/", "\\/")));
  }
  assert.doesNotMatch(source, /authMethod === "email"|authMethod === "google"/);
  assert.match(source, /authMethod === "evm" \|\| authMethod === "solana"/);
  assert.match(source, /ChatGPT manages this session/);
  assert.match(source, /event\.key !== "Escape"/);
  assert.doesNotMatch(source, /change-password|current-password|new-password/);
  assert.match(source, /Type DELETE to confirm/);
  assert.match(source, /Existing review orders and payment records are not cancelled or\s+erased/);
  assert.match(source, /SESSION_EXPIRED/);
  assert.match(source, /window\.location\.replace\("\/account\/deleted"\)/);
  assert.doesNotMatch(source, /\u2014/);
});

test("wallet account security exposes local TOTP setup and recovery controls", async () => {
  const source = await readFile("components/account-security.tsx", "utf8");
  for (const route of [
    "/api/auth/two-factor/enable",
    "/api/auth/two-factor/verify-totp",
    "/api/auth/two-factor/generate-backup-codes",
    "/api/auth/two-factor/disable",
  ]) {
    assert.match(source, new RegExp(route.replaceAll("/", "\\/")));
  }
  assert.match(source, /Authenticator setup key/);
  assert.match(source, /Save these one-use backup codes/);
  assert.match(source, /trustDevice: false/);
  assert.match(source, /does not send verification codes/);
  assert.match(source, /Previous codes no longer work/);
});

test("retired newsletter tables are absent from the active application schema", async () => {
  const [schema, auth] = await Promise.all([
    readFile("db/schema.ts", "utf8"),
    readFile("lib/server/auth.ts", "utf8"),
  ]);
  assert.doesNotMatch(schema, /export const (?:notificationOutbox|newsletterSubscriptions)\s*=/);
  assert.doesNotMatch(schema, /newsletter\.confirmation|newsletter\.unsubscribe|providerMessageId/);
  assert.match(auth, /DELETE FROM notification_outbox[\s\S]*?SELECT id FROM submissions/);
});

test("account deletion confirmation page explains retained order records", async () => {
  const page = await readFile("app/account/deleted/page.tsx", "utf8");
  assert.match(page, /Your Nodezuno sign-in is removed/);
  assert.match(page, /Existing review orders and payment records may remain/);
  assert.match(page, /Account deletion does not cancel a\s+review or refund a payment/);
});

test("historical intake records are not exposed through admin operations", async () => {
  const [database, dashboard, adminRoutes] = await Promise.all([
    readFile("lib/server/database.ts", "utf8"),
    readFile("components/admin-dashboard.tsx", "utf8"),
    readFile("app/admin/page.tsx", "utf8"),
  ]);
  assert.doesNotMatch(database, /listAdminSubmissions|updateSubmissionStatus/);
  assert.doesNotMatch(dashboard, /submissions|submission/i);
  assert.doesNotMatch(adminRoutes, /listAdminSubmissions|initialSubmissions/);
});

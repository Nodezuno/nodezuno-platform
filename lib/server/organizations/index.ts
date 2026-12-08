import { getDatabase } from "../database-binding.ts";
import { privateHash, sha256Hex, stableStringify } from "../crypto.ts";
import { consumeRateLimit } from "../database.ts";
import { HttpProblem } from "../http.ts";

const keyPattern = /^[A-Za-z0-9._:-]{16,128}$/;
const tokenPattern = /^[A-Za-z0-9_-]{40,128}$/;
const inviteLifetimeMs = 7 * 24 * 60 * 60 * 1000;
export type OrganizationSummary = { id: string; name: string; kind: "personal" | "shared"; role: "owner" | "admin" | "member"; memberCount: number; createdAt: number; updatedAt: number };

function text(value: unknown, label: string) {
  if (typeof value !== "string") throw new HttpProblem(422, "validation_failed", `Enter ${label}.`);
  const result = value.trim();
  if (result.length < 2 || result.length > 160 || /[\u0000-\u001f\u007f]/.test(result)) {
    throw new HttpProblem(422, "validation_failed", `${label} must be 2 to 160 characters of plain text.`);
  }
  return result;
}

async function rateLimit(accountId: string, scope: string, limit: number) {
  await consumeRateLimit({ scope, subjectHash: await privateHash("organization-account", accountId), limit, windowMs: 24 * 60 * 60 * 1000 });
}

export async function listOrganizations(accountId: string): Promise<OrganizationSummary[]> {
  const db = await getDatabase();
  const result = await db.prepare(`SELECT o.id, o.name, o.kind, m.role,
      (SELECT COUNT(*) FROM security_organization_members all_members WHERE all_members.organization_id = o.id) AS memberCount,
      o.created_at AS createdAt, o.updated_at AS updatedAt
    FROM security_organization_members m JOIN security_organizations o ON o.id = m.organization_id
    WHERE m.account_id = ? ORDER BY o.kind, o.created_at`).bind(accountId).all<OrganizationSummary>();
  return result.results ?? [];
}

export async function createOrganization(options: { accountId: string; key: string; body: unknown }) {
  if (!keyPattern.test(options.key)) throw new HttpProblem(400, "invalid_idempotency_key", "Use a valid Idempotency-Key header.");
  if (!options.body || typeof options.body !== "object" || Array.isArray(options.body)) throw new HttpProblem(422, "validation_failed", "Send a JSON object.");
  const body = options.body as Record<string, unknown>;
  if (Object.keys(body).some((key) => key !== "name")) throw new HttpProblem(422, "validation_failed", "Remove unsupported fields.");
  const name = text(body.name, "organization name");
  await rateLimit(options.accountId, "security_organization:create", 5);
  const db = await getDatabase();
  const requestHash = await sha256Hex(stableStringify({ name }));
  const existing = await db.prepare(`SELECT o.id, o.name, o.kind, m.role,
      o.created_at AS createdAt, o.updated_at AS updatedAt, o.request_hash AS requestHash
    FROM security_organizations o JOIN security_organization_members m ON m.organization_id = o.id
    WHERE o.created_by_account_id = ? AND o.idempotency_key = ? AND m.account_id = ? LIMIT 1`)
    .bind(options.accountId, options.key, options.accountId).first<Record<string, unknown>>();
  if (existing) {
    if (existing.requestHash !== requestHash) throw new HttpProblem(409, "idempotency_conflict", "This request key was already used for different organization details.");
    delete existing.requestHash;
    return { organization: existing, replayed: true };
  }
  const id = crypto.randomUUID();
  const now = Date.now();
  const results = await db.batch([
    db.prepare(`INSERT INTO security_organizations
      (id, name, kind, created_by_account_id, idempotency_key, request_hash, created_at, updated_at)
      VALUES (?, ?, 'shared', ?, ?, ?, ?, ?)
      ON CONFLICT(created_by_account_id, idempotency_key) DO NOTHING`)
      .bind(id, name, options.accountId, options.key, requestHash, now, now),
    db.prepare(`INSERT INTO security_organization_members (organization_id, account_id, role, joined_at)
      SELECT id, created_by_account_id, 'owner', created_at FROM security_organizations
      WHERE id = ? AND created_by_account_id = ? AND idempotency_key = ?
      ON CONFLICT(organization_id, account_id) DO NOTHING`).bind(id, options.accountId, options.key),
    db.prepare(`INSERT INTO security_organization_events (id, organization_id, actor_account_id, event_type, detail_json, created_at)
      SELECT ?, id, ?, 'organization.created', ?, ? FROM security_organizations
      WHERE id = ? AND created_by_account_id = ? AND idempotency_key = ?
      AND EXISTS (SELECT 1 FROM security_organization_members WHERE organization_id = id AND account_id = ? AND role = 'owner')`)
      .bind(crypto.randomUUID(), options.accountId, JSON.stringify({ name }), now, id, options.accountId, options.key, options.accountId),
  ]);
  const result = await db.prepare(`SELECT id, name, kind, 'owner' AS role, created_at AS createdAt, updated_at AS updatedAt
    FROM security_organizations WHERE id = ? AND created_by_account_id = ? AND idempotency_key = ?`).bind(id, options.accountId, options.key).first();
  if (!result) throw new HttpProblem(503, "organization_unavailable", "The organization could not be read after storage.");
  return { organization: result, replayed: Number(results[0]?.meta?.changes ?? 0) === 0 };
}

export async function createOrganizationInvitation(options: { accountId: string; organizationId: string }) {
  if (!/^[0-9a-f-]{36}$/i.test(options.organizationId)) throw new HttpProblem(404, "organization_not_found", "The organization was not found.");
  await rateLimit(options.accountId, "security_organization:invite", 20);
  const db = await getDatabase();
  const membership = await db.prepare(`SELECT role FROM security_organization_members WHERE organization_id = ? AND account_id = ?`)
    .bind(options.organizationId, options.accountId).first<{ role: string }>();
  if (!membership || !["owner", "admin"].includes(membership.role)) throw new HttpProblem(404, "organization_not_found", "The organization was not found.");
  const token = Buffer.from(crypto.getRandomValues(new Uint8Array(32))).toString("base64url");
  const tokenHash = await sha256Hex(token);
  const now = Date.now();
  await db.batch([
    db.prepare(`INSERT INTO security_organization_invitations
      (id, organization_id, token_hash, role, created_by_account_id, created_at, expires_at)
      VALUES (?, ?, ?, 'member', ?, ?, ?)`)
      .bind(crypto.randomUUID(), options.organizationId, tokenHash, options.accountId, now, now + inviteLifetimeMs),
    db.prepare(`INSERT INTO security_organization_events (id, organization_id, actor_account_id, event_type, detail_json, created_at)
      VALUES (?, ?, ?, 'organization.invitation_created', '{}', ?)`)
      .bind(crypto.randomUUID(), options.organizationId, options.accountId, now),
  ]);
  return { token, expiresAt: now + inviteLifetimeMs };
}

export async function acceptOrganizationInvitation(options: { accountId: string; token: unknown }) {
  if (typeof options.token !== "string" || !tokenPattern.test(options.token)) throw new HttpProblem(404, "invitation_not_found", "The invitation is invalid, expired, or already used.");
  await rateLimit(options.accountId, "security_organization:accept_invite", 20);
  const tokenHash = await sha256Hex(options.token);
  const db = await getDatabase();
  const invitation = await db.prepare(`SELECT id, organization_id AS organizationId FROM security_organization_invitations
    WHERE token_hash = ? AND expires_at > ? AND accepted_at IS NULL AND revoked_at IS NULL LIMIT 1`)
    .bind(tokenHash, Date.now()).first<{ id: string; organizationId: string }>();
  if (!invitation) throw new HttpProblem(404, "invitation_not_found", "The invitation is invalid, expired, or already used.");
  const now = Date.now();
  const results = await db.batch([
    db.prepare(`INSERT INTO security_organization_members (organization_id, account_id, role, invited_by_account_id, joined_at)
      SELECT organization_id, ?, 'member', created_by_account_id, ? FROM security_organization_invitations
      WHERE id = ? AND accepted_at IS NULL AND revoked_at IS NULL AND expires_at > ?
      ON CONFLICT(organization_id, account_id) DO NOTHING`).bind(options.accountId, now, invitation.id, now),
    db.prepare(`UPDATE security_organization_invitations SET accepted_at = ?, accepted_by_account_id = ?
      WHERE id = ? AND accepted_at IS NULL AND revoked_at IS NULL AND expires_at > ?
      AND EXISTS (SELECT 1 FROM security_organization_members WHERE organization_id = ? AND account_id = ?)`)
      .bind(now, options.accountId, invitation.id, now, invitation.organizationId, options.accountId),
    db.prepare(`INSERT INTO security_organization_events (id, organization_id, actor_account_id, event_type, detail_json, created_at)
      SELECT ?, ?, ?, 'organization.member_joined', '{}', ?
      WHERE EXISTS (SELECT 1 FROM security_organization_invitations WHERE id = ? AND accepted_at = ? AND accepted_by_account_id = ?)`)
      .bind(crypto.randomUUID(), invitation.organizationId, options.accountId, now, invitation.id, now, options.accountId),
  ]);
  if (Number(results[1]?.meta?.changes ?? 0) !== 1) throw new HttpProblem(404, "invitation_not_found", "The invitation is invalid, expired, or already used.");
  const organization = await db.prepare(`SELECT id, name, kind, created_at AS createdAt FROM security_organizations WHERE id = ?`)
    .bind(invitation.organizationId).first();
  return { organization };
}

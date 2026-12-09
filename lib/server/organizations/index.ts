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
  const invitationId = crypto.randomUUID();
  await db.batch([
    db.prepare(`INSERT INTO security_organization_invitations
      (id, organization_id, token_hash, role, created_by_account_id, created_at, expires_at)
      VALUES (?, ?, ?, 'member', ?, ?, ?)`)
      .bind(invitationId, options.organizationId, tokenHash, options.accountId, now, now + inviteLifetimeMs),
    db.prepare(`INSERT INTO security_organization_events (id, organization_id, actor_account_id, event_type, detail_json, created_at)
      VALUES (?, ?, ?, 'organization.invitation_created', '{}', ?)`)
      .bind(crypto.randomUUID(), options.organizationId, options.accountId, now),
  ]);
  return { id: invitationId, token, expiresAt: now + inviteLifetimeMs };
}

function validOrganizationId(value: string) {
  return /^[0-9a-f-]{36}$/i.test(value);
}

export async function listOrganizationAccess(options: { accountId: string; organizationId: string }) {
  if (!validOrganizationId(options.organizationId)) throw new HttpProblem(404, "organization_not_found", "The organization was not found.");
  const db = await getDatabase();
  const actor = await db.prepare(`SELECT role FROM security_organization_members WHERE organization_id = ? AND account_id = ?`)
    .bind(options.organizationId, options.accountId).first<{ role: "owner" | "admin" | "member" }>();
  if (!actor) throw new HttpProblem(404, "organization_not_found", "The organization was not found.");
  const [members, invitations] = await Promise.all([
    db.prepare(`SELECT m.account_id AS accountId, u.name AS displayName, m.role, m.joined_at AS joinedAt
      FROM security_organization_members m JOIN auth_users u ON u.id = m.account_id
      WHERE m.organization_id = ? ORDER BY CASE m.role WHEN 'owner' THEN 0 WHEN 'admin' THEN 1 ELSE 2 END, m.joined_at, u.name`)
      .bind(options.organizationId).all(),
    actor.role === "member" ? Promise.resolve({ results: [] }) : db.prepare(`SELECT i.id, i.role,
        u.name AS createdByName, i.created_at AS createdAt, i.expires_at AS expiresAt
      FROM security_organization_invitations i JOIN auth_users u ON u.id = i.created_by_account_id
      WHERE i.organization_id = ? AND i.accepted_at IS NULL AND i.revoked_at IS NULL AND i.expires_at > ?
      ORDER BY i.created_at DESC LIMIT 100`).bind(options.organizationId, Date.now()).all(),
  ]);
  return { members: members.results ?? [], invitations: invitations.results ?? [], canManage: actor.role !== "member", role: actor.role, actorAccountId: options.accountId };
}

export async function changeOrganizationMemberRole(options: { actorAccountId: string; organizationId: string; targetAccountId: unknown; role: unknown }) {
  if (!validOrganizationId(options.organizationId) || typeof options.targetAccountId !== "string" || options.targetAccountId.length < 1 || options.targetAccountId.length > 160 || !["admin", "member"].includes(String(options.role))) {
    throw new HttpProblem(422, "validation_failed", "Provide an organization member and a supported role.");
  }
  const targetAccountId = options.targetAccountId;
  const role = options.role as "admin" | "member";
  if (targetAccountId === options.actorAccountId) throw new HttpProblem(409, "owner_role_fixed", "You cannot change your own organization role.");
  const db = await getDatabase();
  const [actor, target] = await Promise.all([
    db.prepare(`SELECT role FROM security_organization_members WHERE organization_id = ? AND account_id = ?`).bind(options.organizationId, options.actorAccountId).first<{ role: "owner" | "admin" | "member" }>(),
    db.prepare(`SELECT role FROM security_organization_members WHERE organization_id = ? AND account_id = ?`).bind(options.organizationId, targetAccountId).first<{ role: "owner" | "admin" | "member" }>(),
  ]);
  if (!actor || !target || actor.role !== "owner" || target.role === "owner") throw new HttpProblem(404, "organization_member_not_found", "The organization member was not found.");
  if (target.role === role) return { accountId: targetAccountId, role, changed: false };
  const now = Date.now();
  const result = await db.batch([
    db.prepare(`UPDATE security_organization_members SET role = ?
      WHERE organization_id = ? AND account_id = ? AND role IN ('admin','member')
      AND EXISTS (SELECT 1 FROM security_organization_members WHERE organization_id = ? AND account_id = ? AND role = 'owner')`)
      .bind(role, options.organizationId, targetAccountId, options.organizationId, options.actorAccountId),
    db.prepare(`INSERT INTO security_organization_events (id, organization_id, actor_account_id, event_type, detail_json, created_at)
      SELECT ?, ?, ?, 'organization.member_role_changed', ?, ? WHERE EXISTS (
        SELECT 1 FROM security_organization_members WHERE organization_id = ? AND account_id = ? AND role = ?)`)
      .bind(crypto.randomUUID(), options.organizationId, options.actorAccountId, JSON.stringify({ accountId: targetAccountId, role }), now, options.organizationId, targetAccountId, role),
  ]);
  if (Number(result[0]?.meta?.changes ?? 0) !== 1 || Number(result[1]?.meta?.changes ?? 0) !== 1) throw new HttpProblem(409, "organization_member_update_conflict", "The member role changed while the update was being recorded.");
  return { accountId: targetAccountId, role, changed: true };
}

export async function removeOrganizationMember(options: { actorAccountId: string; organizationId: string; targetAccountId: unknown }) {
  if (!validOrganizationId(options.organizationId) || typeof options.targetAccountId !== "string" || options.targetAccountId.length < 1 || options.targetAccountId.length > 160) throw new HttpProblem(422, "validation_failed", "Provide an organization member to remove.");
  const targetAccountId = options.targetAccountId;
  const db = await getDatabase();
  const [actor, target] = await Promise.all([
    db.prepare(`SELECT role FROM security_organization_members WHERE organization_id = ? AND account_id = ?`).bind(options.organizationId, options.actorAccountId).first<{ role: "owner" | "admin" | "member" }>(),
    db.prepare(`SELECT role FROM security_organization_members WHERE organization_id = ? AND account_id = ?`).bind(options.organizationId, targetAccountId).first<{ role: "owner" | "admin" | "member" }>(),
  ]);
  if (!actor || !target || target.role === "owner" || (actor.role === "member" && targetAccountId !== options.actorAccountId) ||
      (actor.role === "admin" && target.role !== "member" && targetAccountId !== options.actorAccountId)) {
    throw new HttpProblem(404, "organization_member_not_found", "The organization member was not found.");
  }
  const now = Date.now();
  const canRemoveTarget = actor.role === "owner" || (actor.role === "admin" && target.role === "member") || targetAccountId === options.actorAccountId;
  if (!canRemoveTarget) throw new HttpProblem(404, "organization_member_not_found", "The organization member was not found.");
  const actorHash = await privateHash("security-engagement-access-actor", options.actorAccountId);
  const targetHash = await privateHash("security-engagement-access-target", targetAccountId);
  const result = await db.batch([
    db.prepare(`INSERT INTO security_engagement_events
      (id, engagement_id, event_type, actor_account_hash, detail_json, created_at)
      SELECT lower(hex(randomblob(16))), em.engagement_id, 'engagement.access_revoked', ?, ?, ?
      FROM security_engagement_members em
      JOIN security_engagements e ON e.id = em.engagement_id
      JOIN security_projects p ON p.id = e.project_id
      WHERE em.account_id = ? AND p.organization_id = ?
        AND EXISTS (SELECT 1 FROM security_organization_members actor WHERE actor.organization_id = ? AND actor.account_id = ?
          AND (actor.role = 'owner' OR actor.account_id = ? OR (actor.role = 'admin' AND ? = 'member')))`)
      .bind(actorHash, JSON.stringify({ targetAccountHash: targetHash, reason: "organization_membership_removed" }), now,
        targetAccountId, options.organizationId, options.organizationId, options.actorAccountId, targetAccountId, target.role),
    db.prepare(`DELETE FROM security_engagement_members
      WHERE account_id = ? AND engagement_id IN (
        SELECT e.id FROM security_engagements e JOIN security_projects p ON p.id = e.project_id
        WHERE p.organization_id = ?
      ) AND EXISTS (SELECT 1 FROM security_organization_members actor WHERE actor.organization_id = ? AND actor.account_id = ?
        AND (actor.role = 'owner' OR actor.account_id = ? OR (actor.role = 'admin' AND ? = 'member')))`)
      .bind(targetAccountId, options.organizationId, options.organizationId, options.actorAccountId, targetAccountId, target.role),
    db.prepare(`DELETE FROM security_organization_members WHERE organization_id = ? AND account_id = ? AND role != 'owner'
      AND EXISTS (SELECT 1 FROM security_organization_members actor WHERE actor.organization_id = ? AND actor.account_id = ?
        AND (actor.role = 'owner' OR (? = actor.account_id) OR (actor.role = 'admin' AND ? = 'member')))`)
      .bind(options.organizationId, targetAccountId, options.organizationId, options.actorAccountId, targetAccountId, target.role),
    db.prepare(`INSERT INTO security_organization_events (id, organization_id, actor_account_id, event_type, detail_json, created_at)
      SELECT ?, ?, ?, 'organization.member_removed', ?, ? WHERE changes() = 1 AND NOT EXISTS (
        SELECT 1 FROM security_organization_members WHERE organization_id = ? AND account_id = ?)`)
      .bind(crypto.randomUUID(), options.organizationId, options.actorAccountId, JSON.stringify({ accountId: targetAccountId }), now, options.organizationId, targetAccountId),
  ]);
  if (Number(result[2]?.meta?.changes ?? 0) !== 1 || Number(result[3]?.meta?.changes ?? 0) !== 1) throw new HttpProblem(409, "organization_member_update_conflict", "The member changed while access was being removed.");
  return { removed: true };
}

export async function revokeOrganizationInvitation(options: { actorAccountId: string; organizationId: string; invitationId: unknown }) {
  if (!validOrganizationId(options.organizationId) || typeof options.invitationId !== "string" || !/^[0-9a-f-]{36}$/i.test(options.invitationId)) throw new HttpProblem(404, "invitation_not_found", "The invitation was not found.");
  const db = await getDatabase();
  const now = Date.now();
  const results = await db.batch([
    db.prepare(`UPDATE security_organization_invitations SET revoked_at = ?
      WHERE id = ? AND organization_id = ? AND accepted_at IS NULL AND revoked_at IS NULL AND expires_at > ?
      AND EXISTS (SELECT 1 FROM security_organization_members WHERE organization_id = ? AND account_id = ? AND role IN ('owner','admin'))`)
      .bind(now, options.invitationId, options.organizationId, now, options.organizationId, options.actorAccountId),
    db.prepare(`INSERT INTO security_organization_events (id, organization_id, actor_account_id, event_type, detail_json, created_at)
      SELECT ?, ?, ?, 'organization.invitation_revoked', ?, ? WHERE EXISTS (
        SELECT 1 FROM security_organization_invitations WHERE id = ? AND revoked_at = ?)`)
      .bind(crypto.randomUUID(), options.organizationId, options.actorAccountId, JSON.stringify({ invitationId: options.invitationId }), now, options.invitationId, now),
  ]);
  if (Number(results[0]?.meta?.changes ?? 0) !== 1 || Number(results[1]?.meta?.changes ?? 0) !== 1) throw new HttpProblem(404, "invitation_not_found", "The invitation was not found.");
  return { revoked: true };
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

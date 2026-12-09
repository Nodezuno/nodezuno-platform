import { getDatabase } from "./database-binding.ts";
import { privateHash } from "./crypto.ts";
import { HttpProblem } from "./http.ts";

const ID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

/** SQL predicate for customer reads. Bind the account ID twice. */
export const engagementReadAccessSql = `(
  EXISTS (SELECT 1 FROM security_organization_members manager
    JOIN security_projects access_project ON access_project.organization_id = manager.organization_id
    WHERE access_project.id = e.project_id AND manager.account_id = ? AND manager.role IN ('owner','admin'))
  OR EXISTS (SELECT 1 FROM security_engagement_members assigned
    JOIN security_projects assigned_project ON assigned_project.id = e.project_id
    JOIN security_organization_members active_member
      ON active_member.organization_id = assigned_project.organization_id AND active_member.account_id = assigned.account_id
    WHERE assigned.engagement_id = e.id AND assigned.account_id = ?)
)`;

async function engagementAndManager(engagementId: string, actorAccountId: string) {
  if (!ID.test(engagementId)) throw new HttpProblem(400, "invalid_engagement_id", "The engagement identifier is invalid.");
  const db = await getDatabase();
  const context = await db.prepare(`SELECT e.id, e.created_by_account_id AS creatorAccountId,
      p.organization_id AS organizationId, actor.role AS organizationRole
    FROM security_engagements e JOIN security_projects p ON p.id = e.project_id
    JOIN security_organization_members actor ON actor.organization_id = p.organization_id AND actor.account_id = ?
    WHERE e.id = ? LIMIT 1`).bind(actorAccountId, engagementId)
    .first<{ id: string; creatorAccountId: string; organizationId: string; organizationRole: string }>();
  if (!context) throw new HttpProblem(404, "engagement_not_found", "The private engagement was not found.");
  if (context.organizationRole !== "owner" && context.organizationRole !== "admin") {
    throw new HttpProblem(404, "engagement_access_denied", "The engagement access controls were not found.");
  }
  return { db, context };
}

export async function listEngagementMemberAccess(options: { engagementId: string; actorAccountId: string }) {
  const { db, context } = await engagementAndManager(options.engagementId, options.actorAccountId);
  const result = await db.prepare(`SELECT m.account_id AS accountId, u.name AS displayName,
      m.role AS organizationRole, em.role AS engagementRole,
      CASE WHEN m.role IN ('owner','admin') OR em.account_id IS NOT NULL THEN 1 ELSE 0 END AS hasAccess
    FROM security_organization_members m JOIN auth_users u ON u.id = m.account_id
    LEFT JOIN security_engagement_members em ON em.engagement_id = ? AND em.account_id = m.account_id
    WHERE m.organization_id = ?
    ORDER BY CASE m.role WHEN 'owner' THEN 0 WHEN 'admin' THEN 1 ELSE 2 END, u.name, m.account_id`)
    .bind(options.engagementId, context.organizationId).all();
  return { engagementId: options.engagementId, members: result.results ?? [] };
}

export async function grantEngagementMemberAccess(options: {
  engagementId: string; actorAccountId: string; targetAccountId: unknown; role: unknown;
}) {
  if (typeof options.targetAccountId !== "string" || options.targetAccountId.length < 1 || options.targetAccountId.length > 160 ||
      (options.role !== "contributor" && options.role !== "viewer")) {
    throw new HttpProblem(422, "validation_failed", "Choose an organization member and the contributor or viewer role.");
  }
  const targetAccountId = options.targetAccountId;
  const role = options.role;
  const { db, context } = await engagementAndManager(options.engagementId, options.actorAccountId);
  if (targetAccountId === context.creatorAccountId) throw new HttpProblem(409, "engagement_lead_fixed", "The engagement requester retains the lead role.");
  const target = await db.prepare(`SELECT role FROM security_organization_members
    WHERE organization_id = ? AND account_id = ? LIMIT 1`).bind(context.organizationId, targetAccountId)
    .first<{ role: string }>();
  if (!target) throw new HttpProblem(404, "organization_member_not_found", "The organization member was not found.");
  if (target.role === "owner" || target.role === "admin") throw new HttpProblem(409, "organization_manager_access_inherited", "Organization owners and admins already have access to every engagement.");
  const existing = await db.prepare(`SELECT role FROM security_engagement_members WHERE engagement_id = ? AND account_id = ?`)
    .bind(options.engagementId, targetAccountId).first<{ role: string }>();
  if (existing?.role === "lead") throw new HttpProblem(409, "engagement_lead_fixed", "The engagement lead role cannot be changed here.");
  if (existing?.role === role) return { accountId: targetAccountId, role, changed: false };

  const now = Date.now();
  const result = await db.batch([
    db.prepare(`INSERT INTO security_engagement_members
      (engagement_id, account_id, role, granted_by_account_id, granted_at)
      SELECT ?, ?, ?, ?, ? WHERE EXISTS (
        SELECT 1 FROM security_organization_members WHERE organization_id = ? AND account_id = ? AND role IN ('owner','admin'))
      ON CONFLICT(engagement_id, account_id) DO UPDATE SET
        role = excluded.role, granted_by_account_id = excluded.granted_by_account_id, granted_at = excluded.granted_at
      WHERE security_engagement_members.role != 'lead'`)
      .bind(options.engagementId, targetAccountId, role, options.actorAccountId, now, context.organizationId, options.actorAccountId),
    db.prepare(`INSERT INTO security_engagement_events
      (id, engagement_id, event_type, actor_account_hash, detail_json, created_at)
      SELECT ?, ?, 'engagement.access_granted', ?, ?, ? WHERE changes() = 1
        AND EXISTS (SELECT 1 FROM security_engagement_members WHERE engagement_id = ? AND account_id = ? AND role = ?)`)
      .bind(crypto.randomUUID(), options.engagementId, await privateHash("security-engagement-access-actor", options.actorAccountId), JSON.stringify({ accountId: targetAccountId, role }), now, options.engagementId, targetAccountId, role),
  ]);
  if (Number(result[0]?.meta?.changes ?? 0) !== 1 || Number(result[1]?.meta?.changes ?? 0) !== 1) {
    throw new HttpProblem(409, "engagement_access_conflict", "Engagement access changed while the update was being recorded.");
  }
  return { accountId: targetAccountId, role, changed: true };
}

export async function revokeEngagementMemberAccess(options: { engagementId: string; actorAccountId: string; targetAccountId: unknown }) {
  if (typeof options.targetAccountId !== "string" || options.targetAccountId.length < 1 || options.targetAccountId.length > 160) {
    throw new HttpProblem(422, "validation_failed", "Choose an organization member whose engagement access should be revoked.");
  }
  const targetAccountId = options.targetAccountId;
  const { db, context } = await engagementAndManager(options.engagementId, options.actorAccountId);
  if (targetAccountId === context.creatorAccountId) throw new HttpProblem(409, "engagement_lead_fixed", "The engagement requester retains the lead role.");
  const now = Date.now();
  const result = await db.batch([
    db.prepare(`DELETE FROM security_engagement_members
      WHERE engagement_id = ? AND account_id = ? AND role != 'lead'
        AND EXISTS (SELECT 1 FROM security_organization_members WHERE organization_id = ? AND account_id = ? AND role IN ('owner','admin'))`)
      .bind(options.engagementId, targetAccountId, context.organizationId, options.actorAccountId),
    db.prepare(`INSERT INTO security_engagement_events
      (id, engagement_id, event_type, actor_account_hash, detail_json, created_at)
      SELECT ?, ?, 'engagement.access_revoked', ?, ?, ? WHERE changes() = 1`)
      .bind(crypto.randomUUID(), options.engagementId, await privateHash("security-engagement-access-actor", options.actorAccountId), JSON.stringify({ accountId: targetAccountId }), now),
  ]);
  if (Number(result[0]?.meta?.changes ?? 0) !== 1 || Number(result[1]?.meta?.changes ?? 0) !== 1) {
    throw new HttpProblem(404, "engagement_access_not_found", "The engagement access assignment was not found.");
  }
  return { accountId: targetAccountId, revoked: true };
}

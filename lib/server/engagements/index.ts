import { getDatabase } from "../database-binding.ts";
import { privateHash, sha256Hex, stableStringify } from "../crypto.ts";
import { consumeRateLimit } from "../database.ts";
import { HttpProblem } from "../http.ts";
import { engagementReadAccessSql } from "../engagement-members.ts";

export const engagementServiceAreas = [
  "smart_contract", "protocol", "defi", "cross_chain", "cryptography",
  "wallet", "institutional", "application_infrastructure", "monitoring",
  "incident_response", "disclosure", "security_engineering", "other",
] as const;

const projectIdPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const engagementSelect = `SELECT e.id, e.project_id AS projectId,
  p.name AS projectName, p.organization_id AS organizationId, p.owner_account_id AS ownerAccountId,
  e.created_by_account_id AS createdByAccountId,
  e.service_area AS serviceArea, e.ecosystem, e.scope_text AS scope,
  e.status, e.authorization_state AS authorizationState,
  e.authorization_statement AS authorizationStatement,
  e.authorization_attested_at AS authorizationAttestedAt,
  e.authorization_reviewed_at AS authorizationReviewedAt,
  e.authorization_reviewed_by AS authorizationReviewedBy,
  e.authorization_reference AS authorizationReference,
  e.agreement_reviewed_at AS agreementReviewedAt,
  e.agreement_reviewed_by AS agreementReviewedBy,
  e.agreement_reference AS agreementReference,
  e.quote_json AS quoteJson, e.quote_hash AS quoteHash,
  e.quote_version AS quoteVersion, e.quote_expires_at AS quoteExpiresAt,
  e.accepted_at AS acceptedAt, e.accepted_by_account_id AS acceptedByAccountId,
  e.active_started_at AS activeStartedAt, e.created_at AS createdAt,
  e.updated_at AS updatedAt
  FROM security_engagements e
  JOIN security_projects p ON p.id = e.project_id`;

type EngagementRow = {
  id: string; projectId: string; projectName: string; organizationId: string; ownerAccountId: string;
  accountRole?: "manager" | "lead" | "contributor" | "viewer" | null;
  createdByAccountId: string; serviceArea: string; ecosystem: string;
  scope: string; status: string; authorizationState: string;
  authorizationStatement: string; authorizationAttestedAt: number;
  authorizationReviewedAt: number | null; authorizationReviewedBy: string | null;
  authorizationReference: string | null; agreementReviewedAt: number | null;
  agreementReviewedBy: string | null; agreementReference: string | null;
  quoteJson: string | null;
  quoteHash: string | null; quoteVersion: number; quoteExpiresAt: number | null;
  acceptedAt: number | null; acceptedByAccountId: string | null;
  activeStartedAt: number | null; createdAt: number; updatedAt: number;
};

export type EngagementView = Omit<EngagementRow, "quoteJson"> & {
  quote: EngagementQuote | null;
  accountRole: "manager" | "lead" | "contributor" | "viewer" | null;
};

export type EngagementQuote = {
  scope: string;
  exclusions: string;
  terms: string;
  deliverables: string[];
  schedule: string;
  amountMinor: number;
  currency: "USD";
  milestones: { label: string; amountMinor: number }[];
};

export type ProjectSummary = { id: string; name: string; summary: string; state: string; organizationId: string; organizationName?: string; createdAt: number; updatedAt: number; engagementCount: number };

function view(row: EngagementRow): EngagementView {
  let quote: EngagementQuote | null = null;
  if (row.quoteJson) {
    try { quote = JSON.parse(row.quoteJson) as EngagementQuote; } catch { quote = null; }
  }
  const rest = Object.fromEntries(
    Object.entries(row).filter(([key]) => key !== "quoteJson"),
  ) as Omit<EngagementRow, "quoteJson">;
  return { ...rest, quote, accountRole: row.accountRole ?? null };
}

function engagementSelectForAccount() {
  return engagementSelect.replace("FROM security_engagements e", `,
    CASE WHEN EXISTS (SELECT 1 FROM security_organization_members role_member
      WHERE role_member.organization_id = p.organization_id AND role_member.account_id = ? AND role_member.role IN ('owner','admin'))
    THEN 'manager' ELSE (SELECT role FROM security_engagement_members role_assignment
      WHERE role_assignment.engagement_id = e.id AND role_assignment.account_id = ? LIMIT 1) END AS accountRole
    FROM security_engagements e`);
}

function record(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value) && Object.getPrototypeOf(value) === Object.prototype;
}

function requiredText(value: unknown, field: string, min: number, max: number): string {
  if (typeof value !== "string") throw new HttpProblem(422, "validation_failed", `Enter ${field}.`);
  const normalized = value.trim().replace(/\r\n?/g, "\n");
  if (normalized.length < min || normalized.length > max || /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(normalized)) {
    throw new HttpProblem(422, "validation_failed", `${field} must be ${min} to ${max} characters of plain text.`);
  }
  return normalized;
}

function exactKeys(value: Record<string, unknown>, keys: string[]) {
  if (Object.keys(value).some((key) => !keys.includes(key))) throw new HttpProblem(422, "validation_failed", "Remove unsupported fields.");
}

function validateIdempotencyKey(key: string) {
  if (!/^[A-Za-z0-9._:-]{16,128}$/.test(key)) throw new HttpProblem(400, "invalid_idempotency_key", "Use a valid Idempotency-Key header.");
}

async function rateLimitAccount(accountId: string, scope: string, limit: number, windowMs: number) {
  const subjectHash = await privateHash("security-workspace-account", accountId);
  await consumeRateLimit({ scope, subjectHash, limit, windowMs });
}

function parseDate(value: unknown, now: number) {
  if (typeof value !== "string") throw new HttpProblem(422, "validation_failed", "Choose a quote expiry.");
  const timestamp = Date.parse(value);
  if (!Number.isFinite(timestamp) || timestamp <= now || timestamp > now + 90 * 24 * 60 * 60 * 1000) {
    throw new HttpProblem(422, "validation_failed", "Quote expiry must be within the next 90 days.");
  }
  return timestamp;
}

async function readOrganizationProject(projectId: string, accountId: string) {
  if (!projectIdPattern.test(projectId)) throw new HttpProblem(400, "invalid_project_id", "The project identifier is invalid.");
  const db = await getDatabase();
  const project = await db.prepare(`SELECT p.id, p.name, p.summary, p.state, p.organization_id AS organizationId FROM security_projects p
    JOIN security_organization_members m ON m.organization_id = p.organization_id
    WHERE p.id = ? AND m.account_id = ? LIMIT 1`).bind(projectId, accountId)
    .first<{ id: string; name: string; summary: string; state: string; organizationId: string }>();
  if (!project || project.state !== "active") throw new HttpProblem(404, "project_not_found", "The private project workspace was not found.");
  return project;
}

export async function listProjects(accountId: string) {
  const db = await getDatabase();
  const result = await db.prepare(`SELECT p.id, p.name, p.summary, p.state,
      p.organization_id AS organizationId, o.name AS organizationName,
      p.created_at AS createdAt, p.updated_at AS updatedAt,
      (SELECT COUNT(*) FROM security_engagements e WHERE e.project_id = p.id AND (
        EXISTS (SELECT 1 FROM security_organization_members manager WHERE manager.organization_id = p.organization_id AND manager.account_id = ? AND manager.role IN ('owner','admin'))
        OR EXISTS (SELECT 1 FROM security_engagement_members assigned WHERE assigned.engagement_id = e.id AND assigned.account_id = ?)
      )) AS engagementCount
    FROM security_projects p JOIN security_organization_members m ON m.organization_id = p.organization_id
    JOIN security_organizations o ON o.id = p.organization_id
    WHERE m.account_id = ? ORDER BY p.updated_at DESC LIMIT 100`).bind(accountId, accountId, accountId).all<ProjectSummary>();
  return result.results ?? [];
}

export async function createProject(options: { accountId: string; key: string; body: unknown }) {
  validateIdempotencyKey(options.key);
  if (!record(options.body)) throw new HttpProblem(422, "validation_failed", "Send a JSON object.");
  exactKeys(options.body, ["name", "summary", "organizationId"]);
  const name = requiredText(options.body.name, "project name", 2, 160);
  const summary = requiredText(options.body.summary, "project summary", 1, 3000);
  const organizationId = options.body.organizationId === undefined ? null : requiredText(options.body.organizationId, "organization identifier", 36, 36);
  const requestHash = await sha256Hex(stableStringify({ name, summary, organizationId }));
  await rateLimitAccount(options.accountId, "security_project:create", 10, 24 * 60 * 60 * 1000);
  const db = await getDatabase();
  const existing = await db.prepare(`SELECT id, name, summary, state, organization_id AS organizationId, created_at AS createdAt,
      updated_at AS updatedAt, request_hash AS requestHash
    FROM security_projects WHERE owner_account_id = ? AND idempotency_key = ? LIMIT 1`)
    .bind(options.accountId, options.key).first<Record<string, unknown>>();
  if (existing) {
    if (existing.requestHash !== requestHash) throw new HttpProblem(409, "idempotency_conflict", "This request key was already used for different project details.");
    const project = Object.fromEntries(
      Object.entries(existing).filter(([key]) => key !== "requestHash"),
    );
    return { project, replayed: true };
  }
  const id = crypto.randomUUID();
  const now = Date.now();
  const personal = organizationId ? null : await db.prepare(`SELECT o.id FROM security_organizations o
    JOIN security_organization_members m ON m.organization_id = o.id
    WHERE o.kind = 'personal' AND m.account_id = ? LIMIT 1`).bind(options.accountId).first<{ id: string }>();
  let selectedOrganizationId = organizationId ?? personal?.id;
  if (!organizationId && !selectedOrganizationId) {
    const now = Date.now();
    const generatedId = crypto.randomUUID();
    await db.batch([
      db.prepare(`INSERT INTO security_organizations (id, name, kind, created_by_account_id, created_at, updated_at)
        VALUES (?, 'Personal workspace', 'personal', ?, ?, ?) ON CONFLICT DO NOTHING`)
        .bind(generatedId, options.accountId, now, now),
      db.prepare(`INSERT INTO security_organization_members (organization_id, account_id, role, joined_at)
        SELECT id, ?, 'owner', ? FROM security_organizations WHERE kind = 'personal' AND created_by_account_id = ?
        ON CONFLICT(organization_id, account_id) DO NOTHING`).bind(options.accountId, now, options.accountId),
    ]);
    const created = await db.prepare(`SELECT id FROM security_organizations WHERE kind = 'personal' AND created_by_account_id = ? LIMIT 1`)
      .bind(options.accountId).first<{ id: string }>();
    selectedOrganizationId = created?.id;
  }
  if (!selectedOrganizationId) throw new HttpProblem(404, "organization_not_found", "A personal workspace could not be found.");
  const membership = await db.prepare(`SELECT 1 AS allowed FROM security_organization_members
    WHERE organization_id = ? AND account_id = ?`).bind(selectedOrganizationId, options.accountId).first();
  if (!membership) throw new HttpProblem(404, "organization_not_found", "The organization was not found.");
  const inserted = await db.prepare(`INSERT INTO security_projects
    (id, owner_account_id, organization_id, name, summary, idempotency_key, request_hash, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(owner_account_id, idempotency_key) DO NOTHING`)
    .bind(id, options.accountId, selectedOrganizationId, name, summary, options.key, requestHash, now, now).run();
  const stored = await db.prepare(`SELECT p.id, p.name, p.summary, p.state,
      p.organization_id AS organizationId, p.created_at AS createdAt, p.updated_at AS updatedAt,
      (SELECT COUNT(*) FROM security_engagements e WHERE e.project_id = p.id AND (
        EXISTS (SELECT 1 FROM security_organization_members manager WHERE manager.organization_id = p.organization_id AND manager.account_id = ? AND manager.role IN ('owner','admin'))
        OR EXISTS (SELECT 1 FROM security_engagement_members assigned WHERE assigned.engagement_id = e.id AND assigned.account_id = ?)
      )) AS engagementCount,
      p.request_hash AS requestHash
    FROM security_projects p WHERE p.owner_account_id = ? AND p.idempotency_key = ? LIMIT 1`)
    .bind(options.accountId, options.accountId, options.accountId, options.key).first<ProjectSummary & { requestHash: string }>();
  if (!stored) throw new HttpProblem(503, "project_unavailable", "The project workspace could not be read after storage.");
  if (stored.requestHash !== requestHash) throw new HttpProblem(409, "idempotency_conflict", "This request key was already used for different project details.");
  const project = Object.fromEntries(
    Object.entries(stored).filter(([key]) => key !== "requestHash"),
  );
  return { project, replayed: Number(inserted.meta?.changes ?? 0) !== 1 };
}

export async function listEngagements(accountId: string) {
  const db = await getDatabase();
  const result = await db.prepare(`${engagementSelectForAccount()}
    WHERE ${engagementReadAccessSql} ORDER BY e.updated_at DESC LIMIT 100`)
    .bind(accountId, accountId, accountId, accountId).all<EngagementRow>();
  return (result.results ?? []).map(view);
}

export async function createEngagement(options: { accountId: string; key: string; body: unknown }) {
  validateIdempotencyKey(options.key);
  if (!record(options.body)) throw new HttpProblem(422, "validation_failed", "Send a JSON object.");
  exactKeys(options.body, ["projectId", "serviceArea", "ecosystem", "scope", "authorizationAttested"]);
  const projectId = requiredText(options.body.projectId, "project identifier", 36, 36);
  const serviceAreaValue = options.body.serviceArea;
  if (!engagementServiceAreas.includes(serviceAreaValue as (typeof engagementServiceAreas)[number])) throw new HttpProblem(422, "validation_failed", "Choose a supported security service area.");
  const serviceArea = serviceAreaValue as (typeof engagementServiceAreas)[number];
  const ecosystem = requiredText(options.body.ecosystem, "ecosystem", 1, 120);
  const scope = requiredText(options.body.scope, "assessment scope", 50, 8000);
  if (options.body.authorizationAttested !== true) throw new HttpProblem(422, "authorization_attestation_required", "Confirm that you have authority to request assessment of the named systems.");
  const authorizationStatement = "I confirm that I am authorized to request an assessment of the systems identified in this engagement scope. This statement is not permission to begin testing; active work requires a separately accepted quote and Nodezuno's written authorization review.";
  const normalized = { projectId, serviceArea, ecosystem, scope, authorizationStatement };
  const requestHash = await sha256Hex(stableStringify(normalized));
  await rateLimitAccount(options.accountId, "security_engagement:create", 8, 24 * 60 * 60 * 1000);
  const project = await readOrganizationProject(projectId, options.accountId);
  const db = await getDatabase();
  const existing = await db.prepare(`${engagementSelect}
    WHERE e.created_by_account_id = ? AND e.idempotency_key = ? LIMIT 1`)
    .bind(options.accountId, options.key).first<EngagementRow & { requestHash?: string }>();
  if (existing) {
    const storedHash = await db.prepare("SELECT request_hash AS requestHash FROM security_engagements WHERE id = ?").bind(existing.id).first<{ requestHash: string }>();
    if (storedHash?.requestHash !== requestHash) throw new HttpProblem(409, "idempotency_conflict", "This request key was already used for different engagement details.");
    return { engagement: { ...view(existing), accountRole: "lead" }, replayed: true };
  }
  const id = crypto.randomUUID();
  const now = Date.now();
  const results = await db.batch([
    db.prepare(`INSERT INTO security_engagements
      (id, project_id, created_by_account_id, service_area, ecosystem, scope_text,
       authorization_statement, authorization_attested_at, idempotency_key,
       request_hash, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(created_by_account_id, idempotency_key) DO NOTHING`)
      .bind(id, projectId, options.accountId, serviceArea, ecosystem, scope, authorizationStatement, now, options.key, requestHash, now, now),
    db.prepare(`INSERT INTO security_engagement_members
      (engagement_id, account_id, role, granted_by_account_id, granted_at)
      SELECT ?, ?, 'lead', ?, ? WHERE EXISTS (
        SELECT 1 FROM security_engagements WHERE id = ? AND request_hash = ?)
      ON CONFLICT(engagement_id, account_id) DO NOTHING`)
      .bind(id, options.accountId, options.accountId, now, id, requestHash),
    db.prepare(`INSERT INTO security_engagement_events
      (id, engagement_id, event_type, actor_account_hash, detail_json, created_at)
      SELECT ?, ?, 'engagement.requested', ?, ?, ? WHERE EXISTS (
        SELECT 1 FROM security_engagement_members WHERE engagement_id = ? AND account_id = ? AND role = 'lead')`)
      .bind(crypto.randomUUID(), id, await sha256Hex(options.accountId), JSON.stringify({ projectId, serviceArea, ecosystem }), now, id, options.accountId),
    db.prepare(`UPDATE security_projects SET updated_at = ?
      WHERE id = ? AND EXISTS (SELECT 1 FROM security_organization_members WHERE organization_id = security_projects.organization_id AND account_id = ?) AND EXISTS (
        SELECT 1 FROM security_engagements WHERE id = ? AND request_hash = ?)`)
      .bind(now, projectId, options.accountId, id, requestHash),
  ]);
  if (Number(results[0]?.meta?.changes ?? 0) !== 1) {
    const raced = await db.prepare(`${engagementSelect}
      WHERE e.created_by_account_id = ? AND e.idempotency_key = ? LIMIT 1`)
      .bind(options.accountId, options.key).first<EngagementRow>();
    const storedHash = raced && await db.prepare("SELECT request_hash AS requestHash FROM security_engagements WHERE id = ?").bind(raced.id).first<{ requestHash: string }>();
    if (!raced || storedHash?.requestHash !== requestHash) throw new HttpProblem(409, "idempotency_conflict", "This request key was already used for different engagement details.");
    return { engagement: { ...view(raced), accountRole: "lead" }, replayed: true };
  }
  if (Number(results[1]?.meta?.changes ?? 0) !== 1 || Number(results[2]?.meta?.changes ?? 0) !== 1) throw new HttpProblem(503, "engagement_event_unavailable", "The engagement request could not be recorded with its access and audit records.");
  return {
    engagement: {
      id, projectId, projectName: project.name, organizationId: project.organizationId, ownerAccountId: options.accountId,
      accountRole: "lead",
      createdByAccountId: options.accountId, serviceArea, ecosystem, scope,
      status: "requested", authorizationState: "customer_attested",
      authorizationStatement, authorizationAttestedAt: now,
      authorizationReviewedAt: null, authorizationReviewedBy: null,
      authorizationReference: null, agreementReviewedAt: null,
      agreementReviewedBy: null, agreementReference: null,
      quote: null, quoteHash: null,
      quoteVersion: 0, quoteExpiresAt: null, acceptedAt: null,
      acceptedByAccountId: null, activeStartedAt: null, createdAt: now,
      updatedAt: now,
    } satisfies EngagementView,
    replayed: false,
  };
}

export async function acceptEngagementQuote(options: { id: string; accountId: string; quoteVersion: number; accepted: boolean }) {
  if (!projectIdPattern.test(options.id) || !Number.isSafeInteger(options.quoteVersion) || options.quoteVersion < 1 || options.accepted !== true) throw new HttpProblem(422, "validation_failed", "Confirm acceptance of the current quote version.");
  const db = await getDatabase();
  const row = await db.prepare(`${engagementSelect}
    WHERE e.id = ? AND (
      EXISTS (SELECT 1 FROM security_organization_members manager
        WHERE manager.organization_id = p.organization_id AND manager.account_id = ? AND manager.role IN ('owner','admin'))
      OR EXISTS (SELECT 1 FROM security_engagement_members lead
        WHERE lead.engagement_id = e.id AND lead.account_id = ? AND lead.role = 'lead')
    ) LIMIT 1`).bind(options.id, options.accountId, options.accountId).first<EngagementRow>();
  if (!row) throw new HttpProblem(404, "engagement_not_found", "The private engagement was not found.");
  if (row.status === "accepted" && row.quoteVersion === options.quoteVersion && row.acceptedByAccountId === options.accountId) {
    return getCustomerEngagement(options.id, options.accountId);
  }
  if (row.status !== "quoted" || row.quoteVersion !== options.quoteVersion || row.quoteExpiresAt === null || row.quoteExpiresAt <= Date.now() || row.quoteHash === null) throw new HttpProblem(409, "quote_not_current", "This quote has expired or changed. Ask Nodezuno for the current terms.");
  const now = Date.now();
  const results = await db.batch([
    db.prepare(`UPDATE security_engagements
    SET status = 'accepted', accepted_at = ?, accepted_by_account_id = ?, updated_at = ?
    WHERE id = ? AND project_id = ? AND status = 'quoted' AND quote_version = ?
      AND quote_hash = ? AND quote_expires_at > ? AND accepted_at IS NULL
      AND (EXISTS (SELECT 1 FROM security_projects access_project JOIN security_organization_members manager
          ON manager.organization_id = access_project.organization_id
          WHERE access_project.id = security_engagements.project_id AND manager.account_id = ? AND manager.role IN ('owner','admin'))
        OR EXISTS (SELECT 1 FROM security_engagement_members lead
          WHERE lead.engagement_id = security_engagements.id AND lead.account_id = ? AND lead.role = 'lead'))`)
      .bind(now, options.accountId, now, options.id, row.projectId, row.quoteVersion, row.quoteHash, now, options.accountId, options.accountId),
    db.prepare(`INSERT INTO security_engagement_events
      (id, engagement_id, event_type, actor_account_hash, detail_json, created_at)
      SELECT ?, ?, 'quote.accepted', ?, ?, ? WHERE EXISTS (
        SELECT 1 FROM security_engagements WHERE id = ? AND status = 'accepted'
          AND quote_version = ? AND quote_hash = ? AND accepted_at = ?)`)
      .bind(crypto.randomUUID(), options.id, await sha256Hex(options.accountId), JSON.stringify({ quoteVersion: row.quoteVersion, quoteHash: row.quoteHash }), now, options.id, row.quoteVersion, row.quoteHash, now),
  ]);
  if (Number(results[0]?.meta?.changes ?? 0) !== 1 || Number(results[1]?.meta?.changes ?? 0) !== 1) throw new HttpProblem(409, "engagement_update_conflict", "The quote changed while acceptance was being recorded. Reload and try again.");
  return getCustomerEngagement(options.id, options.accountId);
}

export async function getCustomerEngagement(id: string, accountId: string) {
  if (!projectIdPattern.test(id)) throw new HttpProblem(400, "invalid_engagement_id", "The engagement identifier is invalid.");
  const db = await getDatabase();
  const row = await db.prepare(`${engagementSelectForAccount()}
    WHERE e.id = ? AND ${engagementReadAccessSql} LIMIT 1`).bind(accountId, accountId, id, accountId, accountId).first<EngagementRow>();
  if (!row) throw new HttpProblem(404, "engagement_not_found", "The private engagement was not found.");
  const events = await db.prepare(`SELECT event_type AS type,
      created_at AS createdAt
    FROM security_engagement_events WHERE engagement_id = ? ORDER BY created_at ASC`)
    .bind(id).all<{ type: string; createdAt: number }>();
  // Audit events contain internal qualification notes and references to separately
  // stored authorization/agreement records. Expose only event names and times.
  return { ...view(row), events: (events.results ?? []).map(({ type, createdAt }) => ({ type, createdAt })) };
}

export async function listAdminEngagements(limit = 100) {
  const db = await getDatabase();
  const result = await db.prepare(`${engagementSelect}
    ORDER BY e.updated_at DESC LIMIT ?`).bind(Math.max(1, Math.min(100, Math.trunc(limit)))).all<EngagementRow>();
  return (result.results ?? []).map(view);
}

function validateQuote(value: unknown): { quote: EngagementQuote; hash: string; expiresAt: number } {
  if (!record(value)) throw new HttpProblem(422, "validation_failed", "Send the complete quote terms.");
  exactKeys(value, ["scope", "exclusions", "terms", "deliverables", "schedule", "amountMinor", "currency", "milestones", "expiresAt"]);
  const scope = requiredText(value.scope, "quoted scope", 50, 8000);
  const exclusions = requiredText(value.exclusions, "exclusions", 1, 4000);
  const terms = requiredText(value.terms, "commercial and engagement terms", 50, 8000);
  const schedule = requiredText(value.schedule, "schedule", 2, 500);
  if (value.currency !== "USD" || !Number.isSafeInteger(value.amountMinor) || (value.amountMinor as number) < 0 || (value.amountMinor as number) > 100_000_000_00) throw new HttpProblem(422, "validation_failed", "Enter a bounded USD amount in minor units.");
  if (!Array.isArray(value.deliverables) || value.deliverables.length < 1 || value.deliverables.length > 20) throw new HttpProblem(422, "validation_failed", "Enter between one and twenty deliverables.");
  const deliverables = value.deliverables.map((item) => requiredText(item, "deliverable", 2, 300));
  if (!Array.isArray(value.milestones) || value.milestones.length < 1 || value.milestones.length > 10) throw new HttpProblem(422, "validation_failed", "Enter between one and ten payment milestones.");
  const milestones = value.milestones.map((item) => {
    if (!record(item)) throw new HttpProblem(422, "validation_failed", "Each milestone needs a label and amount.");
    exactKeys(item, ["label", "amountMinor"]);
    const label = requiredText(item.label, "milestone label", 2, 120);
    if (!Number.isSafeInteger(item.amountMinor) || (item.amountMinor as number) < 0) throw new HttpProblem(422, "validation_failed", "Milestone amounts must be non-negative minor units.");
    return { label, amountMinor: item.amountMinor as number };
  });
  if (milestones.reduce((sum, item) => sum + item.amountMinor, 0) !== value.amountMinor) throw new HttpProblem(422, "validation_failed", "Payment milestones must add up to the quote total.");
  const expiresAt = parseDate(value.expiresAt, Date.now());
  const quote = { scope, exclusions, terms, deliverables, schedule, amountMinor: value.amountMinor as number, currency: "USD" as const, milestones };
  return { quote, hash: "", expiresAt };
}

export async function adminUpdateEngagement(options: { id: string; actorEmail: string; body: unknown }) {
  if (!projectIdPattern.test(options.id) || !record(options.body) || typeof options.body.action !== "string") throw new HttpProblem(422, "validation_failed", "Choose a supported engagement action.");
  const db = await getDatabase();
  const row = await db.prepare(`${engagementSelect} WHERE e.id = ? LIMIT 1`).bind(options.id).first<EngagementRow>();
  if (!row) throw new HttpProblem(404, "engagement_not_found", "The engagement was not found.");
  const now = Date.now();
  const action = options.body.action;
  let updateSql = "";
  let values: unknown[] = [];
  let detail: Record<string, unknown> = {};
  if (action === "qualify") {
    exactKeys(options.body, ["action", "note"]);
    if (!["requested", "qualifying"].includes(row.status)) throw new HttpProblem(409, "engagement_transition_invalid", "This engagement cannot enter qualification from its current state.");
    const note = requiredText(options.body.note, "qualification note", 12, 1000);
    updateSql = "status = 'qualifying'";
    detail = { note };
  } else if (action === "quote") {
    exactKeys(options.body, ["action", "quote"]);
    if (!["requested", "qualifying", "quoted"].includes(row.status)) throw new HttpProblem(409, "engagement_transition_invalid", "A quote cannot be issued from the current state.");
    const { quote, expiresAt } = validateQuote(options.body.quote);
    const quoteJson = stableStringify(quote as unknown as Record<string, unknown>);
    const quoteHash = await sha256Hex(quoteJson);
    const version = row.quoteVersion + 1;
    updateSql = "status = 'quoted', quote_json = ?, quote_hash = ?, quote_version = ?, quote_expires_at = ?, accepted_at = NULL, accepted_by_account_id = NULL";
    values = [quoteJson, quoteHash, version, expiresAt];
    detail = { quoteVersion: version, quoteHash, expiresAt };
  } else if (action === "verify_authorization") {
    exactKeys(options.body, ["action", "reference"]);
    if (row.authorizationState !== "customer_attested" || !["accepted", "scheduled"].includes(row.status)) throw new HttpProblem(409, "authorization_review_invalid", "Written authorization can be recorded only for an accepted engagement.");
    const reference = requiredText(options.body.reference, "authorization record reference", 8, 200);
    updateSql = "authorization_state = 'verified', authorization_reviewed_at = ?, authorization_reviewed_by = ?, authorization_reference = ?";
    values = [now, options.actorEmail, reference];
    detail = { reference, authorizationState: "verified" };
  } else if (action === "verify_agreement") {
    exactKeys(options.body, ["action", "reference"]);
    if (row.status !== "accepted" || row.acceptedAt === null || row.agreementReviewedAt !== null) throw new HttpProblem(409, "agreement_review_invalid", "A written agreement can be recorded only once for an accepted quote.");
    const reference = requiredText(options.body.reference, "agreement record reference", 8, 200);
    updateSql = "agreement_reviewed_at = ?, agreement_reviewed_by = ?, agreement_reference = ?";
    values = [now, options.actorEmail, reference];
    detail = { reference, agreementReviewed: true };
  } else if (action === "schedule") {
    exactKeys(options.body, ["action", "schedule"]);
    if (row.status !== "accepted" || row.authorizationState !== "verified" || row.agreementReviewedAt === null) throw new HttpProblem(409, "agreement_or_authorization_required", "Accepted quote, reviewed written agreement, and written authorization are required before scheduling.");
    const schedule = requiredText(options.body.schedule, "schedule note", 5, 500);
    updateSql = "status = 'scheduled'";
    detail = { schedule };
  } else if (action === "start") {
    exactKeys(options.body, ["action"]);
    if (row.status !== "scheduled" || row.acceptedAt === null || row.authorizationState !== "verified" || row.agreementReviewedAt === null) throw new HttpProblem(409, "agreement_or_authorization_required", "An accepted quote, reviewed written agreement, and verified written authorization are required before work starts.");
    updateSql = "status = 'active', active_started_at = ?";
    values = [now];
    detail = { status: "active" };
  } else if (action === "decline") {
    exactKeys(options.body, ["action", "note"]);
    if (!["requested", "qualifying", "quoted"].includes(row.status)) throw new HttpProblem(409, "engagement_transition_invalid", "This engagement cannot be declined from its current state.");
    detail = { note: requiredText(options.body.note, "decision note", 12, 1000) };
    updateSql = "status = 'declined'";
  } else {
    throw new HttpProblem(422, "unsupported_engagement_action", "This engagement action is not supported.");
  }
  const results = await db.batch([
    db.prepare(`UPDATE security_engagements SET ${updateSql}, updated_at = ?
      WHERE id = ? AND status = ? AND updated_at = ? AND quote_version = ?
        AND authorization_state = ?`).bind(...values, now, options.id, row.status, row.updatedAt, row.quoteVersion, row.authorizationState),
    db.prepare(`INSERT INTO security_engagement_events
      (id, engagement_id, event_type, actor_email, detail_json, created_at)
      SELECT ?, ?, ?, ?, ?, ? WHERE EXISTS (
        SELECT 1 FROM security_engagements WHERE id = ? AND updated_at = ?)`)
      .bind(crypto.randomUUID(), options.id, `engagement.${action}`, options.actorEmail, JSON.stringify(detail), now, options.id, now),
  ]);
  if (Number(results[0]?.meta?.changes ?? 0) !== 1 || Number(results[1]?.meta?.changes ?? 0) !== 1) throw new HttpProblem(409, "engagement_update_conflict", "The engagement changed while the action was being applied. Reload and try again.");
  const updated = await db.prepare(`${engagementSelect} WHERE e.id = ? LIMIT 1`).bind(options.id).first<EngagementRow>();
  if (!updated) throw new HttpProblem(503, "engagement_unavailable", "The updated engagement could not be read.");
  return view(updated);
}

export async function isOrganizationProjectMember(projectId: string, accountId: string) {
  if (!projectIdPattern.test(projectId)) return false;
  const db = await getDatabase();
  const row = await db.prepare(`SELECT 1 AS allowed FROM security_projects p
    JOIN security_organization_members m ON m.organization_id = p.organization_id
    WHERE p.id = ? AND m.account_id = ? AND p.state = 'active' LIMIT 1`).bind(projectId, accountId).first<{ allowed: number }>();
  return Boolean(row);
}

import { getDatabase } from "../database-binding.ts";
import { sha256Hex } from "../crypto.ts";
import { HttpProblem } from "../http.ts";
import { engagementReadAccessSql } from "../engagement-members.ts";

const idPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function text(value: unknown, name: string, min: number, max: number) {
  if (typeof value !== "string") throw new HttpProblem(422, "validation_failed", `Enter ${name}.`);
  const normalized = value.trim().replace(/\r\n?/g, "\n");
  if (normalized.length < min || normalized.length > max || /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(normalized)) {
    throw new HttpProblem(422, "validation_failed", `${name} must be ${min} to ${max} characters of plain text.`);
  }
  return normalized;
}

function object(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value) && Object.getPrototypeOf(value) === Object.prototype;
}

export type SecurityReport = {
  id: string; engagementId: string; version: number; title: string;
  bodyMarkdown: string; contentHash: string; findingSetHash: string;
  state: "draft" | "approved" | "superseded" | "withdrawn";
  createdAt: number; updatedAt: number; approvedAt: number | null;
  publicationState: "consented" | "published" | "revoked" | null;
  publishedAt: number | null;
};

const reportSelect = `SELECT r.id, r.engagement_id AS engagementId, r.version,
  r.title, r.body_markdown AS bodyMarkdown, r.content_hash AS contentHash,
  r.finding_set_hash AS findingSetHash, r.state, r.created_at AS createdAt,
  r.updated_at AS updatedAt, r.approved_at AS approvedAt,
  p.state AS publicationState, p.published_at AS publishedAt,
  project.name AS projectName, e.ecosystem, project.owner_account_id AS ownerAccountId
  FROM security_reports r
  JOIN security_engagements e ON e.id = r.engagement_id
  JOIN security_projects project ON project.id = e.project_id
  LEFT JOIN security_report_publications p ON p.report_id = r.id`;

async function ownedReport(id: string, accountId: string) {
  const db = await getDatabase();
  const row = await db.prepare(`${reportSelect}
    JOIN security_organization_members m ON m.organization_id = project.organization_id
    WHERE r.id = ? AND m.account_id = ? AND m.role IN ('owner','admin') LIMIT 1`)
    .bind(id, accountId).first<SecurityReport>();
  if (!row) throw new HttpProblem(404, "report_not_found", "The private security report was not found.");
  return { db, row };
}

export async function createReportDraft(options: { engagementId: string; actorEmail: string; body: unknown }) {
  if (!idPattern.test(options.engagementId) || !object(options.body) || Object.keys(options.body).some((key) => !["title", "bodyMarkdown"].includes(key))) throw new HttpProblem(422, "validation_failed", "Send a report title and draft text.");
  const title = text(options.body.title, "report title", 3, 200);
  const bodyMarkdown = text(options.body.bodyMarkdown, "report draft", 100, 100_000);
  const db = await getDatabase();
  const engagement = await db.prepare(`SELECT e.id, e.status FROM security_engagements e WHERE e.id = ? LIMIT 1`)
    .bind(options.engagementId).first<{ id: string; status: string }>();
  if (!engagement || !["active", "remediation", "retesting", "completed"].includes(engagement.status)) throw new HttpProblem(409, "report_engagement_invalid", "A report draft requires an active or completed engagement.");
  const findingRows = await db.prepare(`SELECT finding_code AS findingCode, version, state,
      title, weakness_id AS weaknessId, category, severity, confidence, summary,
      impact, recommendation, severity_rationale AS severityRationale, evidence_reference AS evidenceReference
    FROM security_findings WHERE engagement_id = ? AND state IN ('confirmed','remediation','retest','resolved','accepted_risk')
    ORDER BY finding_code ASC`).bind(options.engagementId).all<Record<string, unknown>>();
  const findings = findingRows.results ?? [];
  const findingSetHash = await sha256Hex(JSON.stringify(findings));
  const latest = await db.prepare("SELECT MAX(version) AS version FROM security_reports WHERE engagement_id = ?").bind(options.engagementId).first<{ version: number | null }>();
  const version = (latest?.version ?? 0) + 1;
  const now = Date.now();
  const id = crypto.randomUUID();
  const reportBody = `${bodyMarkdown.trim()}\n\n## Confirmed findings snapshot\n\n${findings.length ? findings.map((item) => `### ${item.findingCode}: ${item.title}\n\n- Severity: ${item.severity}\n- Confidence: ${item.confidence}\n- Classification: ${item.weaknessId || item.category}\n\n${item.summary}\n\n**Impact:** ${item.impact}\n\n**Recommendation:** ${item.recommendation}\n\n**Severity rationale:** ${item.severityRationale}`).join("\n\n") : "No confirmed findings were recorded at draft time."}\n\nFinding snapshot SHA-256: ${findingSetHash}`;
  const finalContentHash = await sha256Hex(reportBody);
  const result = await db.batch([
    db.prepare(`INSERT INTO security_reports
      (id, engagement_id, version, title, body_markdown, content_hash, finding_set_hash, state, created_by, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, 'draft', ?, ?, ?)`)
      .bind(id, options.engagementId, version, title, reportBody, finalContentHash, findingSetHash, options.actorEmail, now, now),
    db.prepare(`UPDATE security_reports SET state = 'superseded', updated_at = ?
      WHERE engagement_id = ? AND state = 'draft' AND id != ?`).bind(now, options.engagementId, id),
    db.prepare(`INSERT INTO security_report_events
      (id, report_id, event_type, actor_email, detail_json, created_at)
      VALUES (?, ?, 'report.drafted', ?, ?, ?)`)
      .bind(crypto.randomUUID(), id, options.actorEmail, JSON.stringify({ version, contentHash: finalContentHash, findingSetHash, findingCount: findings.length }), now),
  ]);
  if (Number(result[0]?.meta?.changes ?? 0) !== 1 || Number(result[2]?.meta?.changes ?? 0) !== 1) throw new HttpProblem(409, "report_create_conflict", "The report draft could not be recorded with its event.");
  const saved = await db.prepare(`${reportSelect} WHERE r.id = ? LIMIT 1`).bind(id).first<SecurityReport>();
  if (!saved) throw new HttpProblem(503, "report_unavailable", "The report could not be read after storage.");
  return saved;
}

export async function approveSecurityReport(options: { id: string; actorEmail: string }) {
  if (!idPattern.test(options.id)) throw new HttpProblem(400, "invalid_report_id", "The report identifier is invalid.");
  const db = await getDatabase();
  const row = await db.prepare(`${reportSelect} WHERE r.id = ? LIMIT 1`).bind(options.id).first<SecurityReport & { createdBy?: string }>();
  const author = await db.prepare("SELECT created_by AS createdBy FROM security_reports WHERE id = ?").bind(options.id).first<{ createdBy: string }>();
  if (!row || !author) throw new HttpProblem(404, "report_not_found", "The security report was not found.");
  if (row.state !== "draft") throw new HttpProblem(409, "report_not_draft", "Only the current draft can be approved.");
  if (author.createdBy === options.actorEmail) throw new HttpProblem(409, "independent_report_review_required", "A report author cannot approve the same report.");
  const bodyHash = await sha256Hex(row.bodyMarkdown);
  if (bodyHash !== row.contentHash) throw new HttpProblem(409, "report_integrity_failed", "The report content hash does not match its stored text.");
  const current = await db.prepare(`SELECT finding_code AS findingCode, version, state,
      title, weakness_id AS weaknessId, category, severity, confidence, summary,
      impact, recommendation, severity_rationale AS severityRationale, evidence_reference AS evidenceReference
    FROM security_findings WHERE engagement_id = ? AND state IN ('confirmed','remediation','retest','resolved','accepted_risk')
    ORDER BY finding_code ASC`).bind(row.engagementId).all<Record<string, unknown>>();
  const findingSetHash = await sha256Hex(JSON.stringify(current.results ?? []));
  // Only allow approval if the evidence-backed finding set has not changed since draft.
  if (findingSetHash !== row.findingSetHash) throw new HttpProblem(409, "report_findings_changed", "The finding set changed after this report draft. Create a new report version for review.");
  const now = Date.now();
  const result = await db.batch([
    db.prepare(`UPDATE security_reports SET state = 'approved', approved_by = ?, approved_at = ?, updated_at = ?
      WHERE id = ? AND state = 'draft' AND content_hash = ? AND finding_set_hash = ?`)
      .bind(options.actorEmail, now, now, options.id, row.contentHash, row.findingSetHash),
    db.prepare(`INSERT INTO security_report_events
      (id, report_id, event_type, actor_email, detail_json, created_at)
      SELECT ?, ?, 'report.approved', ?, ?, ? WHERE EXISTS (SELECT 1 FROM security_reports WHERE id = ? AND state = 'approved' AND approved_by = ? AND approved_at = ?)`)
      .bind(crypto.randomUUID(), options.id, options.actorEmail, JSON.stringify({ contentHash: row.contentHash, findingSetHash: row.findingSetHash }), now, options.id, options.actorEmail, now),
  ]);
  if (Number(result[0]?.meta?.changes ?? 0) !== 1 || Number(result[1]?.meta?.changes ?? 0) !== 1) throw new HttpProblem(409, "report_update_conflict", "The report changed while approval was recorded.");
  return db.prepare(`${reportSelect} WHERE r.id = ? LIMIT 1`).bind(options.id).first<SecurityReport>();
}

export async function listCustomerReports(engagementId: string, accountId: string) {
  if (!idPattern.test(engagementId)) throw new HttpProblem(400, "invalid_engagement_id", "The engagement identifier is invalid.");
  const db = await getDatabase();
  const owner = await db.prepare(`SELECT 1 AS allowed FROM security_engagements e JOIN security_projects p ON p.id = e.project_id
    WHERE e.id = ? AND ${engagementReadAccessSql} LIMIT 1`).bind(engagementId, accountId, accountId).first<{ allowed: number }>();
  if (!owner) throw new HttpProblem(404, "engagement_not_found", "The private engagement was not found.");
  const rows = await db.prepare(`${reportSelect} WHERE r.engagement_id = ? AND r.state = 'approved'
    ORDER BY r.version DESC`).bind(engagementId).all<SecurityReport>();
  return rows.results ?? [];
}

export async function listAdminReports(limit = 200) {
  const db = await getDatabase();
  const rows = await db.prepare(`${reportSelect}
    ORDER BY r.updated_at DESC, r.id DESC LIMIT ?`)
    .bind(Math.max(1, Math.min(200, Math.trunc(limit))))
    .all<SecurityReport & { projectName: string; ecosystem: string; status: string; ownerAccountId: string }>();
  return rows.results ?? [];
}

export async function grantReportPublicationConsent(options: { id: string; accountId: string; consent: boolean }) {
  if (!idPattern.test(options.id) || options.consent !== true) throw new HttpProblem(422, "publication_consent_required", "Explicit customer publication consent is required.");
  const { db, row } = await ownedReport(options.id, options.accountId);
  if (row.state !== "approved") throw new HttpProblem(409, "report_not_approved", "Only a human-approved report can be considered for publication.");
  const now = Date.now();
  const publicationId = crypto.randomUUID();
  const result = await db.prepare(`INSERT INTO security_report_publications
    (id, report_id, consented_by_account_id, consented_at, state, created_at)
    VALUES (?, ?, ?, ?, 'consented', ?)
    ON CONFLICT(report_id) DO UPDATE SET consented_by_account_id = excluded.consented_by_account_id,
      consented_at = excluded.consented_at, published_at = NULL, revoked_at = NULL, state = 'consented'
    WHERE security_report_publications.state != 'published'`)
    .bind(publicationId, row.id, options.accountId, now, now).run();
  if (Number(result.meta?.changes ?? 0) !== 1) throw new HttpProblem(409, "publication_already_live", "A published report cannot be silently re-consented; revoke it first.");
  await db.prepare(`INSERT INTO security_report_events (id, report_id, event_type, actor_account_hash, actor_email, detail_json, created_at)
    VALUES (?, ?, 'report.publication_consented', ?, 'customer', ?, ?)`)
    .bind(crypto.randomUUID(), row.id, await sha256Hex(options.accountId), JSON.stringify({ contentHash: row.contentHash }), now).run();
  return { consented: true, published: false };
}

export async function publishConsentedReport(options: { id: string; actorEmail: string }) {
  if (!idPattern.test(options.id)) throw new HttpProblem(400, "invalid_report_id", "The report identifier is invalid.");
  const db = await getDatabase();
  const row = await db.prepare(`${reportSelect} WHERE r.id = ? LIMIT 1`).bind(options.id).first<SecurityReport>();
  if (!row || row.state !== "approved" || row.publicationState !== "consented") throw new HttpProblem(409, "publication_not_authorized", "Only an approved report with current customer consent can be published.");
  const now = Date.now();
  const result = await db.batch([
    db.prepare(`UPDATE security_report_publications SET state = 'published', published_at = ? WHERE report_id = ? AND state = 'consented'`)
      .bind(now, row.id),
    db.prepare(`INSERT INTO security_report_events (id, report_id, event_type, actor_email, detail_json, created_at)
      SELECT ?, ?, 'report.published', ?, ?, ? WHERE EXISTS (SELECT 1 FROM security_report_publications WHERE report_id = ? AND state = 'published' AND published_at = ?)`)
      .bind(crypto.randomUUID(), row.id, options.actorEmail, JSON.stringify({ contentHash: row.contentHash }), now, row.id, now),
  ]);
  if (Number(result[0]?.meta?.changes ?? 0) !== 1 || Number(result[1]?.meta?.changes ?? 0) !== 1) throw new HttpProblem(409, "publication_update_conflict", "Customer publication consent changed while publishing.");
  return { id: row.id, published: true, publishedAt: now, contentHash: row.contentHash };
}

export async function revokeReportPublication(options: { id: string; accountId: string }) {
  const { db, row } = await ownedReport(options.id, options.accountId);
  const now = Date.now();
  const result = await db.prepare(`UPDATE security_report_publications SET state = 'revoked', revoked_at = ?
    WHERE report_id = ? AND state IN ('consented','published')`).bind(now, row.id).run();
  if (Number(result.meta?.changes ?? 0) !== 1) throw new HttpProblem(409, "publication_not_active", "This report does not have active publication consent.");
  await db.prepare(`INSERT INTO security_report_events (id, report_id, event_type, actor_account_hash, actor_email, detail_json, created_at)
    VALUES (?, ?, 'report.publication_revoked', ?, 'customer', ?, ?)`)
    .bind(crypto.randomUUID(), row.id, await sha256Hex(options.accountId), JSON.stringify({ contentHash: row.contentHash }), now).run();
  return { revoked: true };
}

export async function listPublicReport(reportId: string) {
  if (!idPattern.test(reportId)) throw new HttpProblem(404, "report_not_found", "The report was not found.");
  const db = await getDatabase();
  const row = await db.prepare(`${reportSelect}
    WHERE r.id = ? AND r.state = 'approved' AND p.state = 'published' LIMIT 1`)
    .bind(reportId).first<SecurityReport>();
  if (!row) throw new HttpProblem(404, "report_not_found", "The report was not found.");
  return {
    version: row.version,
    title: row.title,
    bodyMarkdown: row.bodyMarkdown,
    contentHash: row.contentHash,
    publishedAt: row.publishedAt,
  };
}

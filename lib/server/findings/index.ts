import { getDatabase } from "../database-binding.ts";
import { sha256Hex } from "../crypto.ts";
import { HttpProblem } from "../http.ts";

const idPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const evidenceReferencePattern = /^[A-Za-z0-9][A-Za-z0-9._:-]{7,199}$/;

export const findingCategories = [
  "access_control", "arithmetic", "authorization", "business_logic",
  "cryptography", "dos", "integration", "oracle", "reentrancy",
  "signature", "upgradeability", "other",
] as const;
export const findingSeverities = ["critical", "high", "medium", "low", "informational"] as const;
export const findingConfidences = ["high", "medium", "low"] as const;

const findingSelect = `SELECT f.id, f.engagement_id AS engagementId,
  f.finding_code AS findingCode, f.title, f.weakness_id AS weaknessId,
  f.category, f.severity, f.confidence, f.summary, f.impact,
  f.recommendation, f.severity_rationale AS severityRationale, f.state,
  f.created_by AS createdBy, f.confirmed_by AS confirmedBy,
  f.evidence_reference AS evidenceReference, f.created_at AS createdAt,
  f.updated_at AS updatedAt, f.confirmed_at AS confirmedAt, f.version,
  f.risk_previous_state AS riskPreviousState,
  f.risk_accepted_by_account_id AS riskAcceptedByAccountId,
  f.risk_accepted_at AS riskAcceptedAt,
  p.name AS projectName, e.service_area AS serviceArea, e.ecosystem,
  p.owner_account_id AS ownerAccountId
  FROM security_findings f
  JOIN security_engagements e ON e.id = f.engagement_id
  JOIN security_projects p ON p.id = e.project_id`;

export type FindingView = {
  id: string; engagementId: string; findingCode: string; title: string;
  weaknessId: string; category: string; severity: string; confidence: string;
  summary: string; impact: string; recommendation: string;
  severityRationale: string; state: string; createdBy: string;
  confirmedBy: string | null; evidenceReference: string | null;
  createdAt: number; updatedAt: number; confirmedAt: number | null; version: number;
  riskPreviousState: string | null; riskAcceptedByAccountId: string | null;
  riskAcceptedAt: number | null; ownerAccountId: string;
  projectName: string; serviceArea: string; ecosystem: string;
};

type CustomerFinding = Omit<FindingView, "createdBy" | "confirmedBy" | "evidenceReference" | "projectName" | "riskPreviousState" | "riskAcceptedByAccountId" | "ownerAccountId">;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value) && Object.getPrototypeOf(value) === Object.prototype;
}

function exactKeys(value: Record<string, unknown>, keys: string[]) {
  if (Object.keys(value).some((key) => !keys.includes(key))) throw new HttpProblem(422, "validation_failed", "Remove unsupported fields.");
}

function text(value: unknown, field: string, min: number, max: number): string {
  if (typeof value !== "string") throw new HttpProblem(422, "validation_failed", `Enter ${field}.`);
  const normalized = value.trim().replace(/\r\n?/g, "\n");
  if (normalized.length < min || normalized.length > max || /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(normalized)) {
    throw new HttpProblem(422, "validation_failed", `${field} must be ${min} to ${max} characters of plain text.`);
  }
  return normalized;
}

function validateFinding(value: unknown) {
  if (!isRecord(value)) throw new HttpProblem(422, "validation_failed", "Send the complete finding details.");
  const keys = ["title", "weaknessId", "category", "severity", "confidence", "summary", "impact", "recommendation", "severityRationale"];
  exactKeys(value, keys);
  if (!findingCategories.includes(value.category as typeof findingCategories[number])) throw new HttpProblem(422, "validation_failed", "Choose a supported weakness category.");
  if (!findingSeverities.includes(value.severity as typeof findingSeverities[number])) throw new HttpProblem(422, "validation_failed", "Choose a supported severity.");
  if (!findingConfidences.includes(value.confidence as typeof findingConfidences[number])) throw new HttpProblem(422, "validation_failed", "Choose a supported confidence level.");
  const weaknessId = value.weaknessId === "" ? "" : text(value.weaknessId, "weakness reference", 3, 80);
  if (weaknessId && !/^(CWE-[0-9]{1,5}|SWC-[0-9]{1,4}|SCWE-[0-9]{1,5})$/i.test(weaknessId)) throw new HttpProblem(422, "validation_failed", "Use a CWE, SWC, or SCWE identifier without an unverified label.");
  return {
    title: text(value.title, "finding title", 3, 200),
    weaknessId,
    category: value.category as string,
    severity: value.severity as string,
    confidence: value.confidence as string,
    summary: text(value.summary, "technical summary", 40, 6000),
    impact: text(value.impact, "impact statement", 20, 4000),
    recommendation: text(value.recommendation, "remediation recommendation", 20, 4000),
    severityRationale: text(value.severityRationale, "severity rationale", 20, 3000),
  };
}

function parseEvidenceReference(value: unknown) {
  const reference = text(value, "opaque evidence record reference", 8, 200);
  if (!evidenceReferencePattern.test(reference)) throw new HttpProblem(422, "validation_failed", "Use an opaque evidence record identifier, not a URL, path, or evidence content.");
  return reference;
}

export async function createDraftFinding(options: { engagementId: string; actorEmail: string; body: unknown }) {
  if (!idPattern.test(options.engagementId)) throw new HttpProblem(400, "invalid_engagement_id", "The engagement identifier is invalid.");
  const details = validateFinding(options.body);
  const db = await getDatabase();
  const engagement = await db.prepare(`SELECT id FROM security_engagements
    WHERE id = ? AND status = 'active' LIMIT 1`).bind(options.engagementId).first<{ id: string }>();
  if (!engagement) throw new HttpProblem(409, "engagement_not_active", "A draft finding can be recorded only for active authorized work.");
  const id = crypto.randomUUID();
  const findingCode = `F-${id.slice(0, 8).toUpperCase()}`;
  const now = Date.now();
  const results = await db.batch([
    db.prepare(`INSERT INTO security_findings
      (id, engagement_id, finding_code, title, weakness_id, category, severity, confidence,
       summary, impact, recommendation, severity_rationale, state, created_by, created_at, updated_at)
      SELECT ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'draft', ?, ?, ? WHERE EXISTS (
        SELECT 1 FROM security_engagements WHERE id = ? AND status = 'active')`)
      .bind(id, options.engagementId, findingCode, details.title, details.weaknessId, details.category, details.severity, details.confidence, details.summary, details.impact, details.recommendation, details.severityRationale, options.actorEmail, now, now, options.engagementId),
    db.prepare(`INSERT INTO security_finding_events (id, finding_id, event_type, actor_email, detail_json, created_at)
      SELECT ?, ?, 'finding.drafted', ?, '{}', ? WHERE EXISTS (
        SELECT 1 FROM security_findings WHERE id = ? AND state = 'draft')`)
      .bind(crypto.randomUUID(), id, options.actorEmail, now, id),
  ]);
  if (Number(results[0]?.meta?.changes ?? 0) !== 1 || Number(results[1]?.meta?.changes ?? 0) !== 1) throw new HttpProblem(409, "finding_create_conflict", "The engagement changed while the draft finding was being recorded.");
  const row = await db.prepare(`${findingSelect} WHERE f.id = ? LIMIT 1`).bind(id).first<FindingView>();
  if (!row) throw new HttpProblem(503, "finding_unavailable", "The draft finding could not be read after creation.");
  return row;
}

export async function updateDraftFinding(options: { id: string; actorEmail: string; body: unknown }) {
  if (!idPattern.test(options.id) || !isRecord(options.body) || options.body.action !== "update_draft") throw new HttpProblem(422, "validation_failed", "Choose a supported finding action.");
  const details = validateFinding(Object.fromEntries(Object.entries(options.body).filter(([key]) => key !== "action")));
  const db = await getDatabase();
  const row = await db.prepare(`${findingSelect} WHERE f.id = ? LIMIT 1`).bind(options.id).first<FindingView>();
  if (!row) throw new HttpProblem(404, "finding_not_found", "The finding was not found.");
  if (row.state !== "draft") throw new HttpProblem(409, "finding_not_editable", "Confirmed finding details are versioned and cannot be edited in place.");
  return applyFindingUpdate({ db, row, actorEmail: options.actorEmail, state: "draft", eventType: "finding.draft_updated", eventDetails: { fieldsUpdated: true }, details });
}

type FindingUpdateOptions = {
  db: Awaited<ReturnType<typeof getDatabase>>;
  row: FindingView;
  actorEmail: string;
  state: string;
  eventType: string;
  eventDetails: Record<string, unknown>;
  details?: ReturnType<typeof validateFinding>;
  confirmed?: { evidenceReference: string };
};

async function applyFindingUpdate(options: FindingUpdateOptions) {
  const now = Date.now();
  const d = options.details;
  const update = d
    ? `UPDATE security_findings SET title = ?, weakness_id = ?, category = ?, severity = ?, confidence = ?, summary = ?, impact = ?, recommendation = ?, severity_rationale = ?, updated_at = ?, version = version + 1 WHERE id = ? AND state = ? AND version = ?`
    : options.confirmed
      ? `UPDATE security_findings SET state = ?, confirmed_by = ?, evidence_reference = ?, confirmed_at = ?, updated_at = ?, version = version + 1 WHERE id = ? AND state = ? AND version = ? AND created_by != ?`
      : `UPDATE security_findings SET state = ?, updated_at = ?, version = version + 1 WHERE id = ? AND state = ? AND version = ?`;
  const updateStatement = d
    ? options.db.prepare(update).bind(d.title, d.weaknessId, d.category, d.severity, d.confidence, d.summary, d.impact, d.recommendation, d.severityRationale, now, options.row.id, options.state, options.row.version)
    : options.confirmed
      ? options.db.prepare(update).bind(options.state, options.actorEmail, options.confirmed.evidenceReference, now, now, options.row.id, options.row.state, options.row.version, options.actorEmail)
      : options.db.prepare(update).bind(options.state, now, options.row.id, options.row.state, options.row.version);
  const results = await options.db.batch([
    updateStatement,
    options.db.prepare(`INSERT INTO security_finding_events (id, finding_id, event_type, actor_email, detail_json, created_at)
      SELECT ?, ?, ?, ?, ?, ? WHERE EXISTS (SELECT 1 FROM security_findings WHERE id = ? AND updated_at = ? AND version = ?)`)
      .bind(crypto.randomUUID(), options.row.id, options.eventType, options.actorEmail, JSON.stringify(options.eventDetails), now, options.row.id, now, options.row.version + 1),
  ]);
  if (Number(results[0]?.meta?.changes ?? 0) !== 1 || Number(results[1]?.meta?.changes ?? 0) !== 1) {
    throw new HttpProblem(409, "finding_update_conflict", "The finding changed while the action was being applied. Reload and review the current state.");
  }
  const result = await options.db.prepare(`${findingSelect} WHERE f.id = ? LIMIT 1`).bind(options.row.id).first<FindingView>();
  if (!result) throw new HttpProblem(503, "finding_unavailable", "The updated finding could not be read.");
  return result;
}

export async function adminUpdateFinding(options: { id: string; actorEmail: string; body: unknown }) {
  if (!idPattern.test(options.id) || !isRecord(options.body) || typeof options.body.action !== "string") throw new HttpProblem(422, "validation_failed", "Choose a supported finding action.");
  if (options.body.action === "update_draft") return updateDraftFinding(options);
  const db = await getDatabase();
  const row = await db.prepare(`${findingSelect} WHERE f.id = ? LIMIT 1`).bind(options.id).first<FindingView>();
  if (!row) throw new HttpProblem(404, "finding_not_found", "The finding was not found.");
  const action = options.body.action;
  if (action === "confirm") {
    exactKeys(options.body, ["action", "evidenceReference"]);
    if (row.state !== "draft") throw new HttpProblem(409, "finding_transition_invalid", "Only a draft finding can be independently confirmed.");
    if (options.actorEmail === row.createdBy) throw new HttpProblem(409, "independent_review_required", "The finding author cannot independently confirm the finding.");
    const evidenceReference = parseEvidenceReference(options.body.evidenceReference);
    return applyFindingUpdate({ db, row, actorEmail: options.actorEmail, state: "confirmed", eventType: "finding.confirmed", eventDetails: { evidenceReference, independentReview: true }, confirmed: { evidenceReference } });
  }
  const transition = {
    start_remediation: { from: ["confirmed"], to: "remediation", event: "finding.remediation_started", ref: false },
    start_retest: { from: ["remediation"], to: "retest", event: "finding.retest_started", ref: true },
    pass_retest: { from: ["retest"], to: "resolved", event: "finding.retest_passed", ref: true },
    fail_retest: { from: ["retest"], to: "remediation", event: "finding.retest_failed", ref: true },
    request_risk_acceptance: { from: ["confirmed", "remediation", "retest"], to: "risk_pending", event: "finding.risk_acceptance_requested", ref: false },
    withdraw: { from: ["draft", "confirmed"], to: "withdrawn", event: "finding.withdrawn", ref: false },
  } as const;
  if (!(action in transition)) throw new HttpProblem(422, "unsupported_finding_action", "This finding action is not supported.");
  const next = transition[action as keyof typeof transition];
  exactKeys(options.body, next.ref ? ["action", "evidenceReference", "note"] : ["action", "note"]);
  if (!next.from.includes(row.state as never)) throw new HttpProblem(409, "finding_transition_invalid", "The finding cannot move to that state from its current state.");
  if (action === "pass_retest" && (options.actorEmail === row.createdBy || options.actorEmail === row.confirmedBy)) throw new HttpProblem(409, "independent_retest_required", "Retest resolution requires a reviewer independent of the original finding and confirmation.");
  const note = text(options.body.note, "transition rationale", 12, 2000);
  const evidenceReference = next.ref ? parseEvidenceReference(options.body.evidenceReference) : null;
  const saved = action === "request_risk_acceptance"
    ? await requestRiskAcceptance({ db, row, actorEmail: options.actorEmail, note })
    : evidenceReference
    ? await applyFindingUpdate({ db, row, actorEmail: options.actorEmail, state: next.to, eventType: next.event, eventDetails: { note, evidenceReference } })
    : await applyFindingUpdate({ db, row, actorEmail: options.actorEmail, state: next.to, eventType: next.event, eventDetails: { note } });
  return saved;
}

async function requestRiskAcceptance(options: { db: Awaited<ReturnType<typeof getDatabase>>; row: FindingView; actorEmail: string; note: string }) {
  const now = Date.now();
  const results = await options.db.batch([
    options.db.prepare(`UPDATE security_findings SET state = 'risk_pending', risk_previous_state = ?, updated_at = ?, version = version + 1
      WHERE id = ? AND state = ? AND version = ?`)
      .bind(options.row.state, now, options.row.id, options.row.state, options.row.version),
    options.db.prepare(`INSERT INTO security_finding_events (id, finding_id, event_type, actor_email, detail_json, created_at)
      SELECT ?, ?, 'finding.risk_acceptance_requested', ?, ?, ? WHERE EXISTS (
        SELECT 1 FROM security_findings WHERE id = ? AND updated_at = ? AND version = ?)`)
      .bind(crypto.randomUUID(), options.row.id, options.actorEmail, JSON.stringify({ note: options.note }), now, options.row.id, now, options.row.version + 1),
  ]);
  if (Number(results[0]?.meta?.changes ?? 0) !== 1 || Number(results[1]?.meta?.changes ?? 0) !== 1) throw new HttpProblem(409, "finding_update_conflict", "The finding changed while risk acceptance was being requested.");
  const result = await options.db.prepare(`${findingSelect} WHERE f.id = ? LIMIT 1`).bind(options.row.id).first<FindingView>();
  if (!result) throw new HttpProblem(503, "finding_unavailable", "The updated finding could not be read.");
  return result;
}

export async function listAdminFindings(limit = 200): Promise<FindingView[]> {
  const db = await getDatabase();
  const result = await db.prepare(`${findingSelect} ORDER BY f.updated_at DESC, f.id DESC LIMIT ?`)
    .bind(Math.max(1, Math.min(200, Math.trunc(limit)))).all<FindingView>();
  return result.results ?? [];
}

export async function listCustomerFindings(engagementId: string, accountId: string): Promise<CustomerFinding[]> {
  if (!idPattern.test(engagementId)) throw new HttpProblem(400, "invalid_engagement_id", "The engagement identifier is invalid.");
  const db = await getDatabase();
  const owner = await db.prepare(`SELECT 1 AS allowed FROM security_engagements e
    JOIN security_projects p ON p.id = e.project_id
    JOIN security_organization_members m ON m.organization_id = p.organization_id
    WHERE e.id = ? AND m.account_id = ? LIMIT 1`)
    .bind(engagementId, accountId).first<{ allowed: number }>();
  if (!owner) throw new HttpProblem(404, "engagement_not_found", "The private engagement was not found.");
  const result = await db.prepare(`SELECT f.id, f.engagement_id AS engagementId,
      f.finding_code AS findingCode, f.title, f.weakness_id AS weaknessId,
      f.category, f.severity, f.confidence, f.summary, f.impact,
      f.recommendation, f.severity_rationale AS severityRationale, f.state,
      f.created_at AS createdAt, f.updated_at AS updatedAt, f.confirmed_at AS confirmedAt,
      f.risk_accepted_at AS riskAcceptedAt,
      e.service_area AS serviceArea, e.ecosystem
    FROM security_findings f
    JOIN security_engagements e ON e.id = f.engagement_id
    JOIN security_projects p ON p.id = e.project_id
    JOIN security_organization_members m ON m.organization_id = p.organization_id
    WHERE f.engagement_id = ? AND m.account_id = ?
      AND f.state IN ('confirmed','remediation','retest','resolved','risk_pending','accepted_risk')
    ORDER BY f.created_at ASC, f.finding_code ASC`)
    .bind(engagementId, accountId).all<CustomerFinding>();
  return result.results ?? [];
}

export async function decideFindingRisk(options: { engagementId: string; findingId: string; accountId: string; accepted: boolean; note: string }) {
  if (!idPattern.test(options.engagementId) || !idPattern.test(options.findingId) || typeof options.accepted !== "boolean") throw new HttpProblem(422, "validation_failed", "Provide the engagement, finding, and explicit risk decision.");
  const note = text(options.note, "risk decision rationale", 12, 2000);
  const db = await getDatabase();
  const row = await db.prepare(`${findingSelect} JOIN security_organization_members m ON m.organization_id = p.organization_id WHERE f.id = ? AND f.engagement_id = ? AND m.account_id = ? AND m.role IN ('owner','admin') LIMIT 1`)
    .bind(options.findingId, options.engagementId, options.accountId).first<FindingView>();
  if (!row) throw new HttpProblem(404, "finding_not_found", "The private finding was not found.");
  if (row.state !== "risk_pending" || !row.riskPreviousState) throw new HttpProblem(409, "risk_decision_not_pending", "This finding is not awaiting a customer risk decision.");
  const now = Date.now();
  const nextState = options.accepted ? "accepted_risk" : row.riskPreviousState;
  const results = await db.batch([
    db.prepare(`UPDATE security_findings SET state = ?, risk_previous_state = NULL,
      risk_accepted_by_account_id = ?, risk_accepted_at = ?, updated_at = ?, version = version + 1
      WHERE id = ? AND engagement_id = ? AND state = 'risk_pending' AND version = ?
        AND EXISTS (SELECT 1 FROM security_projects p JOIN security_organization_members m ON m.organization_id = p.organization_id WHERE p.id = (
          SELECT project_id FROM security_engagements WHERE id = ?) AND m.account_id = ? AND m.role IN ('owner','admin'))`)
      .bind(nextState, options.accepted ? options.accountId : null, options.accepted ? now : null, now, options.findingId, options.engagementId, row.version, options.engagementId, options.accountId),
    db.prepare(`INSERT INTO security_finding_events (id, finding_id, event_type, actor_account_hash, actor_email, detail_json, created_at)
      SELECT ?, ?, ?, ?, 'customer', ?, ? WHERE EXISTS (
        SELECT 1 FROM security_findings WHERE id = ? AND updated_at = ? AND version = ?)`)
      .bind(crypto.randomUUID(), options.findingId, options.accepted ? "finding.risk_accepted" : "finding.risk_declined", await sha256Hex(options.accountId), JSON.stringify({ note }), now, options.findingId, now, row.version + 1),
  ]);
  if (Number(results[0]?.meta?.changes ?? 0) !== 1 || Number(results[1]?.meta?.changes ?? 0) !== 1) throw new HttpProblem(409, "finding_update_conflict", "The finding changed while your risk decision was being recorded.");
  return listCustomerFindings(options.engagementId, options.accountId);
}

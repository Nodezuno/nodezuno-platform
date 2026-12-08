import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";
import { createEngagement, createProject } from "../lib/server/engagements/index.ts";
import { adminUpdateFinding, createDraftFinding, decideFindingRisk, listAdminFindings, listCustomerFindings } from "../lib/server/findings/index.ts";
import { approveSecurityReport, createReportDraft, grantReportPublicationConsent, listCustomerReports, listPublicReport, publishConsentedReport, revokeReportPublication } from "../lib/server/reports/index.ts";
import { closeSqliteDatabase } from "../lib/server/sqlite-database.ts";
import { migrateSqlite } from "../scripts/migrate-sqlite.mjs";

const managedEnvironment = ["NODEZUNO_RUNTIME", "NODEZUNO_DATABASE_DRIVER", "NODEZUNO_SQLITE_PATH", "RATE_LIMIT_SECRET"];

test("security finding drafts require independent evidence review and owner access", async () => {
  const directory = await mkdtemp(path.join(tmpdir(), "nodezuno-findings-"));
  const pathname = path.join(directory, "nodezuno.sqlite");
  const previous = Object.fromEntries(managedEnvironment.map((name) => [name, process.env[name]]));
  try {
    process.env.NODEZUNO_RUNTIME = "container";
    process.env.NODEZUNO_DATABASE_DRIVER = "sqlite";
    process.env.NODEZUNO_SQLITE_PATH = pathname;
    process.env.RATE_LIMIT_SECRET = "security-findings-workflow-rate-limit-secret-strong-enough";
    await migrateSqlite({ pathname });

    const owner = "account-findings-owner";
    const { getDatabase } = await import("../lib/server/database-binding.ts");
    const db = await getDatabase();
    await db.prepare(`INSERT INTO auth_users (id, name, email, email_verified, created_at, updated_at) VALUES (?, ?, ?, 1, ?, ?)`)
      .bind(owner, owner, `${owner}@example.test`, Date.now(), Date.now()).run();
    const project = (await createProject({ accountId: owner, key: "finding-project-idempotency-key-0001", body: { name: "Example Protocol", summary: "Private test project for the findings workflow." } })).project;
    const engagement = (await createEngagement({
      accountId: owner, key: "finding-engagement-idempotency-0001",
      body: { projectId: project.id, serviceArea: "smart_contract", ecosystem: "Ethereum / Solidity", scope: "Review the bounded smart contract system, access controls, accounting invariants, and related integration assumptions.", authorizationAttested: true },
    })).engagement;
    const draftDetails = {
      title: "Missing authorization on emergency configuration",
      weaknessId: "CWE-862",
      category: "access_control",
      severity: "high",
      confidence: "high",
      summary: "A privileged configuration method can be called by an account that does not satisfy the documented operator authorization policy.",
      impact: "An unauthorized caller could change configuration and affect the security assumptions of the protocol.",
      recommendation: "Enforce the documented role check before applying configuration changes and add negative authorization tests.",
      severityRationale: "High severity assumes the method changes security-sensitive parameters and is reachable on the assessed deployment.",
    };
    await assert.rejects(createDraftFinding({ engagementId: engagement.id, actorEmail: "author@nodezuno.com", body: draftDetails }), (error) => error?.status === 409 && error?.code === "engagement_not_active");
    const now = Date.now();
    await db.prepare(`UPDATE security_engagements SET status = 'active',
      authorization_state = 'verified', authorization_reviewed_at = ?, authorization_reviewed_by = 'operator@nodezuno.com', authorization_reference = 'authorization-record-2026-0001',
      agreement_reviewed_at = ?, agreement_reviewed_by = 'operator@nodezuno.com', agreement_reference = 'agreement-record-2026-0001',
      quote_json = '{}', quote_hash = ?, quote_version = 1, quote_expires_at = ?,
      accepted_at = ?, accepted_by_account_id = ?, active_started_at = ? WHERE id = ?`)
      .bind(now, now, "a".repeat(64), now + 86_400_000, now, owner, now, engagement.id).run();

    const draft = await createDraftFinding({ engagementId: engagement.id, actorEmail: "author@nodezuno.com", body: draftDetails });
    assert.equal(draft.state, "draft");
    assert.equal((await listCustomerFindings(engagement.id, owner)).length, 0);
    await assert.rejects(listCustomerFindings(engagement.id, "different-account"), (error) => error?.status === 404);
    await assert.rejects(adminUpdateFinding({ id: draft.id, actorEmail: "author@nodezuno.com", body: { action: "confirm", evidenceReference: "evidence-record-2026-0001" } }), (error) => error?.status === 409 && error?.code === "independent_review_required");
    await assert.rejects(adminUpdateFinding({ id: draft.id, actorEmail: "reviewer@nodezuno.com", body: { action: "confirm", evidenceReference: "https://example.com/evidence" } }), (error) => error?.status === 422 && error?.code === "validation_failed");

    const confirmed = await adminUpdateFinding({ id: draft.id, actorEmail: "reviewer@nodezuno.com", body: { action: "confirm", evidenceReference: "evidence-record-2026-0001" } });
    assert.equal(confirmed.state, "confirmed");
    assert.equal(confirmed.confirmedBy, "reviewer@nodezuno.com");
    const customerFindings = await listCustomerFindings(engagement.id, owner);
    assert.equal(customerFindings.length, 1);
    assert.equal(customerFindings[0].findingCode, draft.findingCode);
    assert.equal(Object.hasOwn(customerFindings[0], "evidenceReference"), false);
    assert.equal(Object.hasOwn(customerFindings[0], "createdBy"), false);
    assert.equal(Object.hasOwn(customerFindings[0], "confirmedBy"), false);

    const remediationResults = await Promise.allSettled([
      adminUpdateFinding({ id: draft.id, actorEmail: "operator-a@nodezuno.com", body: { action: "start_remediation", note: "Remediation plan recorded for the affected access control." } }),
      adminUpdateFinding({ id: draft.id, actorEmail: "operator-b@nodezuno.com", body: { action: "start_remediation", note: "A conflicting remediation update should fail safely." } }),
    ]);
    assert.equal(remediationResults.filter((result) => result.status === "fulfilled").length, 1);
    assert.equal(remediationResults.filter((result) => result.status === "rejected").length, 1);
    assert.equal((await listCustomerFindings(engagement.id, owner))[0].state, "remediation");
    await adminUpdateFinding({ id: draft.id, actorEmail: "operator@nodezuno.com", body: { action: "start_retest", evidenceReference: "patch-record-2026-0001", note: "A bounded remediation is ready for independent verification." } });
    await adminUpdateFinding({ id: draft.id, actorEmail: "reviewer@nodezuno.com", body: { action: "fail_retest", evidenceReference: "retest-record-2026-0001", note: "The original behavior remained reproducible under the documented test." } });
    await adminUpdateFinding({ id: draft.id, actorEmail: "operator@nodezuno.com", body: { action: "start_retest", evidenceReference: "patch-record-2026-0002", note: "A second remediation is ready for independent verification." } });
    await assert.rejects(adminUpdateFinding({ id: draft.id, actorEmail: "reviewer@nodezuno.com", body: { action: "pass_retest", evidenceReference: "retest-record-2026-0002", note: "This reviewer confirmed the original issue." } }), (error) => error?.status === 409 && error?.code === "independent_retest_required");
    const resolved = await adminUpdateFinding({ id: draft.id, actorEmail: "independent@nodezuno.com", body: { action: "pass_retest", evidenceReference: "retest-record-2026-0002", note: "Independent retest passed against the recorded remediation." } });
    assert.equal(resolved.state, "resolved");
    assert.equal((await listAdminFindings()).length, 1);
    await assert.rejects(db.prepare("UPDATE security_finding_events SET event_type = 'tampered' WHERE finding_id = ?").bind(draft.id).run(), /immutable/);

    const riskFinding = await createDraftFinding({ engagementId: engagement.id, actorEmail: "author@nodezuno.com", body: { ...draftDetails, title: "Documented residual oracle manipulation risk" } });
    await adminUpdateFinding({ id: riskFinding.id, actorEmail: "reviewer@nodezuno.com", body: { action: "confirm", evidenceReference: "oracle-evidence-record-0001" } });
    await adminUpdateFinding({ id: riskFinding.id, actorEmail: "operator@nodezuno.com", body: { action: "request_risk_acceptance", note: "A residual risk requires explicit customer decision before closeout." } });
    assert.equal((await listCustomerFindings(engagement.id, owner)).find((item) => item.id === riskFinding.id)?.state, "risk_pending");
    await assert.rejects(decideFindingRisk({ engagementId: engagement.id, findingId: riskFinding.id, accountId: "different-account", accepted: true, note: "I accept this risk for another account." }), (error) => error?.status === 404);
    await decideFindingRisk({ engagementId: engagement.id, findingId: riskFinding.id, accountId: owner, accepted: false, note: "The proposed residual risk is not accepted; remediation should continue." });
    assert.equal((await listCustomerFindings(engagement.id, owner)).find((item) => item.id === riskFinding.id)?.state, "confirmed");
    await adminUpdateFinding({ id: riskFinding.id, actorEmail: "operator@nodezuno.com", body: { action: "request_risk_acceptance", note: "The residual risk remains; please review the current scope and impact." } });
    const acceptedRisks = await decideFindingRisk({ engagementId: engagement.id, findingId: riskFinding.id, accountId: owner, accepted: true, note: "I accept this documented risk for the covered engagement scope." });
    const acceptedRisk = acceptedRisks.find((item) => item.id === riskFinding.id);
    assert.equal(acceptedRisk?.state, "accepted_risk");
    assert.ok(acceptedRisk?.riskAcceptedAt);
    const decisionEvent = await db.prepare(`SELECT actor_account_hash FROM security_finding_events
      WHERE finding_id = ? AND event_type = 'finding.risk_accepted' ORDER BY created_at DESC LIMIT 1`).bind(riskFinding.id).first();
    assert.match(decisionEvent.actor_account_hash, /^[0-9a-f]{64}$/);
    assert.equal(decisionEvent.actor_account_hash.includes(owner), false);

    const reportDraft = await createReportDraft({
      engagementId: engagement.id,
      actorEmail: "report-author@nodezuno.com",
      body: { title: "Example Protocol security assessment", bodyMarkdown: "## Scope and context\n\nThis report describes a bounded assessment, its assumptions, limitations, methods, and coverage. The included finding snapshot records the independently confirmed issues for this engagement." },
    });
    assert.equal(reportDraft.state, "draft");
    assert.equal((await listCustomerReports(engagement.id, owner)).length, 0);
    await assert.rejects(approveSecurityReport({ id: reportDraft.id, actorEmail: "report-author@nodezuno.com" }), (error) => error?.code === "independent_report_review_required");
    const approvedReport = await approveSecurityReport({ id: reportDraft.id, actorEmail: "report-reviewer@nodezuno.com" });
    assert.equal(approvedReport.state, "approved");
    assert.equal((await listCustomerReports(engagement.id, owner)).length, 1);
    await assert.rejects(grantReportPublicationConsent({ id: reportDraft.id, accountId: "different-account", consent: true }), (error) => error?.status === 404);
    await assert.rejects(listPublicReport(reportDraft.id), (error) => error?.status === 404);
    await grantReportPublicationConsent({ id: reportDraft.id, accountId: owner, consent: true });
    await assert.rejects(listPublicReport(reportDraft.id), (error) => error?.status === 404);
    const publication = await publishConsentedReport({ id: reportDraft.id, actorEmail: "publisher@nodezuno.com" });
    assert.equal(publication.published, true);
    const publicReport = await listPublicReport(reportDraft.id);
    assert.equal(publicReport.contentHash, reportDraft.contentHash);
    assert.equal(Object.hasOwn(publicReport, "engagementId"), false);
    assert.equal(Object.hasOwn(publicReport, "findingSetHash"), false);
    await assert.rejects(db.prepare("UPDATE security_reports SET body_markdown = 'tampered' WHERE id = ?").bind(reportDraft.id).run(), /immutable/);
    await revokeReportPublication({ id: reportDraft.id, accountId: owner });
    await assert.rejects(listPublicReport(reportDraft.id), (error) => error?.status === 404);
  } finally {
    closeSqliteDatabase(pathname);
    for (const [name, value] of Object.entries(previous)) {
      if (value === undefined) delete process.env[name];
      else process.env[name] = value;
    }
    await rm(directory, { recursive: true, force: true });
  }
});

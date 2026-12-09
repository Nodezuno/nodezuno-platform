import { sql } from "drizzle-orm";
import {
  check,
  index,
  integer,
  primaryKey,
  sqliteTable,
  text,
  uniqueIndex,
} from "drizzle-orm/sqlite-core";

export const authUsers = sqliteTable(
  "auth_users",
  {
    id: text("id").primaryKey(),
    name: text("name").notNull(),
    email: text("email").notNull(),
    emailVerified: integer("email_verified", { mode: "boolean" })
      .notNull()
      .default(false),
    twoFactorEnabled: integer("two_factor_enabled", { mode: "boolean" })
      .notNull()
      .default(false),
    image: text("image"),
    createdAt: integer("created_at", { mode: "timestamp" }).notNull(),
    updatedAt: integer("updated_at", { mode: "timestamp" }).notNull(),
  },
  (table) => [
    uniqueIndex("auth_users_email_unique").on(table.email),
    index("auth_users_created_idx").on(table.createdAt),
  ],
);

export const submissions = sqliteTable(
  "submissions",
  {
    id: text("id").primaryKey(),
    kind: text("kind").notNull(),
    status: text("status").notNull().default("received"),
    name: text("name").notNull(),
    email: text("email").notNull(),
    emailHash: text("email_hash").notNull(),
    company: text("company").notNull(),
    teamType: text("team_type").notNull(),
    message: text("message").notNull(),
    sourcePath: text("source_path").notNull(),
    metadataJson: text("metadata_json").notNull().default("{}"),
    consentVersion: text("consent_version").notNull(),
    consentedAt: integer("consented_at").notNull(),
    submittedByAccountId: text("submitted_by_account_id").references(
      () => authUsers.id,
      { onDelete: "set null" },
    ),
    submittedByEmail: text("submitted_by_email"),
    idempotencyKey: text("idempotency_key").notNull(),
    requestHash: text("request_hash").notNull(),
    ipHash: text("ip_hash").notNull(),
    userAgentHash: text("user_agent_hash"),
    createdAt: integer("created_at").notNull(),
    updatedAt: integer("updated_at").notNull(),
    expiresAt: integer("expires_at").notNull(),
  },
  (table) => [
    check(
      "submissions_kind_check",
      sql`${table.kind} IN ('sales', 'workspace_access', 'support', 'startup_program', 'press', 'career_interest', 'security_contact', 'event_interest')`,
    ),
    check(
      "submissions_status_check",
      sql`${table.status} IN ('received', 'reviewing', 'closed', 'spam')`,
    ),
    uniqueIndex("submissions_kind_idempotency_unique").on(
      table.kind,
      table.idempotencyKey,
    ),
    index("submissions_status_created_idx").on(
      table.status,
      table.createdAt,
    ),
    index("submissions_email_created_idx").on(
      table.emailHash,
      table.createdAt,
    ),
    index("submissions_account_created_idx").on(
      table.submittedByAccountId,
      table.createdAt,
    ),
    index("submissions_expiry_idx").on(table.expiresAt),
  ],
);

export const submissionEvents = sqliteTable(
  "submission_events",
  {
    id: text("id").primaryKey(),
    submissionId: text("submission_id")
      .notNull()
      .references(() => submissions.id, { onDelete: "cascade" }),
    eventType: text("event_type").notNull(),
    actorEmail: text("actor_email"),
    detailJson: text("detail_json").notNull().default("{}"),
    createdAt: integer("created_at").notNull(),
  },
  (table) => [
    uniqueIndex("submission_events_received_unique")
      .on(table.submissionId)
      .where(sql`${table.eventType} = 'received'`),
    index("submission_events_submission_created_idx").on(
      table.submissionId,
      table.createdAt,
    ),
  ],
);

export const securityOrganizations = sqliteTable(
  "security_organizations",
  {
    id: text("id").primaryKey(),
    name: text("name").notNull(),
    kind: text("kind").notNull().default("shared"),
    createdByAccountId: text("created_by_account_id").references(
      () => authUsers.id, { onDelete: "set null" },
    ),
    idempotencyKey: text("idempotency_key"),
    requestHash: text("request_hash"),
    createdAt: integer("created_at").notNull(),
    updatedAt: integer("updated_at").notNull(),
  },
  (table) => [
    check("security_organizations_kind_check", sql`${table.kind} IN ('personal','shared')`),
    check("security_organizations_name_check", sql`length(${table.name}) BETWEEN 2 AND 160`),
    check("security_organizations_idempotency_check", sql`(${table.idempotencyKey} IS NULL AND ${table.requestHash} IS NULL) OR (${table.kind} = 'shared' AND length(${table.idempotencyKey}) BETWEEN 16 AND 128 AND length(${table.requestHash}) = 64 AND ${table.requestHash} NOT GLOB '*[^a-f0-9]*')`),
    uniqueIndex("security_organizations_create_idempotency_unique").on(table.createdByAccountId, table.idempotencyKey),
    uniqueIndex("security_organizations_personal_owner_unique").on(table.createdByAccountId).where(sql`${table.kind} = 'personal'`),
    index("security_organizations_creator_created_idx").on(table.createdByAccountId, table.createdAt),
  ],
);

export const securityOrganizationMembers = sqliteTable(
  "security_organization_members",
  {
    organizationId: text("organization_id").notNull().references(
      () => securityOrganizations.id, { onDelete: "restrict" },
    ),
    accountId: text("account_id").notNull().references(
      () => authUsers.id, { onDelete: "cascade" },
    ),
    role: text("role").notNull(),
    invitedByAccountId: text("invited_by_account_id").references(
      () => authUsers.id, { onDelete: "set null" },
    ),
    joinedAt: integer("joined_at").notNull(),
  },
  (table) => [
    check("security_organization_members_role_check", sql`${table.role} IN ('owner','admin','member')`),
    uniqueIndex("security_organization_members_org_account_unique").on(table.organizationId, table.accountId),
    index("security_organization_members_account_joined_idx").on(table.accountId, table.joinedAt),
  ],
);

export const securityOrganizationInvitations = sqliteTable(
  "security_organization_invitations",
  {
    id: text("id").primaryKey(),
    organizationId: text("organization_id").notNull().references(
      () => securityOrganizations.id, { onDelete: "restrict" },
    ),
    tokenHash: text("token_hash").notNull(),
    role: text("role").notNull().default("member"),
    createdByAccountId: text("created_by_account_id").notNull().references(
      () => authUsers.id, { onDelete: "cascade" },
    ),
    createdAt: integer("created_at").notNull(),
    expiresAt: integer("expires_at").notNull(),
    acceptedAt: integer("accepted_at"),
    acceptedByAccountId: text("accepted_by_account_id").references(
      () => authUsers.id, { onDelete: "set null" },
    ),
    revokedAt: integer("revoked_at"),
  },
  (table) => [
    check("security_organization_invitations_token_check", sql`length(${table.tokenHash}) = 64 AND ${table.tokenHash} NOT GLOB '*[^a-f0-9]*'`),
    check("security_organization_invitations_role_check", sql`${table.role} = 'member'`),
    check("security_organization_invitations_expiry_check", sql`${table.expiresAt} > ${table.createdAt}`),
    check("security_organization_invitations_acceptance_check", sql`(${table.acceptedAt} IS NULL AND ${table.acceptedByAccountId} IS NULL) OR (${table.acceptedAt} IS NOT NULL AND ${table.acceptedByAccountId} IS NOT NULL)`),
    check("security_organization_invitations_revoked_check", sql`${table.revokedAt} IS NULL OR ${table.acceptedAt} IS NULL`),
    uniqueIndex("security_organization_invitations_token_unique").on(table.tokenHash),
    index("security_organization_invitations_active_idx").on(table.organizationId, table.expiresAt, table.acceptedAt, table.revokedAt),
  ],
);

export const securityOrganizationEvents = sqliteTable(
  "security_organization_events",
  {
    id: text("id").primaryKey(),
    organizationId: text("organization_id").notNull().references(
      () => securityOrganizations.id, { onDelete: "restrict" },
    ),
    actorAccountId: text("actor_account_id").references(
      () => authUsers.id, { onDelete: "set null" },
    ),
    eventType: text("event_type").notNull(),
    detailJson: text("detail_json").notNull().default("{}"),
    createdAt: integer("created_at").notNull(),
  },
  (table) => [
    index("security_organization_events_org_created_idx").on(table.organizationId, table.createdAt),
  ],
);

export const securityProjects = sqliteTable(
  "security_projects",
  {
    id: text("id").primaryKey(),
    ownerAccountId: text("owner_account_id").notNull(),
    organizationId: text("organization_id").references(
      () => securityOrganizations.id, { onDelete: "restrict" },
    ),
    name: text("name").notNull(),
    summary: text("summary").notNull(),
    state: text("state").notNull().default("active"),
    idempotencyKey: text("idempotency_key").notNull(),
    requestHash: text("request_hash").notNull(),
    createdAt: integer("created_at").notNull(),
    updatedAt: integer("updated_at").notNull(),
  },
  (table) => [
    uniqueIndex("security_projects_owner_idempotency_unique").on(
      table.ownerAccountId,
      table.idempotencyKey,
    ),
    uniqueIndex("security_projects_org_idempotency_unique").on(
      table.organizationId,
      table.idempotencyKey,
    ),
    index("security_projects_organization_created_idx").on(
      table.organizationId,
      table.createdAt,
    ),
    index("security_projects_owner_created_idx").on(
      table.ownerAccountId,
      table.createdAt,
    ),
    index("security_projects_owner_created_idx").on(
      table.ownerAccountId,
      table.createdAt,
    ),
  ],
);

export const securityWatchlists = sqliteTable(
  "security_watchlists",
  {
    id: text("id").primaryKey(),
    ownerAccountId: text("owner_account_id").notNull().references(
      () => authUsers.id, { onDelete: "cascade" },
    ),
    label: text("label").notNull(),
    network: text("network").notNull(),
    targetType: text("target_type").notNull(),
    targetValue: text("target_value").notNull(),
    notes: text("notes").notNull().default(""),
    idempotencyKey: text("idempotency_key").notNull(),
    requestHash: text("request_hash").notNull(),
    createdAt: integer("created_at").notNull(),
  },
  (table) => [
    check("security_watchlists_target_type_check", sql`${table.targetType} IN ('address','contract','domain','transaction','project','package','other')`),
    uniqueIndex("security_watchlists_owner_idempotency_unique").on(table.ownerAccountId, table.idempotencyKey),
    uniqueIndex("security_watchlists_owner_target_unique").on(table.ownerAccountId, table.network, table.targetType, table.targetValue),
    index("security_watchlists_owner_created_idx").on(table.ownerAccountId, table.createdAt),
  ],
);

export const securityIntelligenceAdvisories = sqliteTable(
  "security_intelligence_advisories",
  {
    ghsaId: text("ghsa_id").primaryKey(),
    cveId: text("cve_id"),
    summary: text("summary").notNull(),
    severity: text("severity").notNull(),
    publishedAt: text("published_at").notNull(),
    sourceUpdatedAt: text("source_updated_at").notNull(),
    sourceReviewedAt: text("source_reviewed_at"),
    withdrawnAt: text("withdrawn_at"),
    packagesJson: text("packages_json").notNull(),
    sourceUrl: text("source_url").notNull(),
    recordSha256: text("record_sha256").notNull(),
    retrievedAt: integer("retrieved_at").notNull(),
  },
  (table) => [
    check("security_intelligence_advisories_severity_check", sql`${table.severity} IN ('unknown','low','medium','high','critical')`),
    index("security_intelligence_advisories_updated_idx").on(table.sourceUpdatedAt, table.ghsaId),
  ],
);

export const securityIntelligenceSyncRuns = sqliteTable(
  "security_intelligence_sync_runs",
  {
    runId: text("run_id").primaryKey(),
    source: text("source").notNull(),
    status: text("status").notNull(),
    scopeJson: text("scope_json").notNull(),
    fetchedCount: integer("fetched_count").notNull().default(0),
    importedCount: integer("imported_count").notNull().default(0),
    startedAt: integer("started_at").notNull(),
    completedAt: integer("completed_at"),
    failureCode: text("failure_code"),
  },
  (table) => [
    check("security_intelligence_sync_runs_source_check", sql`${table.source} = 'github-advisory-database'`),
    check("security_intelligence_sync_runs_status_check", sql`${table.status} IN ('running','complete','failed')`),
    index("security_intelligence_sync_runs_status_idx").on(table.status, table.startedAt),
  ],
);

export const securityEngagements = sqliteTable(
  "security_engagements",
  {
    id: text("id").primaryKey(),
    projectId: text("project_id")
      .notNull()
      .references(() => securityProjects.id, { onDelete: "restrict" }),
    createdByAccountId: text("created_by_account_id").notNull(),
    serviceArea: text("service_area").notNull(),
    ecosystem: text("ecosystem").notNull(),
    scopeText: text("scope_text").notNull(),
    status: text("status").notNull().default("requested"),
    authorizationState: text("authorization_state")
      .notNull()
      .default("customer_attested"),
    authorizationStatement: text("authorization_statement").notNull(),
    authorizationAttestedAt: integer("authorization_attested_at").notNull(),
    authorizationReviewedAt: integer("authorization_reviewed_at"),
    authorizationReviewedBy: text("authorization_reviewed_by"),
    authorizationReference: text("authorization_reference"),
    agreementReviewedAt: integer("agreement_reviewed_at"),
    agreementReviewedBy: text("agreement_reviewed_by"),
    agreementReference: text("agreement_reference"),
    quoteJson: text("quote_json"),
    quoteHash: text("quote_hash"),
    quoteVersion: integer("quote_version").notNull().default(0),
    quoteExpiresAt: integer("quote_expires_at"),
    acceptedAt: integer("accepted_at"),
    acceptedByAccountId: text("accepted_by_account_id"),
    activeStartedAt: integer("active_started_at"),
    idempotencyKey: text("idempotency_key").notNull(),
    requestHash: text("request_hash").notNull(),
    createdAt: integer("created_at").notNull(),
    updatedAt: integer("updated_at").notNull(),
  },
  (table) => [
    uniqueIndex("security_engagements_actor_idempotency_unique").on(
      table.createdByAccountId,
      table.idempotencyKey,
    ),
    index("security_engagement_project_created_idx").on(
      table.projectId,
      table.createdAt,
    ),
    index("security_engagement_status_updated_idx").on(
      table.status,
      table.updatedAt,
    ),
  ],
);

export const securityEngagementEvents = sqliteTable(
  "security_engagement_events",
  {
    id: text("id").primaryKey(),
    engagementId: text("engagement_id")
      .notNull()
      .references(() => securityEngagements.id, { onDelete: "restrict" }),
    eventType: text("event_type").notNull(),
    actorAccountHash: text("actor_account_hash"),
    actorEmail: text("actor_email"),
    detailJson: text("detail_json").notNull().default("{}"),
    createdAt: integer("created_at").notNull(),
  },
  (table) => [
    index("security_engagement_events_engagement_created_idx").on(
      table.engagementId,
      table.createdAt,
    ),
  ],
);

export const securityEngagementMembers = sqliteTable(
  "security_engagement_members",
  {
    engagementId: text("engagement_id").notNull().references(
      () => securityEngagements.id, { onDelete: "cascade" },
    ),
    accountId: text("account_id").notNull().references(
      () => authUsers.id, { onDelete: "cascade" },
    ),
    role: text("role").notNull(),
    grantedByAccountId: text("granted_by_account_id").references(
      () => authUsers.id, { onDelete: "set null" },
    ),
    grantedAt: integer("granted_at").notNull(),
  },
  (table) => [
    check("security_engagement_members_role_check", sql`${table.role} IN ('lead','contributor','viewer')`),
    primaryKey({ columns: [table.engagementId, table.accountId], name: "security_engagement_members_pk" }),
    index("security_engagement_members_account_role_idx").on(table.accountId, table.role, table.engagementId),
  ],
);

export const securityFindings = sqliteTable(
  "security_findings",
  {
    id: text("id").primaryKey(),
    engagementId: text("engagement_id").notNull().references(
      () => securityEngagements.id, { onDelete: "restrict" },
    ),
    findingCode: text("finding_code").notNull(),
    title: text("title").notNull(),
    weaknessId: text("weakness_id").notNull().default(""),
    category: text("category").notNull(),
    severity: text("severity").notNull(),
    confidence: text("confidence").notNull(),
    summary: text("summary").notNull(),
    impact: text("impact").notNull(),
    recommendation: text("recommendation").notNull(),
    severityRationale: text("severity_rationale").notNull(),
    state: text("state").notNull().default("draft"),
    createdBy: text("created_by").notNull(),
    confirmedBy: text("confirmed_by"),
    evidenceReference: text("evidence_reference"),
    riskPreviousState: text("risk_previous_state"),
    riskAcceptedByAccountId: text("risk_accepted_by_account_id"),
    riskAcceptedAt: integer("risk_accepted_at"),
    version: integer("version").notNull().default(1),
    createdAt: integer("created_at").notNull(),
    updatedAt: integer("updated_at").notNull(),
    confirmedAt: integer("confirmed_at"),
  },
  (table) => [
    uniqueIndex("security_findings_engagement_code_unique").on(table.engagementId, table.findingCode),
    index("security_findings_engagement_state_idx").on(table.engagementId, table.state, table.createdAt),
    index("security_findings_state_updated_idx").on(table.state, table.updatedAt),
  ],
);

export const securityFindingEvents = sqliteTable(
  "security_finding_events",
  {
    id: text("id").primaryKey(),
    findingId: text("finding_id").notNull().references(
      () => securityFindings.id, { onDelete: "restrict" },
    ),
    eventType: text("event_type").notNull(),
    actorAccountHash: text("actor_account_hash"),
    actorEmail: text("actor_email").notNull(),
    detailJson: text("detail_json").notNull(),
    createdAt: integer("created_at").notNull(),
  },
  (table) => [index("security_finding_events_finding_created_idx").on(table.findingId, table.createdAt)],
);

export const securityReports = sqliteTable(
  "security_reports",
  {
    id: text("id").primaryKey(),
    engagementId: text("engagement_id").notNull().references(
      () => securityEngagements.id, { onDelete: "restrict" },
    ),
    version: integer("version").notNull(),
    title: text("title").notNull(),
    bodyMarkdown: text("body_markdown").notNull(),
    contentHash: text("content_hash").notNull(),
    findingSetHash: text("finding_set_hash").notNull(),
    state: text("state").notNull().default("draft"),
    createdBy: text("created_by").notNull(),
    approvedBy: text("approved_by"),
    approvedAt: integer("approved_at"),
    createdAt: integer("created_at").notNull(),
    updatedAt: integer("updated_at").notNull(),
  },
  (table) => [
    uniqueIndex("security_reports_engagement_version_unique").on(table.engagementId, table.version),
    index("security_reports_engagement_state_idx").on(table.engagementId, table.state, table.version),
  ],
);

export const securityReportEvents = sqliteTable(
  "security_report_events",
  {
    id: text("id").primaryKey(),
    reportId: text("report_id").notNull().references(
      () => securityReports.id, { onDelete: "restrict" },
    ),
    eventType: text("event_type").notNull(),
    actorAccountHash: text("actor_account_hash"),
    actorEmail: text("actor_email").notNull(),
    detailJson: text("detail_json").notNull(),
    createdAt: integer("created_at").notNull(),
  },
  (table) => [index("security_report_events_report_created_idx").on(table.reportId, table.createdAt)],
);

export const securityReportPublications = sqliteTable(
  "security_report_publications",
  {
    id: text("id").primaryKey(),
    reportId: text("report_id").notNull().references(
      () => securityReports.id, { onDelete: "restrict" },
    ),
    consentedByAccountId: text("consented_by_account_id").notNull(),
    consentedAt: integer("consented_at").notNull(),
    publishedAt: integer("published_at"),
    revokedAt: integer("revoked_at"),
    state: text("state").notNull().default("consented"),
    createdAt: integer("created_at").notNull(),
  },
  (table) => [
    uniqueIndex("security_report_publications_report_unique").on(table.reportId),
    index("security_report_publications_state_idx").on(table.state, table.publishedAt),
  ],
);

export const securityEngagementArtifacts = sqliteTable(
  "security_engagement_artifacts",
  {
    id: text("id").primaryKey(),
    engagementId: text("engagement_id").notNull().references(
      () => securityEngagements.id, { onDelete: "restrict" },
    ),
    uploadedByAccountId: text("uploaded_by_account_id").notNull(),
    state: text("state").notNull().default("upload_pending"),
    objectKey: text("object_key").notNull(),
    fileName: text("file_name").notNull(),
    contentType: text("content_type").notNull(),
    sizeBytes: integer("size_bytes").notNull(),
    sha256: text("sha256").notNull(),
    storageEtag: text("storage_etag"),
    storageVersionId: text("storage_version_id"),
    createdAt: integer("created_at").notNull(),
    uploadedAt: integer("uploaded_at"),
    revokedAt: integer("revoked_at"),
    storageReclaimedAt: integer("storage_reclaimed_at"),
    scanStatus: text("scan_status").notNull().default("pending"),
    scanEngine: text("scan_engine"),
    scanVersion: text("scan_version"),
    scannedSha256: text("scanned_sha256"),
    scannedAt: integer("scanned_at"),
    scannedByHash: text("scanned_by_hash"),
  },
  (table) => [
    check("security_engagement_artifacts_state_check", sql`${table.state} IN ('upload_pending','available','revoked')`),
    check("security_engagement_artifacts_content_type_check", sql`${table.contentType} IN ('application/pdf','application/zip','application/json','text/plain')`),
    check("security_engagement_artifacts_size_check", sql`${table.sizeBytes} BETWEEN 1 AND 94371840`),
    check("security_engagement_artifacts_sha_check", sql`length(${table.sha256}) = 64 AND ${table.sha256} NOT GLOB '*[^a-f0-9]*'`),
    uniqueIndex("security_engagement_artifacts_object_key_unique").on(table.objectKey),
    index("security_engagement_artifacts_engagement_created_idx").on(table.engagementId, table.createdAt),
  ],
);

export const r2StorageBudgetReservations = sqliteTable(
  "r2_storage_budget_reservations",
  {
    id: text("id").primaryKey(),
    objectKey: text("object_key").notNull(),
    sizeBytes: integer("size_bytes").notNull(),
    createdAt: integer("created_at").notNull(),
    storageReclaimedAt: integer("storage_reclaimed_at"),
  },
  (table) => [
    uniqueIndex("r2_storage_budget_reservations_object_key_unique").on(table.objectKey),
    index("r2_storage_budget_reservations_active_idx").on(table.storageReclaimedAt, table.createdAt),
  ],
);

export const r2StorageBudgetUsage = sqliteTable(
  "r2_storage_budget_usage",
  {
    id: integer("id").primaryKey(),
    reservedBytes: integer("reserved_bytes").notNull(),
  },
  (table) => [
    check("r2_storage_budget_usage_singleton_check", sql`${table.id} = 1`),
    check("r2_storage_budget_usage_bytes_check", sql`${table.reservedBytes} >= 0`),
  ],
);

export const r2OperationBudgetCounters = sqliteTable(
  "r2_operation_budget_counters",
  {
    operationClass: text("operation_class").notNull(),
    dayUtc: text("day_utc").notNull(),
    usedCount: integer("used_count").notNull(),
  },
  (table) => [
    check("r2_operation_budget_class_check", sql`${table.operationClass} IN ('class_a','class_b')`),
    check("r2_operation_budget_day_check", sql`${table.dayUtc} GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'`),
    check("r2_operation_budget_used_count_check", sql`${table.usedCount} BETWEEN 1 AND 50000`),
    primaryKey({ columns: [table.operationClass, table.dayUtc] }),
  ],
);

export const securityDisclosures = sqliteTable(
  "security_disclosures",
  {
    id: text("id").primaryKey(),
    reporterHash: text("reporter_hash").notNull(),
    title: text("title").notNull(),
    ecosystem: text("ecosystem").notNull(),
    affectedAsset: text("affected_asset").notNull(),
    summary: text("summary").notNull(),
    impact: text("impact").notNull(),
    reproductionSteps: text("reproduction_steps").notNull(),
    state: text("state").notNull().default("submitted"),
    idempotencyKey: text("idempotency_key").notNull(),
    requestHash: text("request_hash").notNull(),
    createdAt: integer("created_at").notNull(),
    updatedAt: integer("updated_at").notNull(),
  },
  (table) => [
    check("security_disclosures_reporter_hash_check", sql`length(${table.reporterHash}) = 64 AND ${table.reporterHash} NOT GLOB '*[^a-f0-9]*'`),
    check("security_disclosures_state_check", sql`${table.state} IN ('submitted','triage','needs_researcher','accepted','declined','closed')`),
    uniqueIndex("security_disclosures_reporter_idempotency_unique").on(table.reporterHash, table.idempotencyKey),
    index("security_disclosures_reporter_created_idx").on(table.reporterHash, table.createdAt),
    index("security_disclosures_state_created_idx").on(table.state, table.createdAt),
  ],
);

export const securityDisclosureMessages = sqliteTable(
  "security_disclosure_messages",
  {
    id: text("id").primaryKey(),
    disclosureId: text("disclosure_id").notNull().references(() => securityDisclosures.id, { onDelete: "restrict" }),
    actorType: text("actor_type").notNull(),
    actorHash: text("actor_hash").notNull(),
    body: text("body").notNull(),
    createdAt: integer("created_at").notNull(),
  },
  (table) => [
    check("security_disclosure_messages_actor_type_check", sql`${table.actorType} IN ('reporter','admin')`),
    check("security_disclosure_messages_actor_hash_check", sql`length(${table.actorHash}) = 64 AND ${table.actorHash} NOT GLOB '*[^a-f0-9]*'`),
    index("security_disclosure_messages_case_created_idx").on(table.disclosureId, table.createdAt, table.id),
  ],
);

export const securityDisclosureEvents = sqliteTable(
  "security_disclosure_events",
  {
    id: text("id").primaryKey(),
    disclosureId: text("disclosure_id").notNull().references(() => securityDisclosures.id, { onDelete: "restrict" }),
    actorType: text("actor_type").notNull(),
    actorHash: text("actor_hash").notNull(),
    eventType: text("event_type").notNull(),
    detailJson: text("detail_json").notNull(),
    createdAt: integer("created_at").notNull(),
  },
  (table) => [
    check("security_disclosure_events_actor_type_check", sql`${table.actorType} IN ('reporter','admin')`),
    check("security_disclosure_events_actor_hash_check", sql`length(${table.actorHash}) = 64 AND ${table.actorHash} NOT GLOB '*[^a-f0-9]*'`),
    check("security_disclosure_events_type_check", sql`${table.eventType} IN ('disclosure.submitted','disclosure.message_added','disclosure.state_changed')`),
    index("security_disclosure_events_case_created_idx").on(table.disclosureId, table.createdAt, table.id),
  ],
);

export const securityDisclosureStorageUsage = sqliteTable(
  "security_disclosure_storage_usage",
  { id: integer("id").primaryKey(), reservedBytes: integer("reserved_bytes").notNull() },
  (table) => [
    check("security_disclosure_storage_usage_singleton_check", sql`${table.id} = 1`),
    check("security_disclosure_storage_usage_bytes_check", sql`${table.reservedBytes} BETWEEN 0 AND 64000000`),
  ],
);

export const rateLimitWindows = sqliteTable(
  "rate_limit_windows",
  {
    id: text("id").primaryKey(),
    scope: text("scope").notNull(),
    subjectHash: text("subject_hash").notNull(),
    windowStart: integer("window_start").notNull(),
    count: integer("count").notNull().default(1),
    expiresAt: integer("expires_at").notNull(),
  },
  (table) => [
    uniqueIndex("rate_limit_scope_subject_window_unique").on(
      table.scope,
      table.subjectHash,
      table.windowStart,
    ),
    index("rate_limit_expiry_idx").on(table.expiresAt),
  ],
);

export const statusServices = sqliteTable(
  "status_services",
  {
    slug: text("slug").primaryKey(),
    name: text("name").notNull(),
    description: text("description").notNull(),
    state: text("state").notNull().default("preview"),
    sortOrder: integer("sort_order").notNull(),
    visible: integer("visible", { mode: "boolean" }).notNull().default(true),
    updatedAt: integer("updated_at").notNull(),
  },
  (table) => [
    check(
      "status_services_state_check",
      sql`${table.state} IN ('preview', 'operational', 'degraded', 'partial_outage', 'major_outage', 'maintenance')`,
    ),
    index("status_services_visible_sort_idx").on(
      table.visible,
      table.sortOrder,
    ),
  ],
);

export const statusIncidents = sqliteTable(
  "status_incidents",
  {
    id: text("id").primaryKey(),
    slug: text("slug").notNull(),
    title: text("title").notNull(),
    severity: text("severity").notNull(),
    state: text("state").notNull(),
    impact: text("impact").notNull(),
    startedAt: integer("started_at").notNull(),
    resolvedAt: integer("resolved_at"),
    createdAt: integer("created_at").notNull(),
    updatedAt: integer("updated_at").notNull(),
  },
  (table) => [
    check(
      "status_incidents_severity_check",
      sql`${table.severity} IN ('none', 'minor', 'major', 'critical')`,
    ),
    check(
      "status_incidents_state_check",
      sql`${table.state} IN ('investigating', 'identified', 'monitoring', 'resolved')`,
    ),
    uniqueIndex("status_incidents_slug_unique").on(table.slug),
    index("status_incidents_state_started_idx").on(
      table.state,
      table.startedAt,
    ),
  ],
);

export const statusIncidentUpdates = sqliteTable(
  "status_incident_updates",
  {
    id: text("id").primaryKey(),
    incidentId: text("incident_id")
      .notNull()
      .references(() => statusIncidents.id, { onDelete: "cascade" }),
    state: text("state").notNull(),
    message: text("message").notNull(),
    createdAt: integer("created_at").notNull(),
  },
  (table) => [
    index("status_incident_updates_incident_created_idx").on(
      table.incidentId,
      table.createdAt,
    ),
  ],
);

export const chains = sqliteTable(
  "chains",
  {
    slug: text("slug").primaryKey(),
    name: text("name").notNull(),
    family: text("family").notNull(),
    finalityModel: text("finality_model").notNull(),
    supportStage: text("support_stage").notNull().default("planned"),
    capabilitiesJson: text("capabilities_json").notNull().default("[]"),
    tone: text("tone").notNull(),
    sortOrder: integer("sort_order").notNull(),
    visible: integer("visible", { mode: "boolean" }).notNull().default(true),
    verifiedAt: integer("verified_at"),
    updatedAt: integer("updated_at").notNull(),
  },
  (table) => [
    check(
      "chains_support_stage_check",
      sql`${table.supportStage} IN ('planned', 'preview', 'full', 'data_only')`,
    ),
    uniqueIndex("chains_name_unique").on(table.name),
    index("chains_visible_sort_idx").on(table.visible, table.sortOrder),
  ],
);

export const adminAuditEvents = sqliteTable(
  "admin_audit_events",
  {
    id: text("id").primaryKey(),
    actorEmail: text("actor_email").notNull(),
    action: text("action").notNull(),
    entityType: text("entity_type").notNull(),
    entityId: text("entity_id").notNull(),
    beforeJson: text("before_json"),
    afterJson: text("after_json"),
    createdAt: integer("created_at").notNull(),
  },
  (table) => [
    index("admin_audit_actor_created_idx").on(
      table.actorEmail,
      table.createdAt,
    ),
    index("admin_audit_entity_created_idx").on(
      table.entityType,
      table.entityId,
      table.createdAt,
    ),
  ],
);

export const authSessions = sqliteTable(
  "auth_sessions",
  {
    id: text("id").primaryKey(),
    expiresAt: integer("expires_at", { mode: "timestamp" }).notNull(),
    token: text("token").notNull(),
    createdAt: integer("created_at", { mode: "timestamp" }).notNull(),
    updatedAt: integer("updated_at", { mode: "timestamp" }).notNull(),
    ipAddress: text("ip_address"),
    userAgent: text("user_agent"),
    userId: text("user_id")
      .notNull()
      .references(() => authUsers.id, { onDelete: "cascade" }),
  },
  (table) => [
    uniqueIndex("auth_sessions_token_unique").on(table.token),
    index("auth_sessions_user_idx").on(table.userId),
    index("auth_sessions_expiry_idx").on(table.expiresAt),
  ],
);

export const authAccounts = sqliteTable(
  "auth_accounts",
  {
    id: text("id").primaryKey(),
    accountId: text("account_id").notNull(),
    providerId: text("provider_id").notNull(),
    userId: text("user_id")
      .notNull()
      .references(() => authUsers.id, { onDelete: "cascade" }),
    accessToken: text("access_token"),
    refreshToken: text("refresh_token"),
    idToken: text("id_token"),
    accessTokenExpiresAt: integer("access_token_expires_at", {
      mode: "timestamp",
    }),
    refreshTokenExpiresAt: integer("refresh_token_expires_at", {
      mode: "timestamp",
    }),
    scope: text("scope"),
    password: text("password"),
    createdAt: integer("created_at", { mode: "timestamp" }).notNull(),
    updatedAt: integer("updated_at", { mode: "timestamp" }).notNull(),
  },
  (table) => [
    uniqueIndex("auth_accounts_provider_account_unique").on(
      table.providerId,
      table.accountId,
    ),
    index("auth_accounts_user_idx").on(table.userId),
  ],
);

export const authVerifications = sqliteTable(
  "auth_verifications",
  {
    id: text("id").primaryKey(),
    identifier: text("identifier").notNull(),
    value: text("value").notNull(),
    expiresAt: integer("expires_at", { mode: "timestamp" }).notNull(),
    createdAt: integer("created_at", { mode: "timestamp" }).notNull(),
    updatedAt: integer("updated_at", { mode: "timestamp" }).notNull(),
  },
  (table) => [
    index("auth_verifications_identifier_idx").on(table.identifier),
    index("auth_verifications_expiry_idx").on(table.expiresAt),
  ],
);

export const authTwoFactors = sqliteTable(
  "auth_two_factors",
  {
    id: text("id").primaryKey(),
    secret: text("secret").notNull(),
    backupCodes: text("backup_codes").notNull(),
    userId: text("user_id")
      .notNull()
      .references(() => authUsers.id, { onDelete: "cascade" }),
    verified: integer("verified", { mode: "boolean" }).notNull().default(false),
    failedVerificationCount: integer("failed_verification_count")
      .notNull()
      .default(0),
    lockedUntil: integer("locked_until", { mode: "timestamp" }),
  },
  (table) => [index("auth_two_factors_user_idx").on(table.userId)],
);

export const authRateLimits = sqliteTable(
  "auth_rate_limits",
  {
    id: text("id").primaryKey(),
    key: text("key").notNull(),
    count: integer("count").notNull(),
    lastRequest: integer("last_request").notNull(),
  },
  (table) => [
    uniqueIndex("auth_rate_limits_key_unique").on(table.key),
    index("auth_rate_limits_last_request_idx").on(table.lastRequest),
  ],
);

export const authWalletAddresses = sqliteTable(
  "auth_wallet_addresses",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => authUsers.id, { onDelete: "cascade" }),
    address: text("address").notNull(),
    chainId: integer("chain_id").notNull(),
    isPrimary: integer("is_primary", { mode: "boolean" })
      .notNull()
      .default(false),
    createdAt: integer("created_at", { mode: "timestamp" }).notNull(),
  },
  (table) => [
    uniqueIndex("auth_wallet_addresses_address_chain_unique").on(
      table.address,
      table.chainId,
    ),
    index("auth_wallet_addresses_user_idx").on(table.userId),
  ],
);

export const authSolanaWallets = sqliteTable(
  "auth_solana_wallets",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => authUsers.id, { onDelete: "cascade" }),
    address: text("address").notNull(),
    isPrimary: integer("is_primary", { mode: "boolean" })
      .notNull()
      .default(false),
    createdAt: integer("created_at", { mode: "timestamp" }).notNull(),
  },
  (table) => [
    uniqueIndex("auth_solana_wallets_address_unique").on(table.address),
    index("auth_solana_wallets_user_idx").on(table.userId),
  ],
);


export const reviewOrders = sqliteTable(
  "review_orders",
  {
    id: text("id").primaryKey(),
    reference: text("reference").notNull(),
    status: text("status").notNull().default("qualification_pending"),
    contactName: text("contact_name").notNull(),
    workEmail: text("work_email").notNull(),
    emailHash: text("email_hash").notNull(),
    company: text("company").notNull(),
    website: text("website"),
    teamType: text("team_type").notNull(),
    targetChain: text("target_chain").notNull(),
    auditedBaseline: text("audited_baseline").notNull(),
    proposedRelease: text("proposed_release").notNull(),
    changeSummary: text("change_summary").notNull(),
    affectedContracts: integer("affected_contracts").notNull(),
    changedLines: integer("changed_lines"),
    artifactReadyDate: text("artifact_ready_date"),
    targetReleaseDate: text("target_release_date"),
    publicLinks: text("public_links"),
    sourcePath: text("source_path").notNull(),
    totalAmount: integer("total_amount").notNull().default(750000),
    depositAmount: integer("deposit_amount").notNull().default(375000),
    balanceAmount: integer("balance_amount").notNull().default(375000),
    currency: text("currency").notNull().default("usd"),
    proposalVersion: integer("proposal_version"),
    proposalTitle: text("proposal_title"),
    proposalScope: text("proposal_scope"),
    proposalExclusions: text("proposal_exclusions"),
    proposalReviewer: text("proposal_reviewer"),
    proposalIssuedAt: integer("proposal_issued_at"),
    proposalExpiresAt: integer("proposal_expires_at"),
    proposalAcceptedAt: integer("proposal_accepted_at"),
    nextAction: text("next_action"),
    telegramUsername: text("telegram_username"),
    submittedByAccountId: text("submitted_by_account_id").references(
      () => authUsers.id,
      { onDelete: "set null" },
    ),
    accessTokenHash: text("access_token_hash").notNull(),
    idempotencyKey: text("idempotency_key").notNull(),
    requestHash: text("request_hash").notNull(),
    ipHash: text("ip_hash").notNull(),
    userAgentHash: text("user_agent_hash"),
    consentVersion: text("consent_version").notNull(),
    consentedAt: integer("consented_at").notNull(),
    createdAt: integer("created_at").notNull(),
    updatedAt: integer("updated_at").notNull(),
    expiresAt: integer("expires_at").notNull(),
  },
  (table) => [
    uniqueIndex("review_orders_reference_unique").on(table.reference),
    uniqueIndex("review_orders_idempotency_unique").on(table.idempotencyKey),
    index("review_orders_status_created_idx").on(table.status, table.createdAt),
    index("review_orders_account_created_idx").on(table.submittedByAccountId, table.createdAt),
    index("review_orders_email_created_idx").on(table.emailHash, table.createdAt),
    index("review_orders_expiry_idx").on(table.expiresAt),
  ],
);

export const reviewOrderEvents = sqliteTable(
  "review_order_events",
  {
    id: text("id").primaryKey(),
    reviewOrderId: text("review_order_id").notNull().references(
      () => reviewOrders.id,
      { onDelete: "cascade" },
    ),
    eventType: text("event_type").notNull(),
    actorType: text("actor_type").notNull(),
    actorEmail: text("actor_email"),
    detailJson: text("detail_json").notNull().default("{}"),
    createdAt: integer("created_at").notNull(),
  },
  (table) => [
    index("review_order_events_order_created_idx").on(table.reviewOrderId, table.createdAt),
  ],
);

export const reviewStablecoinPaymentIntents = sqliteTable(
  "review_stablecoin_payment_intents",
  {
    id: text("id").primaryKey(),
    reviewOrderId: text("review_order_id").notNull().references(
      () => reviewOrders.id,
      { onDelete: "cascade" },
    ),
    phase: text("phase").notNull(),
    state: text("state").notNull().default("awaiting_transfer"),
    asset: text("asset").notNull(),
    chainId: integer("chain_id").notNull().default(1),
    network: text("network").notNull().default("ethereum"),
    tokenContract: text("token_contract").notNull(),
    tokenDecimals: integer("token_decimals").notNull().default(6),
    recipientAddress: text("recipient_address").notNull(),
    obligationAmount: integer("obligation_amount").notNull(),
    obligationCurrency: text("obligation_currency").notNull().default("usd"),
    tokenAmountAtomic: text("token_amount_atomic").notNull(),
    tokenAmountDisplay: text("token_amount_display").notNull(),
    referenceUnits: integer("reference_units").notNull(),
    proposalVersion: integer("proposal_version").notNull(),
    termsAcceptedAt: integer("terms_accepted_at").notNull(),
    confirmationsRequired: integer("confirmations_required").notNull().default(12),
    termsVersion: text("terms_version").notNull().default("nodezuno-service-terms-2026-09-02"),
    termsHash: text("terms_hash").notNull().default("0000000000000000000000000000000000000000000000000000000000000000"),
    creationIdempotencyHash: text("creation_idempotency_hash"),
    creationRequestHash: text("creation_request_hash"),
    expiresAt: integer("expires_at").notNull(),
    createdAt: integer("created_at").notNull(),
    updatedAt: integer("updated_at").notNull(),
    verifiedAt: integer("verified_at"),
    cancelledAt: integer("cancelled_at"),
  },
  (table) => [
    check(
      "review_stablecoin_intents_phase_check",
      sql`${table.phase} IN ('deposit', 'balance')`,
    ),
    check(
      "review_stablecoin_intents_state_check",
      sql`${table.state} IN ('awaiting_transfer', 'submitted', 'confirming', 'verified', 'manual_review', 'expired', 'cancelled', 'refunded')`,
    ),
    check(
      "review_stablecoin_intents_asset_check",
      sql`${table.asset} IN ('USDC', 'USDT')`,
    ),
    check(
      "review_stablecoin_intents_chain_check",
      sql`${table.chainId} = 1 AND ${table.network} = 'ethereum'`,
    ),
    check(
      "review_stablecoin_intents_token_check",
      sql`${table.tokenDecimals} = 6 AND ((${table.asset} = 'USDC' AND ${table.tokenContract} = '0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48') OR (${table.asset} = 'USDT' AND ${table.tokenContract} = '0xdAC17F958D2ee523a2206206994597C13D831ec7'))`,
    ),
    check(
      "review_stablecoin_intents_recipient_check",
      sql`${table.recipientAddress} = '0x07218C8E2B01fbff950Af65A0f36D3305520aC3b'`,
    ),
    check(
      "review_stablecoin_intents_amount_check",
      sql`${table.obligationAmount} = 375000 AND ${table.obligationCurrency} = 'usd' AND ${table.tokenAmountAtomic} NOT GLOB '*[^0-9]*' AND CAST(${table.tokenAmountAtomic} AS integer) = (${table.obligationAmount} * 10000) + ${table.referenceUnits} AND ${table.tokenAmountDisplay} = printf('%d.%06d', CAST(${table.tokenAmountAtomic} AS integer) / 1000000, CAST(${table.tokenAmountAtomic} AS integer) % 1000000) AND ${table.referenceUnits} BETWEEN 1 AND 9999`,
    ),
    check(
      "review_stablecoin_intents_policy_check",
      sql`${table.confirmationsRequired} BETWEEN 6 AND 64 AND length(${table.termsVersion}) BETWEEN 8 AND 80 AND length(${table.termsHash}) = 64 AND (${table.creationIdempotencyHash} IS NULL OR length(${table.creationIdempotencyHash}) = 64) AND (${table.creationRequestHash} IS NULL OR length(${table.creationRequestHash}) = 64)`,
    ),
    uniqueIndex("review_stablecoin_intents_asset_amount_unique").on(
      table.asset,
      table.tokenAmountAtomic,
    ),
    uniqueIndex("review_stablecoin_intents_creation_idempotency_unique")
      .on(table.creationIdempotencyHash)
      .where(sql`${table.creationIdempotencyHash} IS NOT NULL`),
    uniqueIndex("review_stablecoin_intents_active_phase_unique")
      .on(table.reviewOrderId, table.phase)
      .where(sql`${table.state} IN ('awaiting_transfer', 'submitted', 'confirming', 'manual_review')`),
    index("review_stablecoin_intents_order_created_idx").on(
      table.reviewOrderId,
      table.createdAt,
    ),
    index("review_stablecoin_intents_state_expiry_idx").on(
      table.state,
      table.expiresAt,
    ),
  ],
);

export const reviewStablecoinPaymentClaims = sqliteTable(
  "review_stablecoin_payment_claims",
  {
    id: text("id").primaryKey(),
    paymentIntentId: text("payment_intent_id").notNull().references(
      () => reviewStablecoinPaymentIntents.id,
      { onDelete: "cascade" },
    ),
    transactionHash: text("transaction_hash").notNull(),
    telegramUsername: text("telegram_username").notNull(),
    state: text("state").notNull().default("submitted"),
    failureCode: text("failure_code"),
    observedSender: text("observed_sender"),
    observedTokenContract: text("observed_token_contract"),
    observedRecipientAddress: text("observed_recipient_address"),
    observedAmountAtomic: text("observed_amount_atomic"),
    blockNumber: text("block_number"),
    blockHash: text("block_hash"),
    logIndex: text("log_index"),
    blockTimestamp: integer("block_timestamp"),
    confirmations: integer("confirmations").notNull().default(0),
    evidenceHash: text("evidence_hash"),
    rpcAgreementCount: integer("rpc_agreement_count").notNull().default(0),
    attemptCount: integer("attempt_count").notNull().default(0),
    nextCheckAt: integer("next_check_at").notNull(),
    lastCheckedAt: integer("last_checked_at"),
    leaseToken: text("lease_token"),
    leaseExpiresAt: integer("lease_expires_at"),
    submittedAt: integer("submitted_at").notNull(),
    verifiedAt: integer("verified_at"),
    rejectedAt: integer("rejected_at"),
    createdAt: integer("created_at").notNull(),
    updatedAt: integer("updated_at").notNull(),
  },
  (table) => [
    check(
      "review_stablecoin_claims_state_check",
      sql`${table.state} IN ('submitted', 'checking', 'confirming', 'verified', 'rejected', 'manual_review')`,
    ),
    check(
      "review_stablecoin_claims_tx_hash_check",
      sql`length(${table.transactionHash}) = 66 AND substr(${table.transactionHash}, 1, 2) = '0x' AND substr(${table.transactionHash}, 3) NOT GLOB '*[^a-f0-9]*'`,
    ),
    check(
      "review_stablecoin_claims_telegram_check",
      sql`length(${table.telegramUsername}) BETWEEN 6 AND 33 AND substr(${table.telegramUsername}, 1, 1) = '@' AND substr(${table.telegramUsername}, 2, 1) GLOB '[a-z]' AND substr(${table.telegramUsername}, 2) NOT GLOB '*[^a-z0-9_]*'`,
    ),
    check(
      "review_stablecoin_claims_nonnegative_check",
      sql`${table.confirmations} >= 0 AND ${table.rpcAgreementCount} >= 0 AND ${table.attemptCount} >= 0`,
    ),
    check(
      "review_stablecoin_claims_lease_pair_check",
      sql`(${table.leaseToken} IS NULL) = (${table.leaseExpiresAt} IS NULL)`,
    ),
    uniqueIndex("review_stablecoin_claims_tx_hash_unique").on(
      table.transactionHash,
    ),
    uniqueIndex("review_stablecoin_claims_active_intent_unique")
      .on(table.paymentIntentId)
      .where(sql`${table.state} IN ('submitted', 'checking', 'confirming', 'verified', 'manual_review')`),
    index("review_stablecoin_claims_state_next_check_idx").on(
      table.state,
      table.nextCheckAt,
    ),
    index("review_stablecoin_claims_intent_created_idx").on(
      table.paymentIntentId,
      table.createdAt,
    ),
  ],
);

export const reviewStablecoinReconciliationCases = sqliteTable(
  "review_stablecoin_reconciliation_cases",
  {
    id: text("id").primaryKey(),
    reviewOrderId: text("review_order_id").notNull().references(
      () => reviewOrders.id,
      { onDelete: "restrict" },
    ),
    paymentIntentId: text("payment_intent_id").notNull().references(
      () => reviewStablecoinPaymentIntents.id,
      { onDelete: "restrict" },
    ),
    paymentClaimId: text("payment_claim_id").notNull().references(
      () => reviewStablecoinPaymentClaims.id,
      { onDelete: "restrict" },
    ),
    transactionHash: text("transaction_hash").notNull(),
    caseType: text("case_type").notNull(),
    state: text("state").notNull().default("open"),
    phase: text("phase").notNull(),
    expectedAsset: text("expected_asset").notNull(),
    expectedTokenContract: text("expected_token_contract").notNull(),
    expectedRecipientAddress: text("expected_recipient_address").notNull(),
    expectedAmountAtomic: text("expected_amount_atomic").notNull(),
    instructionExpiresAt: integer("instruction_expires_at").notNull(),
    observedSenderAddress: text("observed_sender_address"),
    observedTokenContract: text("observed_token_contract"),
    observedRecipientAddress: text("observed_recipient_address"),
    observedAmountAtomic: text("observed_amount_atomic"),
    blockNumber: text("block_number"),
    blockHash: text("block_hash"),
    logIndex: text("log_index"),
    blockTimestamp: integer("block_timestamp"),
    confirmationsObserved: integer("confirmations_observed").notNull().default(0),
    confirmationsRequired: integer("confirmations_required").notNull(),
    rpcAgreementCount: integer("rpc_agreement_count").notNull().default(0),
    evidenceHash: text("evidence_hash"),
    openedAt: integer("opened_at").notNull(),
    investigationStartedAt: integer("investigation_started_at"),
    resolutionIdempotencyHash: text("resolution_idempotency_hash"),
    resolutionRequestHash: text("resolution_request_hash"),
    resolutionCode: text("resolution_code"),
    resolutionNote: text("resolution_note"),
    resolutionDecidedByEmail: text("resolution_decided_by_email"),
    resolutionDecidedAt: integer("resolution_decided_at"),
    refundTransactionHash: text("refund_transaction_hash"),
    refundRecordedAt: integer("refund_recorded_at"),
    resolvedAt: integer("resolved_at"),
    updatedAt: integer("updated_at").notNull(),
  },
  (table) => [
    check(
      "review_stablecoin_reconciliation_type_check",
      sql`${table.caseType} IN ('amount_mismatch', 'asset_mismatch', 'transfer_ambiguous', 'transfer_after_expiry')`,
    ),
    check(
      "review_stablecoin_reconciliation_state_check",
      sql`${table.state} IN ('open', 'investigating', 'application_pending', 'refund_pending', 'resolved')`,
    ),
    check(
      "review_stablecoin_reconciliation_phase_check",
      sql`${table.phase} IN ('deposit', 'balance')`,
    ),
    check(
      "review_stablecoin_reconciliation_asset_check",
      sql`${table.expectedAsset} IN ('USDC', 'USDT')`,
    ),
    check(
      "review_stablecoin_reconciliation_expected_token_check",
      sql`(${table.expectedAsset} = 'USDC' AND ${table.expectedTokenContract} = '0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48') OR (${table.expectedAsset} = 'USDT' AND ${table.expectedTokenContract} = '0xdAC17F958D2ee523a2206206994597C13D831ec7')`,
    ),
    check(
      "review_stablecoin_reconciliation_recipient_check",
      sql`${table.expectedRecipientAddress} = '0x07218C8E2B01fbff950Af65A0f36D3305520aC3b'`,
    ),
    check(
      "review_stablecoin_reconciliation_transaction_check",
      sql`length(${table.transactionHash}) = 66 AND substr(${table.transactionHash}, 1, 2) = '0x' AND substr(${table.transactionHash}, 3) NOT GLOB '*[^a-f0-9]*'`,
    ),
    check(
      "review_stablecoin_reconciliation_amount_check",
      sql`length(${table.expectedAmountAtomic}) BETWEEN 1 AND 78 AND ${table.expectedAmountAtomic} NOT GLOB '*[^0-9]*' AND ${table.expectedAmountAtomic} GLOB '*[1-9]*' AND (${table.observedAmountAtomic} IS NULL OR (length(${table.observedAmountAtomic}) BETWEEN 1 AND 78 AND ${table.observedAmountAtomic} NOT GLOB '*[^0-9]*' AND ${table.observedAmountAtomic} GLOB '*[1-9]*'))`,
    ),
    check(
      "review_stablecoin_reconciliation_observed_address_check",
      sql`(${table.observedSenderAddress} IS NULL OR (length(${table.observedSenderAddress}) = 42 AND substr(${table.observedSenderAddress}, 1, 2) = '0x' AND substr(${table.observedSenderAddress}, 3) NOT GLOB '*[^a-f0-9]*')) AND (${table.observedTokenContract} IS NULL OR (length(${table.observedTokenContract}) = 42 AND substr(${table.observedTokenContract}, 1, 2) = '0x' AND substr(${table.observedTokenContract}, 3) NOT GLOB '*[^a-f0-9]*')) AND (${table.observedRecipientAddress} IS NULL OR (length(${table.observedRecipientAddress}) = 42 AND substr(${table.observedRecipientAddress}, 1, 2) = '0x' AND substr(${table.observedRecipientAddress}, 3) NOT GLOB '*[^a-f0-9]*'))`,
    ),
    check(
      "review_stablecoin_reconciliation_block_check",
      sql`(${table.blockNumber} IS NULL OR (length(${table.blockNumber}) BETWEEN 1 AND 24 AND ${table.blockNumber} NOT GLOB '*[^0-9]*')) AND (${table.blockHash} IS NULL OR (length(${table.blockHash}) = 66 AND substr(${table.blockHash}, 1, 2) = '0x' AND substr(${table.blockHash}, 3) NOT GLOB '*[^a-f0-9]*')) AND (${table.logIndex} IS NULL OR (length(${table.logIndex}) BETWEEN 1 AND 24 AND ${table.logIndex} NOT GLOB '*[^0-9]*')) AND (${table.evidenceHash} IS NULL OR (length(${table.evidenceHash}) = 64 AND ${table.evidenceHash} NOT GLOB '*[^a-f0-9]*'))`,
    ),
    check(
      "review_stablecoin_reconciliation_evidence_group_check",
      sql`(${table.blockNumber} IS NULL AND ${table.blockHash} IS NULL AND ${table.logIndex} IS NULL AND ${table.blockTimestamp} IS NULL) OR (${table.blockNumber} IS NOT NULL AND ${table.blockHash} IS NOT NULL AND ${table.logIndex} IS NOT NULL AND ${table.blockTimestamp} IS NOT NULL)`,
    ),
    check(
      "review_stablecoin_reconciliation_counter_check",
      sql`${table.confirmationsObserved} >= 0 AND ${table.confirmationsRequired} BETWEEN 6 AND 64 AND ${table.rpcAgreementCount} >= 0`,
    ),
    check(
      "review_stablecoin_reconciliation_case_evidence_check",
      sql`(${table.caseType} != 'amount_mismatch' OR (lower(${table.observedTokenContract}) = lower(${table.expectedTokenContract}) AND lower(${table.observedRecipientAddress}) = lower(${table.expectedRecipientAddress}) AND ${table.observedAmountAtomic} != ${table.expectedAmountAtomic})) AND (${table.caseType} != 'asset_mismatch' OR ${table.observedTokenContract} IS NULL OR lower(${table.observedTokenContract}) != lower(${table.expectedTokenContract})) AND (${table.caseType} != 'transfer_after_expiry' OR (${table.blockTimestamp} IS NOT NULL AND ${table.blockTimestamp} > ${table.instructionExpiresAt}))`,
    ),
    check(
      "review_stablecoin_reconciliation_resolution_check",
      sql`${table.resolutionCode} IS NULL OR ${table.resolutionCode} IN ('applied_to_obligation', 'refund', 'no_funds_received', 'duplicate_transfer', 'written_off')`,
    ),
    check(
      "review_stablecoin_reconciliation_resolution_hash_check",
      sql`(${table.resolutionIdempotencyHash} IS NULL) = (${table.resolutionRequestHash} IS NULL) AND (${table.resolutionIdempotencyHash} IS NULL OR (length(${table.resolutionIdempotencyHash}) = 64 AND ${table.resolutionIdempotencyHash} NOT GLOB '*[^a-f0-9]*' AND length(${table.resolutionRequestHash}) = 64 AND ${table.resolutionRequestHash} NOT GLOB '*[^a-f0-9]*'))`,
    ),
    check(
      "review_stablecoin_reconciliation_refund_hash_check",
      sql`${table.refundTransactionHash} IS NULL OR (length(${table.refundTransactionHash}) = 66 AND substr(${table.refundTransactionHash}, 1, 2) = '0x' AND substr(${table.refundTransactionHash}, 3) NOT GLOB '*[^a-f0-9]*' AND ${table.refundTransactionHash} != ${table.transactionHash})`,
    ),
    check(
      "review_stablecoin_reconciliation_timestamps_check",
      sql`${table.openedAt} >= 0 AND ${table.instructionExpiresAt} >= 0 AND ${table.updatedAt} >= ${table.openedAt} AND (${table.investigationStartedAt} IS NULL OR ${table.investigationStartedAt} >= ${table.openedAt}) AND (${table.blockTimestamp} IS NULL OR ${table.blockTimestamp} >= 0) AND (${table.resolutionDecidedAt} IS NULL OR ${table.resolutionDecidedAt} >= ${table.openedAt}) AND (${table.refundRecordedAt} IS NULL OR ${table.refundRecordedAt} >= ${table.resolutionDecidedAt}) AND (${table.resolvedAt} IS NULL OR ${table.resolvedAt} >= ${table.resolutionDecidedAt})`,
    ),
    check(
      "review_stablecoin_reconciliation_workflow_check",
      sql`(${table.state} != 'open' OR (${table.investigationStartedAt} IS NULL AND ${table.resolutionIdempotencyHash} IS NULL AND ${table.resolutionRequestHash} IS NULL AND ${table.resolutionCode} IS NULL AND ${table.resolutionNote} IS NULL AND ${table.resolutionDecidedByEmail} IS NULL AND ${table.resolutionDecidedAt} IS NULL AND ${table.refundTransactionHash} IS NULL AND ${table.refundRecordedAt} IS NULL AND ${table.resolvedAt} IS NULL)) AND (${table.state} != 'investigating' OR (${table.investigationStartedAt} IS NOT NULL AND ${table.resolutionIdempotencyHash} IS NULL AND ${table.resolutionRequestHash} IS NULL AND ${table.resolutionCode} IS NULL AND ${table.resolutionNote} IS NULL AND ${table.resolutionDecidedByEmail} IS NULL AND ${table.resolutionDecidedAt} IS NULL AND ${table.refundTransactionHash} IS NULL AND ${table.refundRecordedAt} IS NULL AND ${table.resolvedAt} IS NULL)) AND (${table.state} != 'application_pending' OR (${table.resolutionIdempotencyHash} IS NOT NULL AND ${table.resolutionRequestHash} IS NOT NULL AND ${table.resolutionCode} = 'applied_to_obligation' AND length(${table.resolutionNote}) BETWEEN 8 AND 4000 AND length(${table.resolutionDecidedByEmail}) BETWEEN 3 AND 320 AND ${table.resolutionDecidedByEmail} LIKE '%@%' AND ${table.resolutionDecidedAt} IS NOT NULL AND ${table.refundTransactionHash} IS NULL AND ${table.refundRecordedAt} IS NULL AND ${table.resolvedAt} IS NULL)) AND (${table.state} != 'refund_pending' OR (${table.resolutionIdempotencyHash} IS NOT NULL AND ${table.resolutionRequestHash} IS NOT NULL AND ${table.resolutionCode} = 'refund' AND length(${table.resolutionNote}) BETWEEN 8 AND 4000 AND length(${table.resolutionDecidedByEmail}) BETWEEN 3 AND 320 AND ${table.resolutionDecidedByEmail} LIKE '%@%' AND ${table.resolutionDecidedAt} IS NOT NULL AND ${table.refundTransactionHash} IS NULL AND ${table.refundRecordedAt} IS NULL AND ${table.resolvedAt} IS NULL)) AND (${table.state} != 'resolved' OR (${table.resolutionIdempotencyHash} IS NOT NULL AND ${table.resolutionRequestHash} IS NOT NULL AND ${table.resolutionCode} IS NOT NULL AND length(${table.resolutionNote}) BETWEEN 8 AND 4000 AND length(${table.resolutionDecidedByEmail}) BETWEEN 3 AND 320 AND ${table.resolutionDecidedByEmail} LIKE '%@%' AND ${table.resolutionDecidedAt} IS NOT NULL AND ${table.resolvedAt} IS NOT NULL AND ((${table.resolutionCode} = 'refund' AND ${table.refundTransactionHash} IS NOT NULL AND ${table.refundRecordedAt} IS NOT NULL) OR (${table.resolutionCode} != 'refund' AND ${table.refundTransactionHash} IS NULL AND ${table.refundRecordedAt} IS NULL))))`,
    ),
    uniqueIndex("review_stablecoin_reconciliation_claim_unique").on(
      table.paymentClaimId,
    ),
    uniqueIndex("review_stablecoin_reconciliation_transaction_unique").on(
      table.transactionHash,
    ),
    uniqueIndex("review_stablecoin_reconciliation_resolution_idempotency_unique")
      .on(table.resolutionIdempotencyHash)
      .where(sql`${table.resolutionIdempotencyHash} IS NOT NULL`),
    index("review_stablecoin_reconciliation_state_opened_idx").on(
      table.state,
      table.openedAt,
    ),
    index("review_stablecoin_reconciliation_order_opened_idx").on(
      table.reviewOrderId,
      table.openedAt,
    ),
    index("review_stablecoin_reconciliation_intent_opened_idx").on(
      table.paymentIntentId,
      table.openedAt,
    ),
  ],
);

export const reviewStablecoinPaymentConfirmations = sqliteTable(
  "review_stablecoin_payment_confirmations",
  {
    id: text("id").primaryKey(),
    reviewOrderId: text("review_order_id").notNull().references(
      () => reviewOrders.id,
      { onDelete: "restrict" },
    ),
    paymentIntentId: text("payment_intent_id").notNull().references(
      () => reviewStablecoinPaymentIntents.id,
      { onDelete: "restrict" },
    ),
    paymentClaimId: text("payment_claim_id").notNull().references(
      () => reviewStablecoinPaymentClaims.id,
      { onDelete: "restrict" },
    ),
    reconciliationCaseId: text("reconciliation_case_id").references(
      () => reviewStablecoinReconciliationCases.id,
      { onDelete: "restrict" },
    ),
    recordKind: text("record_kind").notNull(),
    phase: text("phase").notNull(),
    expectedAsset: text("expected_asset").notNull(),
    expectedTokenContract: text("expected_token_contract").notNull(),
    receivedAsset: text("received_asset").notNull(),
    receivedTokenContract: text("received_token_contract").notNull(),
    recipientAddress: text("recipient_address").notNull(),
    senderAddress: text("sender_address").notNull(),
    expectedAmountAtomic: text("expected_amount_atomic").notNull(),
    receivedAmountAtomic: text("received_amount_atomic").notNull(),
    obligationAmount: integer("obligation_amount").notNull(),
    obligationCurrency: text("obligation_currency").notNull().default("usd"),
    transactionHash: text("transaction_hash").notNull(),
    blockNumber: text("block_number").notNull(),
    blockHash: text("block_hash").notNull(),
    logIndex: text("log_index").notNull(),
    blockTimestamp: integer("block_timestamp").notNull(),
    confirmationsObserved: integer("confirmations_observed").notNull(),
    confirmationsRequired: integer("confirmations_required").notNull(),
    rpcAgreementCount: integer("rpc_agreement_count").notNull(),
    evidenceHash: text("evidence_hash").notNull(),
    proposalVersion: integer("proposal_version").notNull(),
    termsVersion: text("terms_version").notNull(),
    termsHash: text("terms_hash").notNull(),
    termsAcceptedAt: integer("terms_accepted_at").notNull(),
    confirmedAt: integer("confirmed_at").notNull(),
    recordedAt: integer("recorded_at").notNull(),
    recordedByType: text("recorded_by_type").notNull(),
    recordedByEmail: text("recorded_by_email"),
    publicRecordHash: text("public_record_hash").notNull(),
    receiptReference: text("receipt_reference").notNull(),
  },
  (table) => [
    check(
      "review_stablecoin_confirmations_kind_check",
      sql`${table.recordKind} IN ('exact_match', 'reconciliation')`,
    ),
    check(
      "review_stablecoin_confirmations_phase_check",
      sql`${table.phase} IN ('deposit', 'balance')`,
    ),
    check(
      "review_stablecoin_confirmations_asset_check",
      sql`${table.expectedAsset} IN ('USDC', 'USDT') AND ${table.receivedAsset} IN ('USDC', 'USDT')`,
    ),
    check(
      "review_stablecoin_confirmations_token_check",
      sql`((${table.expectedAsset} = 'USDC' AND ${table.expectedTokenContract} = '0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48') OR (${table.expectedAsset} = 'USDT' AND ${table.expectedTokenContract} = '0xdAC17F958D2ee523a2206206994597C13D831ec7')) AND ((${table.receivedAsset} = 'USDC' AND lower(${table.receivedTokenContract}) = lower('0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48')) OR (${table.receivedAsset} = 'USDT' AND lower(${table.receivedTokenContract}) = lower('0xdAC17F958D2ee523a2206206994597C13D831ec7')))`,
    ),
    check(
      "review_stablecoin_confirmations_address_check",
      sql`lower(${table.recipientAddress}) = lower('0x07218C8E2B01fbff950Af65A0f36D3305520aC3b') AND length(${table.senderAddress}) = 42 AND substr(${table.senderAddress}, 1, 2) = '0x' AND substr(${table.senderAddress}, 3) NOT GLOB '*[^a-f0-9]*'`,
    ),
    check(
      "review_stablecoin_confirmations_amount_check",
      sql`length(${table.expectedAmountAtomic}) BETWEEN 1 AND 78 AND ${table.expectedAmountAtomic} NOT GLOB '*[^0-9]*' AND ${table.expectedAmountAtomic} GLOB '*[1-9]*' AND length(${table.receivedAmountAtomic}) BETWEEN 1 AND 78 AND ${table.receivedAmountAtomic} NOT GLOB '*[^0-9]*' AND ${table.receivedAmountAtomic} GLOB '*[1-9]*' AND ${table.obligationAmount} > 0 AND ${table.obligationCurrency} = 'usd'`,
    ),
    check(
      "review_stablecoin_confirmations_transaction_check",
      sql`length(${table.transactionHash}) = 66 AND substr(${table.transactionHash}, 1, 2) = '0x' AND substr(${table.transactionHash}, 3) NOT GLOB '*[^a-f0-9]*' AND length(${table.blockHash}) = 66 AND substr(${table.blockHash}, 1, 2) = '0x' AND substr(${table.blockHash}, 3) NOT GLOB '*[^a-f0-9]*' AND length(${table.blockNumber}) BETWEEN 1 AND 24 AND ${table.blockNumber} NOT GLOB '*[^0-9]*' AND length(${table.logIndex}) BETWEEN 1 AND 24 AND ${table.logIndex} NOT GLOB '*[^0-9]*'`,
    ),
    check(
      "review_stablecoin_confirmations_evidence_check",
      sql`${table.confirmationsRequired} BETWEEN 6 AND 64 AND ${table.confirmationsObserved} >= ${table.confirmationsRequired} AND ${table.rpcAgreementCount} >= 2 AND length(${table.evidenceHash}) = 64 AND ${table.evidenceHash} NOT GLOB '*[^a-f0-9]*'`,
    ),
    check(
      "review_stablecoin_confirmations_policy_check",
      sql`${table.proposalVersion} >= 1 AND length(${table.termsVersion}) BETWEEN 8 AND 80 AND length(${table.termsHash}) = 64 AND ${table.termsHash} NOT GLOB '*[^a-f0-9]*'`,
    ),
    check(
      "review_stablecoin_confirmations_public_record_check",
      sql`length(${table.publicRecordHash}) = 64 AND ${table.publicRecordHash} NOT GLOB '*[^a-f0-9]*' AND length(${table.receiptReference}) BETWEEN 16 AND 96 AND ${table.receiptReference} NOT GLOB '*[^A-Z0-9-]*'`,
    ),
    check(
      "review_stablecoin_confirmations_time_check",
      sql`${table.blockTimestamp} >= 0 AND ${table.termsAcceptedAt} >= 0 AND ${table.confirmedAt} >= ${table.blockTimestamp} AND ${table.recordedAt} >= ${table.confirmedAt}`,
    ),
    check(
      "review_stablecoin_confirmations_origin_check",
      sql`(${table.recordKind} = 'exact_match' AND ${table.reconciliationCaseId} IS NULL AND ${table.recordedByType} = 'verifier' AND ${table.recordedByEmail} IS NULL AND ${table.publicRecordHash} = ${table.evidenceHash} AND ${table.expectedAsset} = ${table.receivedAsset} AND lower(${table.expectedTokenContract}) = lower(${table.receivedTokenContract}) AND ${table.expectedAmountAtomic} = ${table.receivedAmountAtomic}) OR (${table.recordKind} = 'reconciliation' AND ${table.reconciliationCaseId} IS NOT NULL AND ${table.recordedByType} = 'operator' AND length(${table.recordedByEmail}) BETWEEN 3 AND 320 AND ${table.recordedByEmail} LIKE '%@%')`,
    ),
    uniqueIndex("review_stablecoin_confirmations_order_phase_unique").on(
      table.reviewOrderId,
      table.phase,
    ),
    uniqueIndex("review_stablecoin_confirmations_intent_unique").on(
      table.paymentIntentId,
    ),
    uniqueIndex("review_stablecoin_confirmations_claim_unique").on(
      table.paymentClaimId,
    ),
    uniqueIndex("review_stablecoin_confirmations_transaction_unique").on(
      table.transactionHash,
    ),
    uniqueIndex("review_stablecoin_confirmations_reconciliation_unique")
      .on(table.reconciliationCaseId)
      .where(sql`${table.reconciliationCaseId} IS NOT NULL`),
    uniqueIndex("review_stablecoin_confirmations_public_record_unique").on(
      table.publicRecordHash,
    ),
    uniqueIndex("review_stablecoin_confirmations_receipt_reference_unique").on(
      table.receiptReference,
    ),
    index("review_stablecoin_confirmations_order_confirmed_idx").on(
      table.reviewOrderId,
      table.confirmedAt,
    ),
    index("review_stablecoin_confirmations_block_log_idx").on(
      table.blockNumber,
      table.logIndex,
    ),
  ],
);

export const paymentVerifierHealth = sqliteTable(
  "payment_verifier_health",
  {
    id: integer("id").primaryKey(),
    configurationHash: text("configuration_hash").notNull(),
    configuredEndpointCount: integer("configured_endpoint_count").notNull(),
    healthyEndpointCount: integer("healthy_endpoint_count").notNull(),
    latestBlock: text("latest_block"),
    state: text("state").notNull(),
    failureCode: text("failure_code"),
    checkedAt: integer("checked_at").notNull(),
    updatedAt: integer("updated_at").notNull(),
  },
  (table) => [
    check("payment_verifier_health_singleton_check", sql`${table.id} = 1`),
    check(
      "payment_verifier_health_state_check",
      sql`${table.state} IN ('healthy', 'unavailable')`,
    ),
    check(
      "payment_verifier_health_endpoint_check",
      sql`${table.configuredEndpointCount} BETWEEN 0 AND 3 AND ${table.healthyEndpointCount} BETWEEN 0 AND ${table.configuredEndpointCount}`,
    ),
  ],
);

export const reviewDeliverables = sqliteTable(
  "review_deliverables",
  {
    id: text("id").primaryKey(),
    reviewOrderId: text("review_order_id").notNull().references(
      () => reviewOrders.id,
      { onDelete: "cascade" },
    ),
    kind: text("kind").notNull(),
    state: text("state").notNull().default("upload_pending"),
    objectKey: text("object_key").notNull(),
    fileName: text("file_name").notNull(),
    contentType: text("content_type").notNull(),
    sizeBytes: integer("size_bytes").notNull(),
    sha256: text("sha256").notNull(),
    storageEtag: text("storage_etag"),
    storageVersionId: text("storage_version_id"),
    createdByEmail: text("created_by_email").notNull(),
    createdAt: integer("created_at").notNull(),
    uploadedAt: integer("uploaded_at"),
    releasedAt: integer("released_at"),
    revokedAt: integer("revoked_at"),
    storageReclaimedAt: integer("storage_reclaimed_at"),
  },
  (table) => [
    check("review_deliverables_kind_check", sql`${table.kind} IN ('final_report', 'evidence_archive', 'manifest')`),
    check("review_deliverables_state_check", sql`${table.state} IN ('upload_pending', 'available', 'released', 'revoked')`),
    check("review_deliverables_name_check", sql`length(${table.fileName}) BETWEEN 1 AND 180 AND ${table.fileName} NOT LIKE '%/%' AND ${table.fileName} NOT LIKE '%\\%'`),
    check("review_deliverables_content_type_check", sql`${table.contentType} IN ('application/pdf', 'application/zip', 'application/json', 'text/plain')`),
    check("review_deliverables_size_check", sql`${table.sizeBytes} BETWEEN 1 AND 104857600`),
    check("review_deliverables_sha_check", sql`length(${table.sha256}) = 64 AND ${table.sha256} NOT GLOB '*[^a-f0-9]*'`),
    check("review_deliverables_version_check", sql`${table.storageVersionId} IS NULL OR length(${table.storageVersionId}) BETWEEN 1 AND 1024`),
    uniqueIndex("review_deliverables_object_key_unique").on(table.objectKey),
    uniqueIndex("review_deliverables_active_kind_unique")
      .on(table.reviewOrderId, table.kind)
      .where(sql`${table.state} != 'revoked'`),
    index("review_deliverables_order_state_idx").on(
      table.reviewOrderId,
      table.state,
      table.createdAt,
    ),
  ],
);

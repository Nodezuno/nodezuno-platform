import { sql } from "drizzle-orm";
import {
  check,
  index,
  integer,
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

export const securityProjects = sqliteTable(
  "security_projects",
  {
    id: text("id").primaryKey(),
    ownerAccountId: text("owner_account_id").notNull(),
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
    index("security_projects_owner_created_idx").on(
      table.ownerAccountId,
      table.createdAt,
    ),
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

export const notificationOutbox = sqliteTable(
  "notification_outbox",
  {
    id: text("id").primaryKey(),
    deliveryId: text("delivery_id"),
    topic: text("topic").notNull(),
    entityId: text("entity_id").notNull(),
    state: text("state").notNull().default("pending"),
    attempts: integer("attempts").notNull().default(0),
    templateVersion: text("template_version"),
    payloadJson: text("payload_json").notNull(),
    payloadHash: text("payload_hash"),
    availableAt: integer("available_at").notNull(),
    leaseToken: text("lease_token"),
    leaseExpiresAt: integer("lease_expires_at"),
    provider: text("provider"),
    providerMessageId: text("provider_message_id"),
    acceptedAt: integer("accepted_at"),
    deliveredAt: integer("delivered_at"),
    firstAttemptAt: integer("first_attempt_at"),
    lastAttemptAt: integer("last_attempt_at"),
    terminalFailureCode: text("terminal_failure_code"),
    lastError: text("last_error"),
    createdAt: integer("created_at").notNull(),
    updatedAt: integer("updated_at").notNull(),
  },
  (table) => [
    check(
      "notification_outbox_state_check",
      sql`${table.state} IN ('pending', 'processing', 'accepted', 'delivered', 'failed')`,
    ),
    check(
      "notification_outbox_topic_check",
      sql`${table.topic} IN ('submission.received', 'review.application.received.operator', 'review.application.received.buyer', 'review.lifecycle.buyer', 'newsletter.confirmation.requested', 'newsletter.unsubscribe.requested')`,
    ),
    check(
      "notification_outbox_attempts_check",
      sql`${table.attempts} >= 0`,
    ),
    check(
      "notification_outbox_seal_pair_check",
      sql`((${table.deliveryId} IS NULL AND ${table.templateVersion} IS NULL AND ${table.payloadHash} IS NULL) OR (${table.deliveryId} IS NOT NULL AND ${table.templateVersion} IS NOT NULL AND ${table.payloadHash} IS NOT NULL))`,
    ),
    check(
      "notification_outbox_delivery_id_check",
      sql`${table.deliveryId} IS NULL OR (length(${table.deliveryId}) = 36 AND substr(${table.deliveryId}, 9, 1) = '-' AND substr(${table.deliveryId}, 14, 1) = '-' AND substr(${table.deliveryId}, 15, 1) = '4' AND substr(${table.deliveryId}, 19, 1) = '-' AND substr(${table.deliveryId}, 20, 1) GLOB '[89ab]' AND substr(${table.deliveryId}, 24, 1) = '-' AND ${table.deliveryId} NOT GLOB '*[^a-f0-9-]*')`,
    ),
    check(
      "notification_outbox_template_version_check",
      sql`${table.templateVersion} IS NULL OR length(${table.templateVersion}) BETWEEN 1 AND 80`,
    ),
    check(
      "notification_outbox_payload_hash_check",
      sql`${table.payloadHash} IS NULL OR (length(${table.payloadHash}) = 64 AND ${table.payloadHash} NOT GLOB '*[^a-f0-9]*')`,
    ),
    check(
      "notification_outbox_payload_size_check",
      sql`length(${table.payloadJson}) BETWEEN 2 AND 65536`,
    ),
    check(
      "notification_outbox_lease_pair_check",
      sql`(${table.leaseToken} IS NULL) = (${table.leaseExpiresAt} IS NULL)`,
    ),
    check(
      "notification_outbox_lease_token_check",
      sql`${table.leaseToken} IS NULL OR (length(${table.leaseToken}) = 64 AND ${table.leaseToken} NOT GLOB '*[^a-f0-9]*')`,
    ),
    check(
      "notification_outbox_provider_check",
      sql`${table.provider} IS NULL OR ${table.provider} IN ('resend', 'zoho', 'internal')`,
    ),
    check(
      "notification_outbox_provider_pair_check",
      sql`${table.providerMessageId} IS NULL OR ${table.provider} IS NOT NULL`,
    ),
    check(
      "notification_outbox_accepted_check",
      sql`${table.acceptedAt} IS NULL OR ${table.providerMessageId} IS NOT NULL`,
    ),
    check(
      "notification_outbox_delivered_check",
      sql`${table.deliveredAt} IS NULL OR ${table.acceptedAt} IS NOT NULL`,
    ),
    check(
      "notification_outbox_state_evidence_check",
      sql`(${table.state} != 'processing' OR ${table.leaseToken} IS NOT NULL) AND (${table.state} != 'accepted' OR (${table.acceptedAt} IS NOT NULL AND ${table.deliveredAt} IS NULL)) AND (${table.state} != 'delivered' OR (${table.acceptedAt} IS NOT NULL AND ${table.deliveredAt} IS NOT NULL))`,
    ),
    check(
      "notification_outbox_timestamps_check",
      sql`${table.availableAt} >= 0 AND ${table.createdAt} >= 0 AND ${table.updatedAt} >= 0 AND (${table.leaseExpiresAt} IS NULL OR ${table.leaseExpiresAt} >= 0) AND (${table.acceptedAt} IS NULL OR ${table.acceptedAt} >= 0) AND (${table.deliveredAt} IS NULL OR ${table.deliveredAt} >= 0) AND (${table.firstAttemptAt} IS NULL OR ${table.firstAttemptAt} >= 0) AND (${table.lastAttemptAt} IS NULL OR ${table.lastAttemptAt} >= ${table.firstAttemptAt})`,
    ),
    uniqueIndex("notification_outbox_delivery_id_unique").on(table.deliveryId),
    uniqueIndex("notification_outbox_provider_message_unique")
      .on(table.provider, table.providerMessageId)
      .where(sql`${table.providerMessageId} IS NOT NULL`),
    index("notification_outbox_state_available_idx").on(
      table.state,
      table.availableAt,
    ),
    index("notification_outbox_state_lease_idx").on(
      table.state,
      table.leaseExpiresAt,
    ),
    index("notification_outbox_topic_entity_created_idx").on(
      table.topic,
      table.entityId,
      table.createdAt,
    ),
  ],
);

export const newsletterSubscriptions = sqliteTable(
  "newsletter_subscriptions",
  {
    id: text("id").primaryKey(),
    email: text("email").notNull(),
    emailHash: text("email_hash").notNull(),
    name: text("name"),
    state: text("state").notNull().default("pending"),
    sourcePath: text("source_path").notNull(),
    consentVersion: text("consent_version").notNull(),
    consentedAt: integer("consented_at").notNull(),
    confirmationTokenId: text("confirmation_token_id"),
    confirmationTokenHash: text("confirmation_token_hash"),
    confirmationRequestedAt: integer("confirmation_requested_at"),
    confirmationExpiresAt: integer("confirmation_expires_at"),
    confirmedAt: integer("confirmed_at"),
    unsubscribeTokenHash: text("unsubscribe_token_hash").notNull(),
    createdAt: integer("created_at").notNull(),
    updatedAt: integer("updated_at").notNull(),
    unsubscribedAt: integer("unsubscribed_at"),
  },
  (table) => [
    check(
      "newsletter_subscriptions_state_check",
      sql`${table.state} IN ('pending', 'subscribed', 'unsubscribed')`,
    ),
    uniqueIndex("newsletter_subscriptions_email_unique").on(table.email),
    uniqueIndex("newsletter_subscriptions_confirmation_token_unique")
      .on(table.confirmationTokenId)
      .where(sql`${table.confirmationTokenId} IS NOT NULL`),
    index("newsletter_subscriptions_state_created_idx").on(
      table.state,
      table.createdAt,
    ),
    index("newsletter_subscriptions_confirmation_expiry_idx").on(
      table.state,
      table.confirmationExpiresAt,
    ),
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
      .notNu×Ÿ}ŞÚ$z{-®éÜj×ation does not satisfy these release gates by itself.

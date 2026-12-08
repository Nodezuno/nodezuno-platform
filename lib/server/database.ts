import { HttpProblem } from "./http.ts";
import {
  allValuesAreDistinct,
  isContainerRuntime,
  normalizeApplicationOrigin,
  parseAdministratorWalletAllowlist,
  normalizedRuntimeSecret,
  runtimeConfigurationSnapshot,
} from "./runtime-config.ts";
import { getDatabase } from "./database-binding.ts";
export type PublicStatusService = {
  slug: string;
  name: string;
  description: string;
  state:
    | "preview"
    | "operational"
    | "degraded"
    | "partial_outage"
    | "major_outage"
    | "maintenance";
  updatedAt: number;
};

export type PublicIncident = {
  id: string;
  slug: string;
  title: string;
  severity: "none" | "minor" | "major" | "critical";
  state: "investigating" | "identified" | "monitoring" | "resolved";
  impact: string;
  startedAt: number;
  resolvedAt: number | null;
  updatedAt: number;
};

export type PublicChain = {
  slug: string;
  name: string;
  family: string;
  finality: string;
  stage: "planned" | "preview" | "full" | "data_only";
  capabilities: string[];
  tone: string;
  verifiedAt: number | null;
  updatedAt: number;
};

export { getDatabase } from "./database-binding.ts";

export async function checkDatabase(): Promise<boolean> {
  const db = await getDatabase();
  const row = await db
    .prepare(
      `SELECT
         (SELECT COUNT(*) FROM status_services) AS serviceCount,
         (SELECT COUNT(*) FROM chains) AS chainCount,
         EXISTS(SELECT 1 FROM rate_limit_windows LIMIT 1) AS rateLimitsAccessible,
         EXISTS(SELECT 1 FROM status_incidents LIMIT 1) AS incidentsAccessible,
         EXISTS(SELECT 1 FROM status_incident_updates LIMIT 1) AS incidentUpdatesAccessible,
         EXISTS(SELECT 1 FROM admin_audit_events LIMIT 1) AS auditAccessible,
         EXISTS(
           SELECT id, name, email, email_verified, image, created_at, updated_at
           FROM auth_users LIMIT 1
         ) AS authUsersAccessible,
         EXISTS(
           SELECT id, expires_at, token, created_at, updated_at, ip_address,
                  user_agent, user_id
           FROM auth_sessions LIMIT 1
         ) AS authSessionsAccessible,
         EXISTS(
           SELECT id, account_id, provider_id, user_id, access_token,
                  refresh_token, id_token, access_token_expires_at,
                  refresh_token_expires_at, scope, password, created_at,
                  updated_at
           FROM auth_accounts LIMIT 1
         ) AS authAccountsAccessible,
         EXISTS(
           SELECT id, identifier, value, expires_at, created_at, updated_at
           FROM auth_verifications LIMIT 1
         ) AS authVerificationsAccessible,
         EXISTS(
           SELECT id, key, count, last_request
           FROM auth_rate_limits LIMIT 1
         ) AS authRateLimitsAccessible,
         EXISTS(
           SELECT id, user_id, address, chain_id, is_primary, created_at
           FROM auth_wallet_addresses LIMIT 1
         ) AS authWalletAddressesAccessible,
         EXISTS(
           SELECT id, user_id, address, is_primary, created_at
           FROM auth_solana_wallets LIMIT 1
         ) AS authSolanaWalletsAccessible,
         EXISTS(
           SELECT id, reference, status, contact_name, work_email, company,
                  target_chain, total_amount, deposit_amount, balance_amount,
                  currency, telegram_username, access_token_hash,
                  created_at, updated_at
           FROM review_orders LIMIT 1
         ) AS reviewOrdersAccessible,
         EXISTS(
           SELECT id, review_order_id, event_type, actor_type, detail_json,
                  created_at FROM review_order_events LIMIT 1
         ) AS reviewOrderEventsAccessible,
         EXISTS(
           SELECT id, review_order_id, phase, state, asset, chain_id,
                  token_contract, recipient_address, obligation_amount,
                  token_amount_atomic, reference_units, proposal_version,
                  confirmations_required, terms_version, terms_hash,
                  creation_idempotency_hash, creation_request_hash,
                  expires_at, created_at, updated_at
           FROM review_stablecoin_payment_intents LIMIT 1
         ) AS stablecoinPaymentIntentsAccessible,
         EXISTS(
           SELECT id, payment_intent_id, transaction_hash,
                  telegram_username, state, confirmations, evidence_hash,
                  attempt_count, next_check_at, created_at, updated_at
           FROM review_stablecoin_payment_claims LIMIT 1
         ) AS stablecoinPaymentClaimsAccessible,
         EXISTS(
           SELECT id, review_order_id, payment_intent_id, payment_claim_id,
                  transaction_hash, case_type, state, phase,
                  expected_asset, expected_token_contract,
                  expected_recipient_address, expected_amount_atomic,
                  confirmations_observed, confirmations_required,
                  rpc_agreement_count, evidence_hash,
                  resolution_idempotency_hash, resolution_request_hash,
                  resolution_code, opened_at, updated_at
           FROM review_stablecoin_reconciliation_cases LIMIT 1
         ) AS stablecoinReconciliationsAccessible,
         EXISTS(
           SELECT id, review_order_id, payment_intent_id, payment_claim_id,
                  reconciliation_case_id, record_kind, phase,
                  expected_asset, received_asset, transaction_hash,
                  block_number, block_hash, log_index,
                  confirmations_observed, confirmations_required,
                  rpc_agreement_count, evidence_hash, public_record_hash,
                  receipt_reference, confirmed_at, recorded_at
           FROM review_stablecoin_payment_confirmations LIMIT 1
         ) AS stablecoinPaymentConfirmationsAccessible,
         EXISTS(
           SELECT id, configuration_hash, configured_endpoint_count,
                  healthy_endpoint_count, state, checked_at, updated_at
           FROM payment_verifier_health LIMIT 1
         ) AS paymentVerifierHealthAccessible,
         EXISTS(
           SELECT id, review_order_id, kind, state, object_key, file_name,
                  content_type, size_bytes, sha256, storage_version_id,
                  created_at
           FROM review_deliverables LIMIT 1
         ) AS reviewDeliverablesAccessible`,
    )
    .first<{
      serviceCount: number;
      chainCount: number;
      rateLimitsAccessible: number;
      incidentsAccessible: number;
      incidentUpdatesAccessible: number;
      auditAccessible: number;
      authUsersAccessible: number;
      authSessionsAccessible: number;
      authAccountsAccessible: number;
      authVerificationsAccessible: number;
      authRateLimitsAccessible: number;
      authWalletAddressesAccessible: number;
      authSolanaWalletsAccessible: number;
      reviewOrdersAccessible: number;
      reviewOrderEventsAccessible: number;
      stablecoinPaymentIntentsAccessible: number;
      stablecoinPaymentClaimsAccessible: number;
      stablecoinReconciliationsAccessible: number;
      stablecoinPaymentConfirmationsAccessible: number;
      paymentVerifierHealthAccessible: number;
      reviewDeliverablesAccessible: number;
    }>();
  return Boolean(
    row &&
      row.serviceCount >= 6 &&
      row.chainCount >= 8 &&
      [
        row.rateLimitsAccessible,
        row.incidentsAccessible,
        row.incidentUpdatesAccessible,
        row.auditAccessible,
        row.authUsersAccessible,
        row.authSessionsAccessible,
        row.authAccountsAccessible,
        row.authVerificationsAccessible,
        row.authRateLimitsAccessible,
        row.authWalletAddressesAccessible,
        row.authSolanaWalletsAccessible,
        row.reviewOrdersAccessible,
        row.reviewOrderEventsAccessible,
        row.stablecoinPaymentIntentsAccessible,
        row.stablecoinPaymentClaimsAccessible,
        row.stablecoinReconciliationsAccessible,
        row.stablecoinPaymentConfirmationsAccessible,
        row.paymentVerifierHealthAccessible,
        row.reviewDeliverablesAccessible,
      ].every((value) => value === 0 || value === 1),
  );
}

export async function checkRuntimeConfiguration(): Promise<boolean> {
  const { stablecoinPaymentConfiguration } = await import(
    "./stablecoin-payment-config.ts"
  );
  const stablecoinPayments = await stablecoinPaymentConfiguration();
  if (isContainerRuntime()) {
    const {
      publicOrigin,
      rateLimitSecret,
      reviewCapabilitySecret,
      secretIsolation,
      administratorAllowlist,
      accountAuthentication,
      databaseConnection,
      ingressBoundary,
      accessIdentity,
      deliverableStorage,
    } = runtimeConfigurationSnapshot();
    return Boolean(
      publicOrigin &&
        rateLimitSecret &&
        reviewCapabilitySecret &&
        secretIsolation &&
        administratorAllowlist &&
        accountAuthentication &&
        databaseConnection &&
        ingressBoundary &&
        accessIdentity &&
        (process.env.NODEZUNO_LOCAL_PREVIEW === "true" || deliverableStorage) &&
        (process.env.NODEZUNO_PUBLIC_INDEXING !== "true" ||
          process.env.NODEZUNO_LEGAL_LAUNCH_APPROVED === "true") &&
        stablecoinPayments.ready,
    );
  }
  const { siteDeliverablesBucket, siteEnvironmentValue } = await import("./sites-environment.ts");
  const [
    rateLimitSecret,
    betterAuthSecret,
    betterAuthUrl,
    localPreview,
    reviewCapabilitySecret,
    deliverablesBucket,
    administratorWallets,
  ] = await Promise.all([
    siteEnvironmentValue("RATE_LIMIT_SECRET"),
    siteEnvironmentValue("BETTER_AUTH_SECRET"),
    siteEnvironmentValue("BETTER_AUTH_URL"),
    siteEnvironmentValue("NODEZUNO_LOCAL_PREVIEW"),
    siteEnvironmentValue("REVIEW_CAPABILITY_SECRET"),
    siteDeliverablesBucket(),
    siteEnvironmentValue("NODEZUNO_ADMIN_WALLET_ADDRESSES"),
  ]);
  const normalizedRateLimitSecret = normalizedRuntimeSecret(
    typeof rateLimitSecret === "string" ? rateLimitSecret : undefined,
  );
  const normalizedBetterAuthSecret = normalizedRuntimeSecret(
    typeof betterAuthSecret === "string"
      ? betterAuthSecret
      : undefined,
  );
  const normalizedReviewCapabilitySecret = normalizedRuntimeSecret(
    typeof reviewCapabilitySecret === "string"
      ? reviewCapabilitySecret
      : undefined,
  );
  const administratorIdentityReady = parseAdministratorWalletAllowlist(
    typeof administratorWallets === "string"
      ? administratorWallets
      : undefined,
  ).size > 0;
  const deliverableStorageReady =
    localPreview === "true" || Boolean(deliverablesBucket);
  return Boolean(
    normalizedRateLimitSecret &&
      normalizedBetterAuthSecret &&
      normalizedReviewCapabilitySecret &&
      allValuesAreDistinct([
        normalizedRateLimitSecret,
        normalizedBetterAuthSecret,
        normalizedReviewCapabilitySecret,
      ]) &&
      typeof betterAuthUrl === "string" &&
      normalizeApplicationOrigin(
        betterAuthUrl,
        localPreview === "true",
      ) === betterAuthUrl &&
      administratorIdentityReady &&
      deliverableStorageReady &&
      stablecoinPayments.ready,
  );
}

export async function listPublicStatus(): Promise<{
  services: PublicStatusService[];
  incidents: PublicIncident[];
}> {
  const db = await getDatabase();
  const [serviceResult, incidentResult] = await Promise.all([
    db
      .prepare(
        `SELECT slug, name, description, state, updated_at AS updatedAt
         FROM status_services
         WHERE visible = 1
         ORDER BY sort_order ASC, name ASC`,
      )
      .all<PublicStatusService>(),
    db
      .prepare(
        `SELECT id, slug, title, severity, state, impact,
                started_at AS startedAt, resolved_at AS resolvedAt,
                updated_at AS updatedAt
         FROM status_incidents
         ORDER BY started_at DESC
         LIMIT 20`,
      )
      .all<PublicIncident>(),
  ]);
  return {
    services: serviceResult.results ?? [],
    incidents: incidentResult.results ?? [],
  };
}

export async function listPublicChains(): Promise<PublicChain[]> {
  const db = await getDatabase();
  const result = await db
    .prepare(
      `SELECT slug, name, family, finality_model AS finality,
              support_stage AS stage, capabilities_json AS capabilitiesJson,
              tone, verified_at AS verifiedAt, updated_at AS updatedAt
       FROM chains
       WHERE visible = 1
       ORDER BY sort_order ASC, name ASC`,
    )
    .all<Omit<PublicChain, "capabilities"> & { capabilitiesJson: string }>();
  return (result.results ?? []).map(
    ({ capabilitiesJson, ...row }) => ({
      ...row,
      capabilities: parseStringArray(capabilitiesJson),
    }),
  );
}

function parseStringArray(value: string): string[] {
  try {
    const parsed = JSON.parse(value) as unknown;
    return Array.isArray(parsed)
      ? parsed.filter((item): item is string => typeof item === "string")
      : [];
  } catch {
    return [];
  }
}

export async function consumeRateLimit(options: {
  scope: string;
  subjectHash: string;
  limit: number;
  windowMs: number;
  now?: number;
  database?: D1Database;
}): Promise<{ remaining: number; retryAfterSeconds: number }> {
  const db = options.database ?? (await getDatabase());
  const now = options.now ?? Date.now();
  const windowStart = Math.floor(now / options.windowMs) * options.windowMs;
  const expiresAt = windowStart + options.windowMs * 2;
  const id = `${options.scope}:${options.subjectHash}:${windowStart}`;

  const row = await db
    .prepare(
      `INSERT INTO rate_limit_windows
         (id, scope, subject_hash, window_start, count, expires_at)
       VALUES (?, ?, ?, ?, 1, ?)
       ON CONFLICT(id) DO UPDATE SET count = count + 1
       RETURNING count`,
    )
    .bind(
      id,
      options.scope,
      options.subjectHash,
      windowStart,
      expiresAt,
    )
    .first<{ count: number }>();

  const count = row?.count ?? options.limit + 1;
  const retryAfterSeconds = Math.max(
    1,
    Math.ceil((windowStart + options.windowMs - now) / 1000),
  );
  if (count > options.limit) {
    throw new HttpProblem(
      429,
      "rate_limit_exceeded",
      "Too many requests. Please try again later.",
      undefined,
      { "Retry-After": String(retryAfterSeconds) },
    );
  }

  if (Math.random() < 0.01) {
    await db
      .prepare("DELETE FROM rate_limit_windows WHERE expires_at < ?")
      .bind(now)
      .run();
  }
  return {
    remaining: Math.max(0, options.limit - count),
    retryAfterSeconds,
  };
}

export async function updateStatusService(options: {
  slug: string;
  state: PublicStatusService["state"];
  description?: string;
  actorEmail: string;
}): Promise<PublicStatusService | null> {
  const db = await getDatabase();
  const before = await db
    .prepare(
      `SELECT slug, name, description, state, updated_at AS updatedAt
       FROM status_services WHERE slug = ? LIMIT 1`,
  )
    .bind(options.slug)
    .first<PublicStatusService>();
  if (!before) return null;
  const now = Date.now();
  const description = options.description ?? before.description;
  await db.batch([
    db
      .prepare(
        `UPDATE status_services
         SET state = ?, description = ?, updated_at = ?
         WHERE slug = ?`,
      )
      .bind(options.state, description, now, options.slug),
    db
      .prepare(
        `INSERT INTO admin_audit_events
          (id, actor_email, action, entity_type, entity_id, before_json,
           after_json, created_at)
         VALUES (?, ?, 'status.service.update', 'status_service', ?, ?, ?, ?)`,
      )
      .bind(
        crypto.randomUUID(),
        options.actorEmail,
        options.slug,
        JSON.stringify(before),
        JSON.stringify({ state: options.state, description }),
        now,
      ),
  ]);
  return db
    .prepare(
      `SELECT slug, name, description, state, updated_at AS updatedAt
       FROM status_services WHERE slug = ? LIMIT 1`,
    )
    .bind(options.slug)
    .first<PublicStatusService>();
}

export async function updateChainStage(options: {
  slug: string;
  stage: PublicChain["stage"];
  actorEmail: string;
}): Promise<PublicChain | null> {
  const db = await getDatabase();
  const before = await db
    .prepare(
      `SELECT slug, name, family, finality_model AS finality,
              support_stage AS stage, capabilities_json AS capabilitiesJson,
              tone, verified_at AS verifiedAt, updated_at AS updatedAt
       FROM chains WHERE slug = ? LIMIT 1`,
    )
    .bind(options.slug)
    .first<Omit<PublicChain, "capabilities"> & { capabilitiesJson: string }>();
  if (!before) return null;
  const capabilities = parseStringArray(before.capabilitiesJson);
  if (
    (options.stage === "full" || options.stage === "data_only") &&
    capabilities.length === 0
  ) {
    throw new HttpProblem(
      409,
      "chain_capabilities_unverified",
      "Publish verified capabilities before promoting this chain.",
    );
  }
  const now = Date.now();
  const verifiedAt =
    options.stage === "planned" || options.stage === "preview" ? null : now;
  await db.batch([
    db
      .prepare(
        `UPDATE chains
         SET support_stage = ?, verified_at = ?, updated_at = ?
         WHERE slug = ?`,
      )
      .bind(options.stage, verifiedAt, now, options.slug),
    db
      .prepare(
        `INSERT INTO admin_audit_events
          (id, actor_email, action, entity_type, entity_id, before_json,
           after_json, created_at)
         VALUES (?, ?, 'chain.stage.update', 'chain', ?, ?, ?, ?)`,
      )
      .bind(
        crypto.randomUUID(),
        options.actorEmail,
        options.slug,
        JSON.stringify(before),
        JSON.stringify({ stage: options.stage, verifiedAt }),
        now,
      ),
  ]);
  const row = await db
    .prepare(
      `SELECT slug, name, family, finality_model AS finality,
              support_stage AS stage, capabilities_json AS capabilitiesJson,
              tone, verified_at AS verifiedAt, updated_at AS updatedAt
       FROM chains WHERE slug = ? LIMIT 1`,
    )
    .bind(options.slug)
    .first<Omit<PublicChain, "capabilities"> & { capabilitiesJson: string }>();
  if (!row) return null;
  const { capabilitiesJson, ...chain } = row;
  return { ...chain, capabilities: parseStringArray(capabilitiesJson) };
}

import { accountIdentityFromRequest } from "./account-identity.ts";
import { reviewCapabilityHash } from "./crypto.ts";
import { getDatabase } from "./database-binding.ts";
import {
  deterministicNotificationDeliveryId,
  sealedNotificationPayload,
} from "./notification-outbox.ts";
import { HttpProblem } from "./http.ts";
import { stablecoinPaymentConfiguration } from "./stablecoin-payment-config.ts";
import { stablecoinPaymentForOrder } from "./stablecoin-payment-store.ts";
import {
  listStablecoinPaymentConfirmations,
  listStablecoinReconciliationCases,
} from "./stablecoin-payment-records.ts";
import { listReviewDeliverables } from "./review-deliverables.ts";

export const REVIEW_ORDER_ID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const ACCESS_MAX_AGE_SECONDS = 30 * 24 * 60 * 60;

export type ReviewOrderStatus =
  | "qualification_pending"
  | "needs_information"
  | "proposal_ready"
  | "deposit_pending"
  | "deposit_paid"
  | "scheduled"
  | "in_review"
  | "remediation"
  | "balance_due"
  | "paid"
  | "payment_refunded"
  | "completed"
  | "declined"
  | "cancelled";


type ReviewOrderRow = {
  id: string;
  reference: string;
  status: ReviewOrderStatus;
  contactName: string;
  workEmail: string;
  company: string;
  website: string | null;
  teamType: string;
  targetChain: string;
  auditedBaseline: string;
  proposedRelease: string;
  changeSummary: string;
  affectedContracts: number;
  changedLines: number | null;
  artifactReadyDate: string | null;
  targetReleaseDate: string | null;
  publicLinks: string | null;
  totalAmount: number;
  depositAmount: number;
  balanceAmount: number;
  currency: string;
  proposalVersion: number | null;
  proposalTitle: string | null;
  proposalScope: string | null;
  proposalExclusions: string | null;
  proposalReviewer: string | null;
  proposalIssuedAt: number | null;
  proposalExpiresAt: number | null;
  proposalAcceptedAt: number | null;
  nextAction: string | null;
  telegramUsername: string | null;
  submittedByAccountId: string | null;
  accessTokenHash: string;
  requestHash: string;
  createdAt: number;
  updatedAt: number;
  expiresAt: number;
};

const ORDER_SELECT = `
  SELECT id, reference, status, contact_name AS contactName,
         work_email AS workEmail, company, website,
         team_type AS teamType, target_chain AS targetChain,
         audited_baseline AS auditedBaseline,
         proposed_release AS proposedRelease,
         change_summary AS changeSummary,
         affected_contracts AS affectedContracts,
         changed_lines AS changedLines,
         artifact_ready_date AS artifactReadyDate,
         target_release_date AS targetReleaseDate,
         public_links AS publicLinks, total_amount AS totalAmount,
         deposit_amount AS depositAmount, balance_amount AS balanceAmount,
         currency, proposal_version AS proposalVersion,
         proposal_title AS proposalTitle, proposal_scope AS proposalScope,
         proposal_exclusions AS proposalExclusions,
         proposal_reviewer AS proposalReviewer,
         proposal_issued_at AS proposalIssuedAt,
         proposal_expires_at AS proposalExpiresAt,
         proposal_accepted_at AS proposalAcceptedAt,
         next_action AS nextAction, telegram_username AS telegramUsername,
         submitted_by_account_id AS submittedByAccountId,
         access_token_hash AS accessTokenHash, request_hash AS requestHash,
         created_at AS createdAt, updated_at AS updatedAt,
         expires_at AS expiresAt
  FROM review_orders`;


export async function authorizeReviewOrder(request: Request, id: string): Promise<ReviewOrderRow> {
  const db = await getDatabase();
  const order = await findReviewOrderById(id, db);
  if (!order || order.expiresAt <= Date.now()) {
    throw new HttpProblem(404, "review_order_not_found", "The review request was not found.");
  }
  const identity = await accountIdentityFromRequest(request);
  if (identity?.accountId && identity.accountId === order.submittedByAccountId) return order;
  const token = reviewCookieToken(request, id);
  if (token && await accessTokenMatches(order.accessTokenHash, token)) return order;
  throw new HttpProblem(401, "review_access_required", "Use the private tracking link or the account that owns this request.");
}

export async function exchangeReviewAccess(options: {
  request: Request;
  id: string;
  accessToken: string;
}): Promise<{ order: ReviewOrderRow; setCookie: string }> {
  if (!/^[A-Za-z0-9_-]{40,100}$/.test(options.accessToken)) {
    throw new HttpProblem(401, "review_access_invalid", "The private tracking capability is invalid.");
  }
  const db = await getDatabase();
  const order = await findReviewOrderById(options.id, db);
  if (
    !order ||
    order.expiresAt <= Date.now() ||
    !(await accessTokenMatches(order.accessTokenHash, options.accessToken))
  ) {
    throw new HttpProblem(401, "review_access_invalid", "The private tracking capability is invalid.");
  }
  const identity = await accountIdentityFromRequest(options.request);
  if (identity?.accountId && !order.submittedByAccountId) {
    await db.prepare(`UPDATE review_orders SET submitted_by_account_id = ?, updated_at = ?
      WHERE id = ? AND submitted_by_account_id IS NULL`).bind(identity.accountId, Date.now(), order.id).run();
    order.submittedByAccountId = identity.accountId;
  }
  const secure = new URL(options.request.url).protocol === "https:";
  const cookie = [
    `nz_review_access=${order.id}.${options.accessToken}`,
    `Path=/api/v1/review-orders/${order.id}`,
    `Max-Age=${ACCESS_MAX_AGE_SECONDS}`,
    "HttpOnly",
    "SameSite=Lax",
    ...(secure ? ["Secure"] : []),
  ].join("; ");
  return { order, setCookie: cookie };
}

export async function publicReviewOrder(order: ReviewOrderRow) {
  const [stablecoinPayment, paymentConfirmations, deliverables] = await Promise.all([
    stablecoinPaymentForOrder(order.id, visiblePaymentPhase(order.status)),
    listStablecoinPaymentConfirmations(order.id),
    listReviewDeliverables(order.id),
  ]);
  const proposal = order.proposalVersion === null || !stablecoinPayment ? null : {
    version: order.proposalVersion,
    status: order.proposalAcceptedAt ? "accepted" : "issued",
    title: order.proposalTitle,
    scope: order.proposalScope,
    exclusions: order.proposalExclusions,
    reviewer: order.proposalReviewer,
    currency: order.currency,
    totalAmount: order.totalAmount,
    depositAmount: order.depositAmount,
    balanceAmount: order.balanceAmount,
    issuedAt: iso(order.proposalIssuedAt),
    expiresAt: iso(order.proposalExpiresAt),
    acceptedAt: iso(order.proposalAcceptedAt),
  };
  return {
    id: order.id,
    reference: order.reference,
    status: order.status,
    company: order.company,
    targetChain: order.targetChain,
    createdAt: iso(order.createdAt),
    updatedAt: iso(order.updatedAt),
    nextAction: order.nextAction,
    telegramUsername: order.telegramUsername,
    proposal,
    stablecoinPayment,
    paymentConfirmations,
    deliverables,
  };
}

function visiblePaymentPhase(status: ReviewOrderStatus): "deposit" | "balance" | null {
  if (["proposal_ready", "deposit_pending", "deposit_paid", "scheduled", "in_review", "remediation"].includes(status)) {
    return "deposit";
  }
  if (["balance_due", "paid", "completed"].includes(status)) return "balance";
  return null;
}

export type ReviewOrderView = Awaited<ReturnType<typeof publicReviewOrder>>;

export async function adminReviewOrder(order: ReviewOrderRow) {
  const [publicOrder, deliverables, paymentReconciliations] = await Promise.all([
    publicReviewOrder(order),
    listReviewDeliverables(order.id, true),
    listStablecoinReconciliationCases(order.id),
  ]);
  return {
    ...publicOrder,
    deliverables,
    paymentReconciliations,
    application: {
      contactName: order.contactName,
      workEmail: order.workEmail,
      website: order.website,
      teamType: order.teamType,
      auditedBaseline: order.auditedBaseline,
      proposedRelease: order.proposedRelease,
      changeSummary: order.changeSummary,
      affectedContracts: order.affectedContracts,
      changedLines: order.changedLines,
      artifactReadyDate: order.artifactReadyDate,
      targetReleaseDate: order.targetReleaseDate,
      publicLinks: order.publicLinks,
      telegramUsername: order.telegramUsername,
    },
  };
}

export type AdminReviewOrderView = Awaited<ReturnType<typeof adminReviewOrder>>;

export async function listAdminReviewOrders(limit = 100): Promise<ReviewOrderRow[]> {
  const db = await getDatabase();
  const result = await db.prepare(`${ORDER_SELECT} ORDER BY created_at DESC LIMIT ?`)
    .bind(Math.max(1, Math.min(200, Math.trunc(limit)))).all<ReviewOrderRow>();
  return result.results ?? [];
}

export async function listReviewOrdersForAccount(accountId: string, limit = 50): Promise<ReviewOrderRow[]> {
  const db = await getDatabase();
  const result = await db.prepare(`${ORDER_SELECT} WHERE submitted_by_account_id = ? AND expires_at > ? ORDER BY created_at DESC LIMIT ?`)
    .bind(accountId, Date.now(), Math.max(1, Math.min(100, Math.trunc(limit)))).all<ReviewOrderRow>();
  return result.results ?? [];
}

export async function adminUpdateReviewOrder(options: { id: string; actorEmail: string; body: unknown }): Promise<ReviewOrderRow> {
  if (!options.body || typeof options.body !== "object" || Array.isArray(options.body)) throw new HttpProblem(422, "validation_failed", "Send a valid historical payment decision.");
  const body = options.body as Record<string, unknown>;
  if (body.action !== "confirm_payment_manually") throw new HttpProblem(410, "legacy_records_read_only", "Historical order records are read-only. Manage current cybersecurity engagements in the engagement workspace.");
  if (Object.keys(body).some((key) => !["action", "note"].includes(key))) throw new HttpProblem(422, "validation_failed", "Remove unsupported historical payment decision fields.");
  const db = await getDatabase();
  const order = await findReviewOrderById(options.id, db);
  if (!order) throw new HttpProblem(404, "review_order_not_found", "The historical order record was not found.");
  const config = await stablecoinPaymentConfiguration();
  if (config.mode !== "manual_ethereum") throw new HttpProblem(409, "manual_payment_confirmation_unavailable", "Manual payment confirmation is not enabled for this deployment.");
  const phase = order.status === "deposit_pending" ? "deposit" : order.status === "balance_due" ? "balance" : null;
  if (!phase) throw new HttpProblem(409, "review_transition_invalid", "Only an existing pending payment can be manually confirmed.");
  const claim = await db.prepare(`SELECT c.id, c.transaction_hash AS transactionHash
    FROM review_stablecoin_payment_claims c
    JOIN review_stablecoin_payment_intents i ON i.id = c.payment_intent_id
    WHERE i.review_order_id = ? AND i.phase = ? AND i.state = 'manual_review'
      AND c.state = 'manual_review' AND c.failure_code IS NULL AND c.attempt_count = 0
      AND c.observed_sender IS NULL AND c.observed_token_contract IS NULL
      AND c.observed_recipient_address IS NULL AND c.observed_amount_atomic IS NULL
    ORDER BY c.created_at DESC LIMIT 1`).bind(order.id, phase).first<{ id: string; transactionHash: string }>();
  if (!claim) throw new HttpProblem(409, "manual_payment_claim_missing", "No customer-submitted historical transaction is awaiting manual confirmation.");
  const note = requiredHistoricalPaymentNote(body.note);
  const now = Date.now();
  const status: ReviewOrderStatus = phase === "deposit" ? "deposit_paid" : "paid";
  const nextAction = phase === "deposit"
    ? "Nodezuno manually checked the submitted transaction under the historical accepted agreement."
    : "Nodezuno manually checked the final payment under the historical accepted agreement.";
  const manualPaymentAudit = { claimId: claim.id, transactionHash: claim.transactionHash, note, phase };
  const [deliveryId, payload] = await Promise.all([
    deterministicNotificationDeliveryId("review.lifecycle.buyer", order.id, "payment_manually_confirmed", String(order.updatedAt), String(order.proposalVersion ?? 0)),
    sealedNotificationPayload({ action: "payment_manually_confirmed", message: nextAction, reference: order.reference, reviewOrderId: order.id }),
  ]);
  const results = await db.batch([
    db.prepare(`UPDATE review_orders SET status = ?, next_action = ?, updated_at = ?
      WHERE id = ? AND status = ? AND EXISTS (
        SELECT 1 FROM review_stablecoin_payment_claims c
        JOIN review_stablecoin_payment_intents i ON i.id = c.payment_intent_id
        WHERE c.id = ? AND c.state = 'manual_review' AND i.state = 'manual_review'
          AND i.review_order_id = review_orders.id AND i.phase = ?
          AND c.failure_code IS NULL AND c.attempt_count = 0
      )`).bind(status, nextAction, now, order.id, order.status, claim.id, phase),
    db.prepare(`INSERT INTO review_order_events
      (id, review_order_id, event_type, actor_type, actor_email, detail_json, created_at)
      SELECT ?, ?, 'admin.confirm_payment_manually', 'admin', ?, ?, ?
      WHERE EXISTS (SELECT 1 FROM review_orders WHERE id = ? AND status = ? AND updated_at = ?)`).bind(
        crypto.randomUUID(), order.id, options.actorEmail, JSON.stringify({ from: order.status, to: status, manualPaymentAudit }), now, order.id, status, now,
      ),
    db.prepare(`INSERT INTO admin_audit_events
      (id, actor_email, action, entity_type, entity_id, before_json, after_json, created_at)
      SELECT ?, ?, 'historical_payment.manual_confirmation', 'review_order', ?, ?, ?, ?
      WHERE EXISTS (SELECT 1 FROM review_orders WHERE id = ? AND status = ? AND updated_at = ?)`).bind(
        crypto.randomUUID(), options.actorEmail, order.id,
        JSON.stringify({ status: order.status }), JSON.stringify({ status, manualPaymentAudit }), now, order.id, status, now,
      ),
    db.prepare(`INSERT OR IGNORE INTO notification_outbox
      (id, delivery_id, topic, entity_id, state, attempts, template_version,
       payload_json, payload_hash, available_at, created_at, updated_at)
      SELECT ?, ?, 'review.lifecycle.buyer', ?, 'pending', 0,
             'review-lifecycle-buyer-v1', ?, ?, ?, ?, ?
      WHERE EXISTS (SELECT 1 FROM review_orders WHERE id = ? AND status = ? AND updated_at = ?)`).bind(
        deliveryId, deliveryId, order.id, payload.json, payload.hash, now, now, now, order.id, status, now,
      ),
  ]);
  if (Number(results[0]?.meta?.changes ?? 0) !== 1) throw new HttpProblem(409, "review_transition_conflict", "The historical payment record changed. Reload it before retrying.");
  const updated = await findReviewOrderById(order.id, db);
  if (!updated) throw new HttpProblem(503, "review_order_unavailable", "The historical payment record could not be reloaded.");
  return updated;
}

function requiredHistoricalPaymentNote(value: unknown): string {
  const note = typeof value === "string" ? value.trim().replace(/\r\n?/g, "\n") : "";
  if (note.length < 12 || note.length > 4000 || /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(note)) {
    throw new HttpProblem(422, "validation_failed", "Use 12 to 4000 plain-text characters.");
  }
  return note;
}

async function findReviewOrderById(id: string, db: D1Database): Promise<ReviewOrderRow | null> {
  return (await db.prepare(`${ORDER_SELECT} WHERE id = ? LIMIT 1`).bind(id).first<ReviewOrderRow>()) ?? null;
}

async function accessTokenMatches(expected: string, token: string): Promise<boolean> {
  const actual = await reviewCapabilityHash("review-order-access", token);
  return constantTimeEqual(expected, actual);
}

function reviewCookieToken(request: Request, id: string): string | null {
  const cookie = request.headers.get("cookie") ?? "";
  const match = cookie.match(/(?:^|;\s*)nz_review_access=([^;]+)/);
  if (!match) return null;
  const value = decodeURIComponent(match[1]);
  const prefix = `${id}.`;
  return value.startsWith(prefix) ? value.slice(prefix.length) : null;
}

function constantTimeEqual(left: string, right: string): boolean {
  if (left.length !== right.length) return false; let mismatch = 0; for (let i = 0; i < left.length; i += 1) mismatch |= left.charCodeAt(i) ^ right.charCodeAt(i); return mismatch === 0;
}
function iso(value: number | null): string | null { return value === null ? null : new Date(value).toISOString(); }

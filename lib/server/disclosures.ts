import { getDatabase } from "./database-binding.ts";
import { consumeRateLimit } from "./database.ts";
import { privateHash, sha256Hex, stableStringify } from "./crypto.ts";
import { HttpProblem } from "./http.ts";

export const disclosureStates = ["submitted", "triage", "needs_researcher", "accepted", "declined", "closed"] as const;
export type DisclosureState = typeof disclosureStates[number];
export type DisclosureMessage = { id: string; actorType: "reporter" | "admin"; body: string; createdAt: number };
export type SecurityDisclosure = {
  id: string; title: string; ecosystem: string; affectedAsset: string; summary: string;
  impact: string; reproductionSteps: string; state: DisclosureState; createdAt: number; updatedAt: number;
};
type DisclosureRow = SecurityDisclosure & { reporterHash: string; idempotencyKey: string; requestHash: string };
type MessageRow = { id: string; actorType: "reporter" | "admin"; body: string; createdAt: number };

function object(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value) && Object.getPrototypeOf(value) === Object.prototype;
}

function text(value: unknown, field: string, min: number, max: number): string {
  if (typeof value !== "string") throw new HttpProblem(422, "disclosure_invalid", `${field} must be text.`);
  const result = value.trim();
  if (result.length < min || result.length > max || /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/.test(result)) {
    throw new HttpProblem(422, "disclosure_invalid", `${field} must be between ${min} and ${max} characters and contain no control characters.`);
  }
  return result;
}

function parseDisclosure(body: unknown) {
  if (!object(body)) throw new HttpProblem(422, "disclosure_invalid", "Provide a vulnerability disclosure.");
  const allowed = new Set(["title", "ecosystem", "affectedAsset", "summary", "impact", "reproductionSteps"]);
  if (Object.keys(body).some((key) => !allowed.has(key))) throw new HttpProblem(422, "disclosure_invalid", "The disclosure contains unsupported fields. Do not include credentials or private keys.");
  return {
    title: text(body.title, "Title", 8, 180),
    ecosystem: text(body.ecosystem, "Ecosystem", 1, 80),
    affectedAsset: text(body.affectedAsset, "Affected asset", 3, 500),
    summary: text(body.summary, "Summary", 100, 8000),
    impact: text(body.impact, "Impact", 20, 3000),
    reproductionSteps: text(body.reproductionSteps, "Reproduction steps", 20, 8000),
  };
}

function disclosureFromRow(row: DisclosureRow): SecurityDisclosure {
  return { id: row.id, title: row.title, ecosystem: row.ecosystem, affectedAsset: row.affectedAsset,
    summary: row.summary, impact: row.impact, reproductionSteps: row.reproductionSteps,
    state: row.state, createdAt: row.createdAt, updatedAt: row.updatedAt };
}

async function reporterHash(accountId: string) {
  return privateHash("security-disclosure-reporter", accountId);
}

async function disclosureStorageWrite<T>(write: () => Promise<T>): Promise<T> {
  try {
    return await write();
  } catch (error) {
    if (error instanceof Error && error.message.includes("disclosure storage budget exceeded")) {
      throw new HttpProblem(429, "disclosure_storage_budget_reached", "Confidential disclosure storage is at its free-tier limit. New reports and updates are temporarily unavailable.");
    }
    throw error;
  }
}

const selectColumns = `id, reporter_hash AS reporterHash, title, ecosystem, affected_asset AS affectedAsset,
  summary, impact, reproduction_steps AS reproductionSteps, state, idempotency_key AS idempotencyKey,
  request_hash AS requestHash, created_at AS createdAt, updated_at AS updatedAt`;

export async function createSecurityDisclosure(options: { accountId: string; idempotencyKey: string; body: unknown }): Promise<{ disclosure: SecurityDisclosure; replayed: boolean }> {
  const input = parseDisclosure(options.body);
  const database = await getDatabase();
  const ownerHash = await reporterHash(options.accountId);
  await consumeRateLimit({ scope: "disclosure:create", subjectHash: ownerHash, limit: 5, windowMs: 24 * 60 * 60 * 1000, database });
  const requestHash = await sha256Hex(stableStringify(input));
  const id = crypto.randomUUID();
  const now = Date.now();
  await disclosureStorageWrite(() => database.batch([
    database.prepare(`INSERT OR IGNORE INTO security_disclosures
      (id, reporter_hash, title, ecosystem, affected_asset, summary, impact, reproduction_steps,
       state, idempotency_key, request_hash, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'submitted', ?, ?, ?, ?)`)
      .bind(id, ownerHash, input.title, input.ecosystem, input.affectedAsset, input.summary,
        input.impact, input.reproductionSteps, options.idempotencyKey, requestHash, now, now),
    database.prepare(`INSERT INTO security_disclosure_events (id, disclosure_id, actor_type, actor_hash, event_type, detail_json, created_at)
      SELECT ?, id, 'reporter', ?, 'disclosure.submitted', ?, ? FROM security_disclosures WHERE id = ?`)
      .bind(crypto.randomUUID(), ownerHash, JSON.stringify({ contentHash: requestHash }), now, id),
  ]));
  const inserted = await database.prepare(`SELECT ${selectColumns} FROM security_disclosures WHERE id = ? LIMIT 1`).bind(id).first<DisclosureRow>();
  if (inserted) {
    return { disclosure: disclosureFromRow(inserted), replayed: false };
  }
  const existing = await database.prepare(`SELECT ${selectColumns} FROM security_disclosures WHERE reporter_hash = ? AND idempotency_key = ? LIMIT 1`)
    .bind(ownerHash, options.idempotencyKey).first<DisclosureRow>();
  if (existing) {
    if (existing.requestHash !== requestHash) throw new HttpProblem(409, "idempotency_conflict", "This request key was already used for different disclosure content.");
    return { disclosure: disclosureFromRow(existing), replayed: true };
  }
  throw new HttpProblem(503, "disclosure_unavailable", "The disclosure could not be stored.");
}

export async function listCustomerDisclosures(accountId: string): Promise<SecurityDisclosure[]> {
  const database = await getDatabase();
  const rows = await database.prepare(`SELECT ${selectColumns} FROM security_disclosures WHERE reporter_hash = ? ORDER BY created_at DESC, id DESC LIMIT 20`)
    .bind(await reporterHash(accountId)).all<DisclosureRow>();
  return (rows.results ?? []).map(disclosureFromRow);
}

export async function listAdminDisclosures(limit = 100): Promise<SecurityDisclosure[]> {
  const database = await getDatabase();
  const safeLimit = Number.isInteger(limit) ? Math.max(1, Math.min(100, limit)) : 100;
  const rows = await database.prepare(`SELECT ${selectColumns} FROM security_disclosures ORDER BY created_at DESC, id DESC LIMIT ${safeLimit}`).all<DisclosureRow>();
  return (rows.results ?? []).map(disclosureFromRow);
}

async function getDisclosure(id: string, ownerHash?: string): Promise<SecurityDisclosure> {
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id)) throw new HttpProblem(404, "disclosure_not_found", "The disclosure was not found.");
  const database = await getDatabase();
  const row = ownerHash
    ? await database.prepare(`SELECT ${selectColumns} FROM security_disclosures WHERE id = ? AND reporter_hash = ? LIMIT 1`).bind(id, ownerHash).first<DisclosureRow>()
    : await database.prepare(`SELECT ${selectColumns} FROM security_disclosures WHERE id = ? LIMIT 1`).bind(id).first<DisclosureRow>();
  if (!row) throw new HttpProblem(404, "disclosure_not_found", "The disclosure was not found.");
  return disclosureFromRow(row);
}

export async function getCustomerDisclosure(id: string, accountId: string) {
  const disclosure = await getDisclosure(id, await reporterHash(accountId));
  const database = await getDatabase();
  const messages = await database.prepare(`SELECT id, actor_type AS actorType, body, created_at AS createdAt FROM security_disclosure_messages WHERE disclosure_id = ? ORDER BY created_at, rowid LIMIT 100`)
    .bind(id).all<MessageRow>();
  return { disclosure, messages: messages.results ?? [] };
}

export async function getAdminDisclosure(id: string) {
  const disclosure = await getDisclosure(id);
  const database = await getDatabase();
  const messages = await database.prepare(`SELECT id, actor_type AS actorType, body, created_at AS createdAt FROM security_disclosure_messages WHERE disclosure_id = ? ORDER BY created_at, rowid LIMIT 100`)
    .bind(id).all<MessageRow>();
  return { disclosure, messages: messages.results ?? [] };
}

export async function addDisclosureMessage(options: { id: string; actorType: "reporter" | "admin"; accountId?: string; actorHash?: string; body: unknown }) {
  const content = text(options.body, "Message", 1, 8000);
  const database = await getDatabase();
  const ownerHash = options.actorType === "reporter" && options.accountId ? await reporterHash(options.accountId) : null;
  const authorHash = ownerHash ?? options.actorHash;
  if (!authorHash || !/^[a-f0-9]{64}$/.test(authorHash)) throw new HttpProblem(403, "disclosure_access_denied", "This account cannot access the disclosure.");
  const current = ownerHash ? await getDisclosure(options.id, ownerHash) : await getDisclosure(options.id);
  if (current.state === "closed" || current.state === "declined") throw new HttpProblem(409, "disclosure_closed", "This disclosure is closed to new messages.");
  const rateSubject = ownerHash ?? await privateHash("security-disclosure-admin", authorHash);
  await consumeRateLimit({ scope: `disclosure:message:${options.actorType}`, subjectHash: rateSubject, limit: 20, windowMs: 60 * 60 * 1000, database });
  const messageId = crypto.randomUUID();
  const now = Date.now();
  await disclosureStorageWrite(() => database.batch([
    database.prepare(`INSERT INTO security_disclosure_messages (id, disclosure_id, actor_type, actor_hash, body, created_at)
      SELECT ?, id, ?, ?, ?, ? FROM security_disclosures WHERE id = ? AND state NOT IN ('closed','declined')${ownerHash ? " AND reporter_hash = ?" : ""}`)
      .bind(...(ownerHash ? [messageId, options.actorType, authorHash, content, now, options.id, ownerHash] : [messageId, options.actorType, authorHash, content, now, options.id])),
    database.prepare(`INSERT INTO security_disclosure_events (id, disclosure_id, actor_type, actor_hash, event_type, detail_json, created_at)
      SELECT ?, id, ?, ?, 'disclosure.message_added', ?, ? FROM security_disclosures WHERE id = ? AND state NOT IN ('closed','declined')`)
      .bind(crypto.randomUUID(), options.actorType, authorHash, JSON.stringify({ messageId }), now, options.id),
    database.prepare(`UPDATE security_disclosures SET updated_at = ? WHERE id = ? AND state NOT IN ('closed','declined')`).bind(now, options.id),
  ]));
  const inserted = await database.prepare(`SELECT id, actor_type AS actorType, body, created_at AS createdAt FROM security_disclosure_messages WHERE id = ? LIMIT 1`)
    .bind(messageId).first<MessageRow>();
  if (!inserted) throw new HttpProblem(409, "disclosure_closed", "This disclosure is closed to new messages.");
  return inserted;
}

const transitions: Record<DisclosureState, DisclosureState[]> = {
  submitted: ["triage", "declined"], triage: ["needs_researcher", "accepted", "declined"],
  needs_researcher: ["triage", "declined"], accepted: ["closed"], declined: [], closed: [],
};

export async function transitionSecurityDisclosure(options: { id: string; actorHash: string; state: unknown; note: unknown }) {
  if (!disclosureStates.includes(options.state as DisclosureState)) throw new HttpProblem(422, "disclosure_state_invalid", "Choose a valid disclosure state.");
  const next = options.state as DisclosureState;
  const note = text(options.note, "Status note", 10, 1000);
  const database = await getDatabase();
  const current = await getDisclosure(options.id);
  if (!transitions[current.state].includes(next)) throw new HttpProblem(409, "disclosure_transition_invalid", `A disclosure in ${current.state.replaceAll("_", " ")} cannot move to ${next.replaceAll("_", " ")}.`);
  const now = Date.now();
  const messageId = crypto.randomUUID();
  const actorHash = await privateHash("security-disclosure-admin", options.actorHash);
  await disclosureStorageWrite(() => database.batch([
    database.prepare(`UPDATE security_disclosures SET state = ?, updated_at = ? WHERE id = ? AND state = ?`).bind(next, now, options.id, current.state),
    database.prepare(`INSERT INTO security_disclosure_messages (id, disclosure_id, actor_type, actor_hash, body, created_at)
      SELECT ?, id, 'admin', ?, ?, ? FROM security_disclosures WHERE id = ? AND state = ?`)
      .bind(messageId, actorHash, note, now, options.id, next),
    database.prepare(`INSERT INTO security_disclosure_events (id, disclosure_id, actor_type, actor_hash, event_type, detail_json, created_at)
      SELECT ?, id, 'admin', ?, 'disclosure.state_changed', ?, ? FROM security_disclosures WHERE id = ? AND state = ?`)
      .bind(crypto.randomUUID(), actorHash, JSON.stringify({ from: current.state, to: next, messageId }), now, options.id, next),
  ]));
  return getAdminDisclosure(options.id);
}

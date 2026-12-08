import { getDatabase } from "../database-binding.ts";
import { consumeRateLimit } from "../database.ts";
import { privateHash, sha256Hex, stableStringify } from "../crypto.ts";
import { HttpProblem } from "../http.ts";
import { SECURITY_INTELLIGENCE_NPM_PACKAGES } from "../../security-intelligence-scope.ts";

export const watchlistTargetTypes = ["address", "contract", "domain", "transaction", "project", "package", "other"] as const;
export const MAX_WATCHLIST_ENTRIES = 100;
export type WatchlistTargetType = typeof watchlistTargetTypes[number];

export type WatchlistEntry = {
  id: string;
  label: string;
  network: string;
  targetType: WatchlistTargetType;
  targetValue: string;
  notes: string;
  createdAt: number;
};

type WatchlistRow = {
  id: string;
  label: string;
  network: string;
  targetType: WatchlistTargetType;
  targetValue: string;
  notes: string;
  createdAt: number;
  requestHash?: string;
};

function object(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value) && Object.getPrototypeOf(value) === Object.prototype;
}

function boundedText(value: unknown, field: string, minimum: number, maximum: number, optional = false): string {
  if (optional && value === undefined) return "";
  if (typeof value !== "string") throw new HttpProblem(422, "validation_failed", `${field} must be text.`);
  const normalized = value.trim();
  if (normalized.length < minimum || normalized.length > maximum || /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/.test(normalized)) {
    throw new HttpProblem(422, "validation_failed", `${field} must be between ${minimum} and ${maximum} characters and contain no control characters.`);
  }
  return normalized;
}

function parseBody(body: unknown) {
  if (!object(body)) throw new HttpProblem(422, "validation_failed", "Provide a watchlist entry.");
  const allowed = new Set(["label", "network", "targetType", "targetValue", "notes"]);
  if (Object.keys(body).some((key) => !allowed.has(key))) throw new HttpProblem(422, "validation_failed", "The watchlist entry contains unsupported fields.");
  if (!watchlistTargetTypes.includes(body.targetType as WatchlistTargetType)) throw new HttpProblem(422, "validation_failed", "Choose a supported target type.");
  const result = {
    label: boundedText(body.label, "Label", 2, 120),
    network: boundedText(body.network, "Network", 1, 80),
    targetType: body.targetType as WatchlistTargetType,
    targetValue: boundedText(body.targetValue, "Target", 2, 256),
    notes: body.notes === undefined || body.notes === "" ? "" : boundedText(body.notes, "Notes", 1, 500),
  };
  if (result.targetType === "package" && (result.network !== "npm" || !SECURITY_INTELLIGENCE_NPM_PACKAGES.includes(result.targetValue as typeof SECURITY_INTELLIGENCE_NPM_PACKAGES[number]))) {
    throw new HttpProblem(422, "package_monitoring_unavailable", "Package alerts are currently limited to the curated npm package list. Choose npm and an exact package name from that list.");
  }
  return result;
}

function fromRow(row: WatchlistRow): WatchlistEntry {
  return { id: row.id, label: row.label, network: row.network, targetType: row.targetType, targetValue: row.targetValue, notes: row.notes, createdAt: row.createdAt };
}

export async function listWatchlistEntries(accountId: string): Promise<WatchlistEntry[]> {
  const database = await getDatabase();
  const result = await database.prepare(`SELECT id, label, network, target_type AS targetType,
      target_value AS targetValue, notes, created_at AS createdAt
    FROM security_watchlists WHERE owner_account_id = ? ORDER BY created_at DESC, id DESC`)
    .bind(accountId).all<WatchlistRow>();
  return (result.results ?? []).map(fromRow);
}

export async function createWatchlistEntry(options: {
  accountId: string; idempotencyKey: string; body: unknown;
}): Promise<{ entry: WatchlistEntry; replayed: boolean }> {
  const input = parseBody(options.body);
  const database = await getDatabase();
  const subjectHash = await privateHash("watchlist-owner", options.accountId);
  await consumeRateLimit({ scope: "watchlist:create", subjectHash, limit: 40, windowMs: 60 * 60 * 1000, database });
  const requestHash = await sha256Hex(stableStringify(input));
  const id = crypto.randomUUID();
  const now = Date.now();
  await database.prepare(`INSERT OR IGNORE INTO security_watchlists
      (id, owner_account_id, label, network, target_type, target_value, notes,
       idempotency_key, request_hash, created_at)
    SELECT ?, ?, ?, ?, ?, ?, ?, ?, ?, ?
    WHERE (SELECT COUNT(*) FROM security_watchlists WHERE owner_account_id = ?) < ?`)
    .bind(id, options.accountId, input.label, input.network, input.targetType,
      input.targetValue, input.notes, options.idempotencyKey, requestHash, now,
      options.accountId, MAX_WATCHLIST_ENTRIES).run();
  const existing = await database.prepare(`SELECT id, label, network, target_type AS targetType,
      target_value AS targetValue, notes, created_at AS createdAt, request_hash AS requestHash
    FROM security_watchlists WHERE owner_account_id = ? AND idempotency_key = ? LIMIT 1`)
    .bind(options.accountId, options.idempotencyKey).first<WatchlistRow>();
  if (existing) {
    if (existing.requestHash !== requestHash) throw new HttpProblem(409, "idempotency_conflict", "This request key was already used for a different watchlist entry.");
    return { entry: fromRow(existing), replayed: existing.id !== id };
  }
  const duplicate = await database.prepare(`SELECT id FROM security_watchlists
    WHERE owner_account_id = ? AND network = ? AND target_type = ? AND target_value = ? LIMIT 1`)
    .bind(options.accountId, input.network, input.targetType, input.targetValue).first<{ id: string }>();
  if (duplicate) throw new HttpProblem(409, "watchlist_entry_exists", "This target is already in your watchlist for that network.");
  const count = await database.prepare(`SELECT COUNT(*) AS total FROM security_watchlists WHERE owner_account_id = ?`)
    .bind(options.accountId).first<{ total: number }>();
  if (Number(count?.total ?? 0) >= MAX_WATCHLIST_ENTRIES) throw new HttpProblem(429, "watchlist_limit_reached", `A watchlist can contain at most ${MAX_WATCHLIST_ENTRIES} entries.`);
  throw new HttpProblem(503, "watchlist_unavailable", "The watchlist entry could not be stored.");
}

export async function deleteWatchlistEntry(options: { accountId: string; id: string }): Promise<void> {
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(options.id)) {
    throw new HttpProblem(404, "watchlist_entry_not_found", "The watchlist entry was not found.");
  }
  const database = await getDatabase();
  const deleted = await database.prepare(`DELETE FROM security_watchlists
    WHERE id = ? AND owner_account_id = ? RETURNING id`).bind(options.id, options.accountId).first<{ id: string }>();
  if (!deleted) throw new HttpProblem(404, "watchlist_entry_not_found", "The watchlist entry was not found.");
}

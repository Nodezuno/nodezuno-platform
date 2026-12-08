import assert from "node:assert/strict";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { rm } from "node:fs/promises";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";
import { createWatchlistEntry, deleteWatchlistEntry, listWatchlistEntries } from "../lib/server/watchlists/index.ts";
import { getCustomerPackageAdvisoryAlerts } from "../lib/server/security-intelligence.ts";
import { closeSqliteDatabase } from "../lib/server/sqlite-database.ts";
import { migrateSqlite } from "../scripts/migrate-sqlite.mjs";

const MANAGED = ["NODEZUNO_RUNTIME", "NODEZUNO_DATABASE_DRIVER", "NODEZUNO_SQLITE_PATH", "RATE_LIMIT_SECRET"];
const owner = "11111111-1111-4111-8111-111111111111";
const stranger = "22222222-2222-4222-8222-222222222222";
const input = { label: "Treasury vault", network: "Ethereum Mainnet", targetType: "contract", targetValue: "0x1111111111111111111111111111111111111111", notes: "Public contract address for reference." };

test("customer watchlists are owner-scoped, idempotent, bounded, and removable", async () => {
  const directory = await mkdtemp(path.join(tmpdir(), "nodezuno-watchlists-"));
  const pathname = path.join(directory, "nodezuno.sqlite");
  const previous = Object.fromEntries(MANAGED.map((key) => [key, process.env[key]]));
  try {
    process.env.NODEZUNO_RUNTIME = "container";
    process.env.NODEZUNO_DATABASE_DRIVER = "sqlite";
    process.env.NODEZUNO_SQLITE_PATH = pathname;
    process.env.RATE_LIMIT_SECRET = "watchlist-workspace-tests-rate-limit-secret-with-ample-entropy";
    await migrateSqlite({ pathname });
    const sqlite = new DatabaseSync(pathname);
    for (const [id, email] of [[owner, "watchlist-owner@example.test"], [stranger, "watchlist-stranger@example.test"]]) {
      sqlite.prepare(`INSERT INTO auth_users (id, name, email, email_verified, created_at, updated_at)
        VALUES (?, 'Watchlist Test', ?, 1, 1800000000000, 1800000000000)`).run(id, email);
    }
    sqlite.close();

    const first = await createWatchlistEntry({ accountId: owner, idempotencyKey: "watchlist-entry-idempotency-0001", body: input });
    assert.equal(first.replayed, false);
    assert.equal(first.entry.targetValue, input.targetValue);
    assert.deepEqual((await listWatchlistEntries(owner)).map((entry) => entry.id), [first.entry.id]);
    assert.deepEqual(await listWatchlistEntries(stranger), []);

    const replay = await createWatchlistEntry({ accountId: owner, idempotencyKey: "watchlist-entry-idempotency-0001", body: input });
    assert.equal(replay.replayed, true);
    assert.equal(replay.entry.id, first.entry.id);
    await assert.rejects(createWatchlistEntry({ accountId: owner, idempotencyKey: "watchlist-entry-idempotency-0001", body: { ...input, label: "Changed label" } }), (error) => error?.status === 409 && error?.code === "idempotency_conflict");
    await assert.rejects(createWatchlistEntry({ accountId: owner, idempotencyKey: "watchlist-entry-idempotency-0002", body: input }), (error) => error?.status === 409 && error?.code === "watchlist_entry_exists");
    await assert.rejects(deleteWatchlistEntry({ accountId: stranger, id: first.entry.id }), (error) => error?.status === 404);
    assert.equal((await listWatchlistEntries(owner)).length, 1);
    await deleteWatchlistEntry({ accountId: owner, id: first.entry.id });
    assert.deepEqual(await listWatchlistEntries(owner), []);
    await assert.rejects(deleteWatchlistEntry({ accountId: owner, id: first.entry.id }), (error) => error?.status === 404);
    await assert.rejects(createWatchlistEntry({ accountId: owner, idempotencyKey: "watchlist-entry-idempotency-0003", body: { ...input, targetValue: `0x${"f".repeat(300)}` } }), (error) => error?.status === 422);

    await assert.rejects(createWatchlistEntry({ accountId: owner, idempotencyKey: "watchlist-package-idempotency-01", body: { label: "Uncurated package", network: "npm", targetType: "package", targetValue: "unknown-package" } }), (error) => error?.status === 422 && error?.code === "package_monitoring_unavailable");
    await assert.rejects(createWatchlistEntry({ accountId: owner, idempotencyKey: "watchlist-package-idempotency-02", body: { label: "Wrong ecosystem", network: "Ethereum", targetType: "package", targetValue: "viem" } }), (error) => error?.status === 422 && error?.code === "package_monitoring_unavailable");
    await createWatchlistEntry({ accountId: owner, idempotencyKey: "watchlist-package-idempotency-03", body: { label: "Frontend dependencies", network: "npm", targetType: "package", targetValue: "viem" } });
    const db = new DatabaseSync(pathname);
    const now = Date.now();
    db.prepare(`INSERT INTO security_intelligence_sync_runs (run_id, source, status, scope_json, fetched_count, imported_count, started_at, completed_at)
      VALUES ('alert-run', 'github-advisory-database', 'complete', '{"version":"web3-npm-packages-v1"}', 1, 1, ?, ?)`)
      .run(now - 1000, now);
    db.prepare(`INSERT INTO security_intelligence_advisories
      (ghsa_id, cve_id, summary, severity, published_at, source_updated_at, source_reviewed_at, withdrawn_at, packages_json, source_url, record_sha256, retrieved_at)
      VALUES ('GHSA-abcd-1234-efgh', 'CVE-2026-12345', 'Reviewed viem advisory', 'high', '2026-12-01T10:00:00.000Z', '2026-12-02T10:00:00.000Z', '2026-12-02T09:00:00.000Z', NULL, ?, 'https://github.com/advisories/GHSA-abcd-1234-efgh', ?, ?)`)
      .run(JSON.stringify([{ name: "viem", vulnerableVersionRange: "< 2.57.0", firstPatchedVersion: "2.57.0" }]), "a".repeat(64), now);
    db.prepare(`INSERT INTO security_intelligence_advisories
      (ghsa_id, cve_id, summary, severity, published_at, source_updated_at, source_reviewed_at, withdrawn_at, packages_json, source_url, record_sha256, retrieved_at)
      VALUES ('GHSA-wxyz-5678-abcd', NULL, 'Withdrawn advisory', 'critical', '2026-12-01T10:00:00.000Z', '2026-12-02T10:00:00.000Z', '2026-12-02T09:00:00.000Z', '2026-12-03T10:00:00.000Z', ?, 'https://github.com/advisories/GHSA-wxyz-5678-abcd', ?, ?)`)
      .run(JSON.stringify([{ name: "viem", vulnerableVersionRange: "< 2.0.0", firstPatchedVersion: null }]), "b".repeat(64), now);
    db.close();
    const alerts = await getCustomerPackageAdvisoryAlerts(owner);
    assert.equal(alerts.feedStatus, "current");
    assert.equal(alerts.alerts.length, 1);
    assert.equal(alerts.alerts[0].ghsaId, "GHSA-abcd-1234-efgh");
    assert.equal(alerts.alerts[0].recordSha256, "a".repeat(64));
    assert.equal(alerts.alerts[0].matches[0].vulnerableVersionRange, "< 2.57.0");
    assert.deepEqual(alerts.alerts[0].matches[0].watchlistLabels, ["Frontend dependencies"]);
    assert.deepEqual((await getCustomerPackageAdvisoryAlerts(stranger)).alerts, []);
  } finally {
    closeSqliteDatabase(pathname);
    for (const [key, value] of Object.entries(previous)) {
      if (value === undefined) delete process.env[key]; else process.env[key] = value;
    }
    await rm(directory, { recursive: true, force: true });
  }
});

test("migration 0044 preserves existing customer watchlist entries", async () => {
  const directory = await mkdtemp(path.join(tmpdir(), "nodezuno-watchlist-migration-"));
  const pathname = path.join(directory, "nodezuno.sqlite");
  const previous = Object.fromEntries(MANAGED.map((key) => [key, process.env[key]]));
  try {
    process.env.NODEZUNO_RUNTIME = "container";
    process.env.NODEZUNO_DATABASE_DRIVER = "sqlite";
    process.env.NODEZUNO_SQLITE_PATH = pathname;
    process.env.RATE_LIMIT_SECRET = "watchlist-migration-tests-rate-limit-secret-with-ample-entropy";
    await migrateSqlite({ pathname, migrationDirectory: path.resolve("drizzle") });

    const sqlite = new DatabaseSync(pathname);
    sqlite.exec("DELETE FROM nodezuno_schema_migrations WHERE filename = '0044_package_advisory_watchlists.sql'");
    sqlite.exec("DROP INDEX security_watchlists_owner_created_idx");
    sqlite.exec("DROP TABLE security_watchlists");
    sqlite.exec(`
      CREATE TABLE security_watchlists (
        id TEXT PRIMARY KEY NOT NULL,
        owner_account_id TEXT NOT NULL REFERENCES auth_users(id) ON DELETE CASCADE,
        label TEXT NOT NULL CHECK (length(label) BETWEEN 2 AND 120),
        network TEXT NOT NULL CHECK (length(network) BETWEEN 1 AND 80),
        target_type TEXT NOT NULL CHECK (target_type IN ('address','contract','domain','transaction','project','other')),
        target_value TEXT NOT NULL CHECK (length(target_value) BETWEEN 2 AND 256),
        notes TEXT NOT NULL DEFAULT '' CHECK (length(notes) <= 500),
        idempotency_key TEXT NOT NULL CHECK (length(idempotency_key) BETWEEN 16 AND 128),
        request_hash TEXT NOT NULL CHECK (length(request_hash) = 64),
        created_at INTEGER NOT NULL,
        UNIQUE (owner_account_id, idempotency_key),
        UNIQUE (owner_account_id, network, target_type, target_value)
      );
      CREATE INDEX security_watchlists_owner_created_idx ON security_watchlists (owner_account_id, created_at DESC);
      INSERT INTO auth_users (id, name, email, email_verified, created_at, updated_at)
      VALUES ('${owner}', 'Historical Watchlist Owner', 'watchlist-migration-owner@example.test', 1, 1800000000000, 1800000000000);
      INSERT INTO security_watchlists (
        id, owner_account_id, label, network, target_type, target_value,
        notes, idempotency_key, request_hash, created_at
      ) VALUES (
        'historical-watchlist-entry', '${owner}', 'Treasury vault', 'Ethereum Mainnet',
        'contract', '0x1111111111111111111111111111111111111111',
        'Historical customer reference', 'historical-watchlist-idempotency-01', '${"a".repeat(64)}', 1800000000001
      );
    `);
    sqlite.close();

    await migrateSqlite({ pathname, migrationDirectory: path.resolve("drizzle") });

    const migrated = new DatabaseSync(pathname);
    const entry = { ...migrated.prepare(`SELECT id, owner_account_id, label, network, target_type, target_value, notes, idempotency_key, request_hash, created_at FROM security_watchlists WHERE id = ?`).get("historical-watchlist-entry") };
    assert.deepEqual(entry, {
      id: "historical-watchlist-entry",
      owner_account_id: owner,
      label: "Treasury vault",
      network: "Ethereum Mainnet",
      target_type: "contract",
      target_value: "0x1111111111111111111111111111111111111111",
      notes: "Historical customer reference",
      idempotency_key: "historical-watchlist-idempotency-01",
      request_hash: "a".repeat(64),
      created_at: 1800000000001,
    });
    assert.equal(migrated.prepare("PRAGMA foreign_key_check").all().length, 0);
    migrated.close();
  } finally {
    closeSqliteDatabase(pathname);
    for (const [key, value] of Object.entries(previous)) {
      if (value === undefined) delete process.env[key]; else process.env[key] = value;
    }
    await rm(directory, { recursive: true, force: true });
  }
});

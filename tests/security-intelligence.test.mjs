import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";
import {
  monitoredNpmPackages,
  normalizeAdvisory,
  readBoundedJson,
  scheduledThreatIntelligence,
  syncThreatIntelligence,
} from "../worker/threat-intelligence.ts";

function advisory(overrides = {}) {
  return {
    ghsa_id: "GHSA-abcd-1234-efgh",
    cve_id: "CVE-2026-12345",
    summary: "  Vulnerability in viem\npackage  ",
    type: "reviewed",
    severity: "high",
    published_at: "2026-12-01T10:00:00Z",
    updated_at: "2026-12-02T10:00:00Z",
    github_reviewed_at: "2026-12-02T09:00:00Z",
    withdrawn_at: null,
    vulnerabilities: [
      { package: { ecosystem: "npm", name: "viem" }, vulnerable_version_range: "< 2.57.0", first_patched_version: "2.57.0" },
      { package: { ecosystem: "npm", name: "unwatched-package" }, vulnerable_version_range: "< 1.0.0" },
      { package: { ecosystem: "Maven", name: "viem" }, vulnerable_version_range: "< 1.0.0" },
    ],
    ...overrides,
  };
}

function fakeDatabase() {
  const statements = [];
  const database = {
    prepare(sql) {
      const statement = {
        sql,
        values: [],
        bind(...values) { this.values = values; return this; },
        async run() { statements.push({ sql: this.sql, values: this.values }); return { success: true }; },
      };
      return statement;
    },
    async batch(batch) {
      statements.push(...batch.map((statement) => ({ sql: statement.sql, values: statement.values })));
      return batch.map(() => ({ success: true }));
    },
  };
  return { database, statements };
}

function sqliteD1Database() {
  const sqlite = new DatabaseSync(":memory:");
  sqlite.exec(`
    CREATE TABLE security_intelligence_advisories (
      ghsa_id TEXT PRIMARY KEY, cve_id TEXT, summary TEXT NOT NULL, severity TEXT NOT NULL,
      published_at TEXT NOT NULL, source_updated_at TEXT NOT NULL, source_reviewed_at TEXT,
      withdrawn_at TEXT, packages_json TEXT NOT NULL, source_url TEXT NOT NULL,
      record_sha256 TEXT NOT NULL, retrieved_at INTEGER NOT NULL
    );
    CREATE TABLE security_intelligence_sync_runs (
      run_id TEXT PRIMARY KEY, source TEXT NOT NULL, status TEXT NOT NULL,
      scope_json TEXT NOT NULL, fetched_count INTEGER NOT NULL DEFAULT 0,
      imported_count INTEGER NOT NULL DEFAULT 0, started_at INTEGER NOT NULL,
      completed_at INTEGER, failure_code TEXT
    );
  `);
  const database = {
    prepare(sql) {
      const statement = { sql, values: [] };
      statement.bind = (...values) => { statement.values = values; return statement; };
      statement.run = async () => sqlite.prepare(sql).run(...statement.values);
      statement.first = async () => sqlite.prepare(sql).get(...statement.values) ?? null;
      statement.all = async () => ({ results: sqlite.prepare(sql).all(...statement.values) });
      return statement;
    },
    async batch(statements) {
      return statements.map((statement) => sqlite.prepare(statement.sql).run(...statement.values));
    },
  };
  return { database, sqlite };
}

test("advisory normalization keeps provenance and only curated npm package matches", async () => {
  const normalized = await normalizeAdvisory(advisory(), 1_800_000_000_000);
  assert.ok(normalized);
  assert.equal(normalized.ghsaId, "GHSA-abcd-1234-efgh");
  assert.equal(normalized.summary, "Vulnerability in viem package");
  assert.equal(normalized.severity, "high");
  assert.equal(normalized.sourceUrl, "https://github.com/advisories/GHSA-abcd-1234-efgh");
  assert.equal(normalized.retrievedAt, 1_800_000_000_000);
  assert.equal(normalized.packages.length, 1);
  assert.deepEqual(normalized.packages[0], {
    name: "viem",
    vulnerableVersionRange: "< 2.57.0",
    firstPatchedVersion: "2.57.0",
  });
  assert.match(normalized.recordSha256, /^[a-f0-9]{64}$/);
  assert.equal(monitoredNpmPackages.includes("@solana/web3.js"), true);
  assert.equal(await normalizeAdvisory(advisory({ type: "malware" }), 0), null);
  assert.equal(await normalizeAdvisory(advisory({ ghsa_id: "https://attacker.invalid" }), 0), null);
  assert.equal(await normalizeAdvisory(advisory({ published_at: "bad-date" }), 0), null);
});

test("bounded source reader rejects oversized and malformed upstream data", async () => {
  await assert.rejects(readBoundedJson(new Response("123456", { headers: { "content-length": "6" } }), 5), /source_response_too_large/);
  await assert.rejects(readBoundedJson(new Response("not json")), /source_response_invalid_json/);
});

test("scheduled sync is bounded, idempotent by source identifier, and records explicit coverage", async () => {
  const { database, statements } = fakeDatabase();
  const requests = [];
  const result = await syncThreatIntelligence(database, {
    now: 1_800_000_000_000,
    fetcher: async (input, init) => {
      const url = new URL(input);
      requests.push({ url, init });
      return new Response(JSON.stringify([advisory()]), { status: 200, headers: { "Content-Type": "application/json" } });
    },
  });
  assert.equal(result.fetched, 1);
  assert.equal(result.imported, 1);
  assert.equal(requests.length, 1);
  assert.equal(requests[0].url.origin, "https://api.github.com");
  assert.equal(requests[0].url.pathname, "/advisories");
  assert.equal(requests[0].url.searchParams.get("type"), "reviewed");
  assert.equal(requests[0].url.searchParams.getAll("affects[]").length, monitoredNpmPackages.length);
  assert.equal(requests[0].init.signal.aborted, false);
  const insert = statements.find((statement) => statement.sql.includes("INSERT INTO security_intelligence_advisories"));
  assert.ok(insert);
  assert.match(insert.values[8], /viem/);
  const runCompletion = statements.find((statement) => statement.sql.includes("status = 'complete'"));
  assert.ok(runCompletion);
  const runPrune = statements.find((statement) => statement.sql.includes("DELETE FROM security_intelligence_sync_runs"));
  assert.ok(runPrune);
  assert.deepEqual(runPrune.values, [100]);
  const scope = JSON.parse(statements[0].values[2]);
  assert.equal(scope.version, "web3-npm-packages-v1");
  assert.equal(scope.maximumPages, 1);
  assert.equal(scope.maximumSyncRuns, 100);
});

test("failed source sync records failure without storing unvalidated records", async () => {
  const { database, statements } = fakeDatabase();
  await assert.rejects(syncThreatIntelligence(database, {
    fetcher: async () => new Response(JSON.stringify({ message: "unexpected shape" }), { status: 200 }),
  }), /source_response_invalid_shape/);
  assert.equal(statements.some((statement) => statement.sql.includes("INSERT INTO security_intelligence_advisories")), false);
  assert.ok(statements.some((statement) => statement.sql.includes("status = 'failed'")));
  assert.ok(statements.some((statement) => statement.sql.includes("DELETE FROM security_intelligence_sync_runs")));
});

test("history pruning failure does not downgrade a successfully ingested run", async () => {
  const { database, sqlite } = sqliteD1Database();
  const failingMaintenanceDatabase = {
    prepare(sql) {
      if (sql.includes("DELETE FROM security_intelligence_sync_runs")) {
        return { bind() { return this; }, async run() { throw new Error("maintenance_unavailable"); } };
      }
      return database.prepare(sql);
    },
    batch: (statements) => database.batch(statements),
  };

  const result = await syncThreatIntelligence(failingMaintenanceDatabase, {
    now: 1_800_000_000_000,
    fetcher: async () => new Response(JSON.stringify([advisory()]), { status: 200 }),
  });

  const run = sqlite.prepare("SELECT status, imported_count AS importedCount FROM security_intelligence_sync_runs WHERE run_id = ?").get(result.runId);
  const stored = sqlite.prepare("SELECT COUNT(*) AS count FROM security_intelligence_advisories WHERE ghsa_id = ?").get("GHSA-abcd-1234-efgh");
  assert.equal(run.status, "complete");
  assert.equal(run.importedCount, 1);
  assert.equal(stored.count, 1);
  sqlite.close();
});

test("scheduled sync prunes D1 run history to the newest 100 rows", async () => {
  const { database, sqlite } = sqliteD1Database();
  const insertRun = sqlite.prepare(`INSERT INTO security_intelligence_sync_runs
    (run_id, source, status, scope_json, started_at) VALUES (?, 'github-advisory-database', 'complete', '{}', ?)`);
  for (let index = 1; index <= 105; index += 1) insertRun.run(`old-${index}`, index);

  const result = await syncThreatIntelligence(database, {
    now: 200,
    fetcher: async () => new Response("[]", { status: 200 }),
  });

  const count = sqlite.prepare("SELECT COUNT(*) AS count FROM security_intelligence_sync_runs").get().count;
  const oldest = sqlite.prepare("SELECT MIN(started_at) AS startedAt FROM security_intelligence_sync_runs").get().startedAt;
  const current = sqlite.prepare("SELECT status FROM security_intelligence_sync_runs WHERE run_id = ?").get(result.runId);
  assert.equal(count, 100);
  assert.equal(oldest, 7);
  assert.equal(current.status, "complete");
  sqlite.close();
});

test("scheduled handler accepts only the configured Cron and records its D1 run", async () => {
  const { database, sqlite } = sqliteD1Database();
  const originalFetch = globalThis.fetch;
  let fetchCount = 0;
  globalThis.fetch = async () => {
    fetchCount += 1;
    return new Response("[]", { status: 200 });
  };

  try {
    assert.throws(
      () => scheduledThreatIntelligence({ cron: "0 0 * * *" }, { DB: database }),
      /unexpected_intelligence_cron/,
    );
    assert.equal(fetchCount, 0);

    const result = await scheduledThreatIntelligence(
      { cron: "17 4 * * *" },
      { DB: database },
    );
    const run = sqlite.prepare("SELECT status, fetched_count AS fetchedCount FROM security_intelligence_sync_runs WHERE run_id = ?").get(result.runId);
    assert.equal(result.fetched, 0);
    assert.equal(fetchCount, 1);
    assert.equal(run.status, "complete");
    assert.equal(run.fetchedCount, 0);
  } finally {
    globalThis.fetch = originalFetch;
    sqlite.close();
  }
});

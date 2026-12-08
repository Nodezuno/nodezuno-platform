import assert from "node:assert/strict";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { rm } from "node:fs/promises";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";
import { createWatchlistEntry, deleteWatchlistEntry, listWatchlistEntries } from "../lib/server/watchlists/index.ts";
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
  } finally {
    closeSqliteDatabase(pathname);
    for (const [key, value] of Object.entries(previous)) {
      if (value === undefined) delete process.env[key]; else process.env[key] = value;
    }
    await rm(directory, { recursive: true, force: true });
  }
});

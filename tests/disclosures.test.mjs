import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";
import { addDisclosureMessage, createSecurityDisclosure, getAdminDisclosure, getCustomerDisclosure, listCustomerDisclosures, transitionSecurityDisclosure } from "../lib/server/disclosures.ts";
import { privateHash } from "../lib/server/crypto.ts";
import { closeSqliteDatabase } from "../lib/server/sqlite-database.ts";
import { migrateSqlite } from "../scripts/migrate-sqlite.mjs";

const managed = ["NODEZUNO_RUNTIME", "NODEZUNO_DATABASE_DRIVER", "NODEZUNO_SQLITE_PATH", "RATE_LIMIT_SECRET"];
const owner = "11111111-1111-4111-8111-111111111111";
const stranger = "22222222-2222-4222-8222-222222222222";
const report = {
  title: "Unauthorized withdrawal through stale oracle state",
  ecosystem: "EVM / Solidity",
  affectedAsset: "https://example.invalid/repository/commit/abc123",
  summary: "A stale oracle value can be reused after the configured freshness interval, allowing a caller to obtain an exchange rate that no longer reflects the intended asset price.",
  impact: "A privileged user may withdraw more assets than the verified collateral value supports.",
  reproductionSteps: "On a local fork, advance time past the oracle freshness bound, execute the documented read path, and compare its returned value with the expected stale-price rejection.",
};

test("wallet-owned disclosure cases are private, idempotent, moderated, and append-only", async () => {
  const directory = await mkdtemp(path.join(tmpdir(), "nodezuno-disclosures-"));
  const pathname = path.join(directory, "nodezuno.sqlite");
  const previous = Object.fromEntries(managed.map((key) => [key, process.env[key]]));
  try {
    process.env.NODEZUNO_RUNTIME = "container";
    process.env.NODEZUNO_DATABASE_DRIVER = "sqlite";
    process.env.NODEZUNO_SQLITE_PATH = pathname;
    process.env.RATE_LIMIT_SECRET = "confidential-disclosure-test-key-with-strong-entropy-2026";
    await migrateSqlite({ pathname });
    const sqlite = new DatabaseSync(pathname);
    for (const [id, address] of [[owner, "owner@example.test"], [stranger, "stranger@example.test"]]) {
      sqlite.prepare("INSERT INTO auth_users (id, name, email, email_verified, created_at, updated_at) VALUES (?, 'Disclosure Tester', ?, 1, 1800000000000, 1800000000000)").run(id, address);
    }
    sqlite.close();

    const unicodeReport = {
      ...report,
      title: `${report.title} 🔐`,
      ecosystem: "EVM / Solidity 🧪",
      affectedAsset: "https://example.invalid/🔒",
      summary: `${report.summary} 🛡️`,
      impact: `${report.impact} 🧯`,
      reproductionSteps: `${report.reproductionSteps} 🌐`,
    };
    const created = await createSecurityDisclosure({ accountId: owner, idempotencyKey: "disclosure-request-key-00001", body: unicodeReport });
    assert.equal(created.replayed, false);
    assert.equal(created.disclosure.state, "submitted");
    assert.deepEqual((await listCustomerDisclosures(owner)).map((item) => item.id), [created.disclosure.id]);
    assert.deepEqual(await listCustomerDisclosures(stranger), []);

    const replay = await createSecurityDisclosure({ accountId: owner, idempotencyKey: "disclosure-request-key-00001", body: unicodeReport });
    assert.equal(replay.replayed, true);
    assert.equal(replay.disclosure.id, created.disclosure.id);
    await assert.rejects(createSecurityDisclosure({ accountId: owner, idempotencyKey: "disclosure-request-key-00001", body: { ...report, title: "Different report under reused key" } }), (error) => error?.status === 409 && error?.code === "idempotency_conflict");
    await assert.rejects(getCustomerDisclosure(created.disclosure.id, stranger), (error) => error?.status === 404);
    await assert.rejects(createSecurityDisclosure({ accountId: owner, idempotencyKey: "disclosure-request-key-00002", body: { ...report, privateKey: "must-not-be-submitted" } }), (error) => error?.status === 422 && error?.code === "disclosure_invalid");

    await addDisclosureMessage({ id: created.disclosure.id, actorType: "reporter", accountId: owner, body: "This additional note identifies a second affected deployment for the same root cause 🧪." });
    const adminActor = "wallet:0x1111111111111111111111111111111111111111";
    await transitionSecurityDisclosure({ id: created.disclosure.id, actorHash: adminActor, state: "triage", note: "A reviewer has begun the initial technical assessment." });
    await transitionSecurityDisclosure({ id: created.disclosure.id, actorHash: adminActor, state: "needs_researcher", note: "Please clarify whether this deployment has the same oracle configuration 🔎." });
    const adminHash = await privateHash("security-disclosure-admin", adminActor);
    await addDisclosureMessage({ id: created.disclosure.id, actorType: "admin", actorHash: adminHash, body: "The affected deployment has been added to the private review." });
    const customerView = await getCustomerDisclosure(created.disclosure.id, owner);
    assert.equal(customerView.disclosure.state, "needs_researcher");
    assert.deepEqual(customerView.messages.map((message) => message.actorType), ["reporter", "admin", "admin", "admin"]);
    await assert.rejects(transitionSecurityDisclosure({ id: created.disclosure.id, actorHash: adminActor, state: "closed", note: "Invalid transition skips researcher response." }), (error) => error?.status === 409 && error?.code === "disclosure_transition_invalid");

    const after = new DatabaseSync(pathname);
    const messageId = customerView.messages[0].id;
    const eventId = after.prepare("SELECT id FROM security_disclosure_events WHERE disclosure_id = ? LIMIT 1").get(created.disclosure.id).id;
    const contentColumns = ["title", "ecosystem", "affected_asset", "summary", "impact", "reproduction_steps"];
    const caseRows = after.prepare("SELECT title, ecosystem, affected_asset, summary, impact, reproduction_steps FROM security_disclosures").all();
    const messageRows = after.prepare("SELECT body FROM security_disclosure_messages").all();
    const eventRows = after.prepare("SELECT event_type, detail_json FROM security_disclosure_events").all();
    const expectedReservedBytes = caseRows.reduce((total, row) => total + 1024 + contentColumns.reduce((bytes, column) => bytes + Buffer.byteLength(row[column], "utf8"), 0), 0)
      + messageRows.reduce((total, row) => total + 512 + Buffer.byteLength(row.body, "utf8"), 0)
      + eventRows.reduce((total, row) => total + 256 + Buffer.byteLength(row.event_type, "utf8") + Buffer.byteLength(row.detail_json, "utf8"), 0);
    assert.equal(after.prepare("SELECT reserved_bytes FROM security_disclosure_storage_usage WHERE id = 1").get().reserved_bytes, expectedReservedBytes);
    assert.throws(() => after.prepare("UPDATE security_disclosure_messages SET body = 'rewritten' WHERE id = ?").run(messageId), /immutable/);
    assert.throws(() => after.prepare("DELETE FROM security_disclosure_events WHERE id = ?").run(eventId), /immutable/);
    after.prepare("UPDATE security_disclosure_storage_usage SET reserved_bytes = 64000000 WHERE id = 1").run();
    after.close();
    await assert.rejects(
      createSecurityDisclosure({ accountId: stranger, idempotencyKey: "disclosure-request-key-budget", body: report }),
      (error) => error?.status === 429 && error?.code === "disclosure_storage_budget_reached",
    );
    assert.deepEqual(await listCustomerDisclosures(stranger), []);
    assert.equal((await getAdminDisclosure(created.disclosure.id)).messages.length, 4);
  } finally {
    closeSqliteDatabase(pathname);
    for (const [key, value] of Object.entries(previous)) {
      if (value === undefined) delete process.env[key]; else process.env[key] = value;
    }
    await rm(directory, { recursive: true, force: true });
  }
});

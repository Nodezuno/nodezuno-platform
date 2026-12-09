import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { DatabaseSync } from "node:sqlite";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";
import { migrateSqlite } from "../scripts/migrate-sqlite.mjs";
import { closeSqliteDatabase } from "../lib/server/sqlite-database.ts";

const MANAGED = ["NODEZUNO_RUNTIME", "NODEZUNO_DATABASE_DRIVER", "NODEZUNO_SQLITE_PATH"];

test("migration 0045 preserves existing organization access and marks requester leads", async () => {
  const directory = await mkdtemp(path.join(tmpdir(), "nodezuno-engagement-access-migration-"));
  const pathname = path.join(directory, "nodezuno.sqlite");
  const previous = Object.fromEntries(MANAGED.map((key) => [key, process.env[key]]));
  try {
    process.env.NODEZUNO_RUNTIME = "container";
    process.env.NODEZUNO_DATABASE_DRIVER = "sqlite";
    process.env.NODEZUNO_SQLITE_PATH = pathname;
    await migrateSqlite({ pathname });

    const sqlite = new DatabaseSync(pathname);
    sqlite.exec("DELETE FROM nodezuno_schema_migrations WHERE filename = '0045_engagement_access_roles.sql'");
    sqlite.exec("DROP INDEX security_engagement_members_account_role_idx");
    sqlite.exec("DROP TABLE security_engagement_members");
    const now = Date.now();
    sqlite.prepare(`INSERT INTO auth_users (id, name, email, email_verified, created_at, updated_at) VALUES (?, ?, ?, 1, ?, ?)`)
      .run("access-owner", "Owner", "owner@example.test", now, now);
    sqlite.prepare(`INSERT INTO auth_users (id, name, email, email_verified, created_at, updated_at) VALUES (?, ?, ?, 1, ?, ?)`)
      .run("access-member", "Member", "member@example.test", now, now);
    sqlite.prepare(`INSERT INTO security_organizations (id, name, kind, created_by_account_id, created_at, updated_at)
      VALUES (?, ?, 'shared', ?, ?, ?)`)
      .run("aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa", "Shared workspace", "access-owner", now, now);
    sqlite.prepare(`INSERT INTO security_organization_members (organization_id, account_id, role, joined_at)
      VALUES (?, ?, 'owner', ?), (?, ?, 'member', ?)`)
      .run("aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa", "access-owner", now,
        "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa", "access-member", now);
    sqlite.prepare(`INSERT INTO security_projects
      (id, owner_account_id, organization_id, name, summary, idempotency_key, request_hash, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`)
      .run("bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb", "access-owner", "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
        "Shared project", "Existing project", "project-migration-key-0001", "a".repeat(64), now, now);
    sqlite.prepare(`INSERT INTO security_engagements
      (id, project_id, created_by_account_id, service_area, ecosystem, scope_text,
       authorization_statement, authorization_attested_at, idempotency_key, request_hash, created_at, updated_at)
      VALUES (?, ?, ?, 'smart_contract', 'Ethereum', ?, ?, ?, ?, ?, ?, ?)`)
      .run("cccccccc-cccc-4ccc-8ccc-cccccccccccc", "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb", "access-owner",
        "Existing accepted customer engagement scope for migration regression coverage.",
        "Customer attests authority to request assessment; work requires separate written authorization.",
        now, "engagement-migration-key-01", "b".repeat(64), now, now);
    sqlite.close();

    await migrateSqlite({ pathname });
    const verify = new DatabaseSync(pathname);
    const assignments = verify.prepare(`SELECT account_id AS accountId, role FROM security_engagement_members
      WHERE engagement_id = ? ORDER BY account_id`).all("cccccccc-cccc-4ccc-8ccc-cccccccccccc")
      .map((row) => ({ accountId: row.accountId, role: row.role }));
    assert.deepEqual(assignments, [
      { accountId: "access-member", role: "contributor" },
      { accountId: "access-owner", role: "lead" },
    ]);
    verify.close();
  } finally {
    closeSqliteDatabase(pathname);
    for (const [key, value] of Object.entries(previous)) {
      if (value === undefined) delete process.env[key]; else process.env[key] = value;
    }
    await rm(directory, { recursive: true, force: true });
  }
});

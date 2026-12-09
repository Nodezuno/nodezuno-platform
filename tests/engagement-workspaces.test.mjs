import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";
import {
  acceptEngagementQuote,
  adminUpdateEngagement,
  createEngagement,
  createProject,
  engagementServiceAreas,
  getCustomerEngagement,
  listEngagements,
  listProjects,
} from "../lib/server/engagements/index.ts";
import { acceptOrganizationInvitation, changeOrganizationMemberRole, createOrganization, createOrganizationInvitation, listOrganizationAccess, listOrganizations, removeOrganizationMember, revokeOrganizationInvitation } from "../lib/server/organizations/index.ts";
import { readFile } from "node:fs/promises";
import { closeSqliteDatabase } from "../lib/server/sqlite-database.ts";
import { migrateSqlite } from "../scripts/migrate-sqlite.mjs";
import { grantEngagementMemberAccess, listEngagementMemberAccess, revokeEngagementMemberAccess } from "../lib/server/engagement-members.ts";

const managedEnvironment = [
  "NODEZUNO_RUNTIME", "NODEZUNO_DATABASE_DRIVER", "NODEZUNO_SQLITE_PATH", "RATE_LIMIT_SECRET",
];

test("monitoring interest is selectable and remains an engagement request area", async () => {
  assert.ok(engagementServiceAreas.includes("monitoring"));
  const workspace = await readFile(new URL("../components/security-workspace.tsx", import.meta.url), "utf8");
  assert.match(workspace, /value="monitoring">Monitoring interest \(planned; availability not guaranteed\)/);
});

test("private project and engagement lifecycle enforces quote and authorization gates", async () => {
  const directory = await mkdtemp(path.join(tmpdir(), "nodezuno-engagements-"));
  const pathname = path.join(directory, "nodezuno.sqlite");
  const previous = Object.fromEntries(managedEnvironment.map((name) => [name, process.env[name]]));
  try {
    process.env.NODEZUNO_RUNTIME = "container";
    process.env.NODEZUNO_DATABASE_DRIVER = "sqlite";
    process.env.NODEZUNO_SQLITE_PATH = pathname;
    process.env.RATE_LIMIT_SECRET = "engagement-workspaces-rate-limit-secret-with-ample-entropy";
    await migrateSqlite({ pathname });

    const { getDatabase } = await import("../lib/server/database-binding.ts");
    const db = await getDatabase();
    const account = async (id) => db.prepare(`INSERT INTO auth_users (id, name, email, email_verified, created_at, updated_at)
      VALUES (?, ?, ?, 1, ?, ?)`).bind(id, id, `${id}@example.test`, Date.now(), Date.now()).run();

    const owner = "account-owner-1";
    const stranger = "account-stranger-2";
    await account(owner);
    await account(stranger);
    const projectResult = await createProject({
      accountId: owner,
      key: "project-create-idempotency-00001",
      body: { name: "Example Protocol", summary: "Protocol contracts and execution infrastructure." },
    });
    const project = projectResult.project;
    assert.equal(project.name, "Example Protocol");
    const replay = await createProject({
      accountId: owner,
      key: "project-create-idempotency-00001",
      body: { name: "Example Protocol", summary: "Protocol contracts and execution infrastructure." },
    });
    assert.equal(replay.replayed, true);
    await assert.rejects(
      createProject({
        accountId: owner,
        key: "project-create-idempotency-00001",
        body: { name: "Changed Protocol", summary: "A different idempotent request." },
      }),
      (error) => error?.status === 409 && error?.code === "idempotency_conflict",
    );

    const request = await createEngagement({
      accountId: owner,
      key: "engagement-create-idempotency-0001",
      body: {
        projectId: project.id,
        serviceArea: "smart_contract",
        ecosystem: "Ethereum / Solidity",
        scope: "Review the public token and staking contracts, access control, accounting invariants, upgrade architecture, and selected external integrations.",
        authorizationAttested: true,
      },
    });
    assert.equal(request.engagement.status, "requested");
    assert.equal(request.engagement.authorizationState, "customer_attested");
    const concurrentReplays = await Promise.all(Array.from({ length: 3 }, () => createEngagement({
      accountId: owner,
      key: "engagement-create-idempotency-0001",
      body: {
        projectId: project.id,
        serviceArea: "smart_contract",
        ecosystem: "Ethereum / Solidity",
        scope: "Review the public token and staking contracts, access control, accounting invariants, upgrade architecture, and selected external integrations.",
        authorizationAttested: true,
      },
    })));
    assert.deepEqual(new Set(concurrentReplays.map((item) => item.engagement.id)), new Set([request.engagement.id]));
    assert.equal((await listProjects(owner)).length, 1);
    assert.equal((await listEngagements(owner)).length, 1);
    await assert.rejects(
      getCustomerEngagement(request.engagement.id, stranger),
      (error) => error?.status === 404,
    );
    await assert.rejects(
      createEngagement({
        accountId: stranger,
        key: "engagement-stranger-idempotency-01",
        body: {
          projectId: project.id, serviceArea: "smart_contract",
          ecosystem: "Ethereum", scope: "This cross-tenant request should not be accepted because the project belongs to another account.",
          authorizationAttested: true,
        },
      }),
      (error) => error?.status === 404,
    );

    const quote = {
      scope: "Review the public token and staking contracts, access control, accounting invariants, upgrade architecture, and selected integrations.",
      exclusions: "No production testing, custody, deployment, or unlisted third-party systems.",
      terms: "Work is limited to the accepted scope, authorized systems, documented dates, and evidence handling terms stated in this quote.",
      deliverables: ["Evidence-backed assessment report", "Remediation discussion"],
      schedule: "Target start after authorization review; final schedule to be agreed.",
      amountMinor: 825000,
      currency: "USD",
      milestones: [
        { label: "Start", amountMinor: 275000 },
        { label: "Delivery", amountMinor: 550000 },
      ],
      expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString(),
    };
    await adminUpdateEngagement({
      id: request.engagement.id,
      actorEmail: "operator@nodezuno.com",
      body: { action: "qualify", note: "Reviewed initial service fit, scope, conflicts, and available capacity." },
    });
    const quoted = await adminUpdateEngagement({
      id: request.engagement.id,
      actorEmail: "operator@nodezuno.com",
      body: { action: "quote", quote },
    });
    assert.equal(quoted.status, "quoted");
    assert.equal(quoted.quote?.amountMinor, 825000);
    await assert.rejects(
      adminUpdateEngagement({ id: request.engagement.id, actorEmail: "operator@nodezuno.com", body: { action: "schedule", schedule: "Not authorized" } }),
      (error) => error?.status === 409 && error?.code === "agreement_or_authorization_required",
    );

    const accepted = await acceptEngagementQuote({
      id: request.engagement.id, accountId: owner,
      quoteVersion: quoted.quoteVersion, accepted: true,
    });
    assert.equal(accepted?.status, "accepted");
    const acceptedReplay = await acceptEngagementQuote({
      id: request.engagement.id, accountId: owner,
      quoteVersion: quoted.quoteVersion, accepted: true,
    });
    assert.equal(acceptedReplay?.acceptedAt, accepted?.acceptedAt);
    await assert.rejects(
      adminUpdateEngagement({ id: request.engagement.id, actorEmail: "operator@nodezuno.com", body: { action: "schedule", schedule: "Week of 2027-01-04" } }),
      (error) => error?.status === 409 && error?.code === "agreement_or_authorization_required",
    );
    const agreement = await adminUpdateEngagement({
      id: request.engagement.id, actorEmail: "operator@nodezuno.com",
      body: { action: "verify_agreement", reference: "agreement-record-2026-0001" },
    });
    assert.equal(agreement.agreementReference, "agreement-record-2026-0001");
    await assert.rejects(
      adminUpdateEngagement({ id: request.engagement.id, actorEmail: "operator@nodezuno.com", body: { action: "schedule", schedule: "Week of 2027-01-04" } }),
      (error) => error?.status === 409 && error?.code === "agreement_or_authorization_required",
    );
    const authorized = await adminUpdateEngagement({
      id: request.engagement.id, actorEmail: "operator@nodezuno.com",
      body: { action: "verify_authorization", reference: "authorization-record-2026-0001" },
    });
    assert.equal(authorized.authorizationState, "verified");
    const scheduled = await adminUpdateEngagement({
      id: request.engagement.id, actorEmail: "operator@nodezuno.com",
      body: { action: "schedule", schedule: "Week of 2027-01-04" },
    });
    assert.equal(scheduled.status, "scheduled");
    const active = await adminUpdateEngagement({
      id: request.engagement.id, actorEmail: "operator@nodezuno.com",
      body: { action: "start" },
    });
    assert.equal(active.status, "active");
    const customerView = await getCustomerEngagement(request.engagement.id, owner);
    assert.equal(customerView?.events.length, 8);
    assert.deepEqual(
      customerView?.events.map((event) => event.type),
      ["engagement.requested", "engagement.qualify", "engagement.quote", "quote.accepted", "engagement.verify_agreement", "engagement.verify_authorization", "engagement.schedule", "engagement.start"],
    );
    assert.equal(JSON.stringify(customerView?.events).includes("operator@nodezuno.com"), false);
    assert.equal(JSON.stringify(customerView?.events).includes("authorization-record-2026-0001"), false);
    assert.equal(JSON.stringify(customerView?.events).includes("qualification note"), false);
    assert.equal(Object.hasOwn(customerView?.events[1] ?? {}, "detail"), false);
  } finally {
    closeSqliteDatabase(pathname);
    for (const [name, value] of Object.entries(previous)) {
      if (value === undefined) delete process.env[name];
      else process.env[name] = value;
    }
    await rm(directory, { recursive: true, force: true });
  }
});

test("organization invitations share project access only after one use acceptance", async () => {
  const directory = await mkdtemp(path.join(tmpdir(), "nodezuno-organizations-"));
  const pathname = path.join(directory, "nodezuno.sqlite");
  const previous = Object.fromEntries(managedEnvironment.map((name) => [name, process.env[name]]));
  try {
    process.env.NODEZUNO_RUNTIME = "container";
    process.env.NODEZUNO_DATABASE_DRIVER = "sqlite";
    process.env.NODEZUNO_SQLITE_PATH = pathname;
    process.env.RATE_LIMIT_SECRET = "organization-workspaces-test-rate-limit-secret-with-entropy";
    await migrateSqlite({ pathname });
    const { getDatabase } = await import("../lib/server/database-binding.ts");
    const db = await getDatabase();
    const insertAccount = async (id) => db.prepare(`INSERT INTO auth_users (id, name, email, email_verified, created_at, updated_at)
      VALUES (?, ?, ?, 1, ?, ?)`).bind(id, id, `${id}@example.test`, Date.now(), Date.now()).run();
    await insertAccount("organization-owner");
    await insertAccount("organization-member");
    await insertAccount("organization-member-two");
    await insertAccount("organization-stranger");

    const created = await createOrganization({ accountId: "organization-owner", key: "organization-create-idempotency-0001", body: { name: "Protocol Security Team" } });
    const organizationId = created.organization.id;
    const project = (await createProject({ accountId: "organization-owner", key: "organization-project-idempotency-0001", body: { name: "Shared Protocol", summary: "Shared security workspace." , organizationId } })).project;
    const engagement = (await createEngagement({ accountId: "organization-owner", key: "organization-engagement-idempotency-01", body: { projectId: project.id, serviceArea: "smart_contract", ecosystem: "Ethereum", scope: "Review the named protocol contracts, privileged roles, accounting invariants, and upgrade controls under the authorized assessment scope.", authorizationAttested: true } })).engagement;
    await assert.rejects(getCustomerEngagement(engagement.id, "organization-member"), (error) => error?.status === 404);
    const invite = await createOrganizationInvitation({ accountId: "organization-owner", organizationId });
    await assert.rejects(createOrganizationInvitation({ accountId: "organization-member", organizationId }), (error) => error?.status === 404);
    const accepted = await acceptOrganizationInvitation({ accountId: "organization-member", token: invite.token });
    assert.equal(accepted.organization.id, organizationId);
    await assert.rejects(getCustomerEngagement(engagement.id, "organization-member"), (error) => error?.status === 404);
    await assert.rejects(listEngagementMemberAccess({ engagementId: engagement.id, actorAccountId: "organization-member" }), (error) => error?.status === 404);
    await grantEngagementMemberAccess({ engagementId: engagement.id, actorAccountId: "organization-owner", targetAccountId: "organization-member", role: "viewer" });
    assert.equal((await getCustomerEngagement(engagement.id, "organization-member")).id, engagement.id);
    assert.equal((await listEngagementMemberAccess({ engagementId: engagement.id, actorAccountId: "organization-owner" })).members.find((item) => item.accountId === "organization-member")?.engagementRole, "viewer");
    await adminUpdateEngagement({ id: engagement.id, actorEmail: "operator@nodezuno.com", body: { action: "qualify", note: "Reviewed service scope, authorization boundaries, conflicts, and available capacity." } });
    const memberQuote = await adminUpdateEngagement({ id: engagement.id, actorEmail: "operator@nodezuno.com", body: { action: "quote", quote: {
      scope: "Review the requested contracts, access control, accounting, and integrations.",
      exclusions: "No production testing, custody, deployment, or unlisted systems.",
      terms: "Work is limited to the accepted scope, authorized systems, and documented schedule.",
      deliverables: ["Evidence-backed assessment report"], schedule: "Schedule after written authorization review.",
      amountMinor: 100000, currency: "USD", milestones: [{ label: "Delivery", amountMinor: 100000 }],
      expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString(),
    } } });
    await assert.rejects(acceptEngagementQuote({ id: engagement.id, accountId: "organization-member", quoteVersion: memberQuote.quoteVersion, accepted: true }), (error) => error?.status === 404);
    await revokeEngagementMemberAccess({ engagementId: engagement.id, actorAccountId: "organization-owner", targetAccountId: "organization-member" });
    await assert.rejects(getCustomerEngagement(engagement.id, "organization-member"), (error) => error?.status === 404);
    await grantEngagementMemberAccess({ engagementId: engagement.id, actorAccountId: "organization-owner", targetAccountId: "organization-member", role: "contributor" });
    assert.equal((await getCustomerEngagement(engagement.id, "organization-member")).id, engagement.id);
    assert.equal((await listEngagements("organization-member")).find((item) => item.id === engagement.id)?.accountRole, "contributor");
    assert.equal((await listProjects("organization-member")).some((item) => item.id === project.id), true);
    await assert.rejects(acceptOrganizationInvitation({ accountId: "organization-stranger", token: invite.token }), (error) => error?.status === 404);
    const memberOrg = (await listOrganizations("organization-member")).find((item) => item.id === organizationId);
    assert.equal(memberOrg?.role, "member");
    assert.equal(memberOrg?.memberCount, 2);
    let access = await listOrganizationAccess({ accountId: "organization-owner", organizationId });
    assert.equal(access.members.find((item) => item.accountId === "organization-member")?.role, "member");
    assert.equal(access.canManage, true);
    await changeOrganizationMemberRole({ actorAccountId: "organization-owner", organizationId, targetAccountId: "organization-member", role: "admin" });
    assert.equal((await listOrganizations("organization-member")).find((item) => item.id === organizationId)?.role, "admin");
    await assert.rejects(changeOrganizationMemberRole({ actorAccountId: "organization-member", organizationId, targetAccountId: "organization-owner", role: "admin" }), (error) => error?.status === 404);
    const adminInvite = await createOrganizationInvitation({ accountId: "organization-member", organizationId });
    assert.equal((await listOrganizationAccess({ accountId: "organization-member", organizationId })).invitations.length, 1);
    await revokeOrganizationInvitation({ actorAccountId: "organization-member", organizationId, invitationId: adminInvite.id });
    await assert.rejects(acceptOrganizationInvitation({ accountId: "organization-stranger", token: adminInvite.token }), (error) => error?.status === 404);
    const secondInvite = await createOrganizationInvitation({ accountId: "organization-owner", organizationId });
    await acceptOrganizationInvitation({ accountId: "organization-member-two", token: secondInvite.token });
    await changeOrganizationMemberRole({ actorAccountId: "organization-owner", organizationId, targetAccountId: "organization-member-two", role: "admin" });
    await assert.rejects(removeOrganizationMember({ actorAccountId: "organization-member", organizationId, targetAccountId: "organization-member-two" }), (error) => error?.status === 404);
    await changeOrganizationMemberRole({ actorAccountId: "organization-owner", organizationId, targetAccountId: "organization-member-two", role: "member" });
    await removeOrganizationMember({ actorAccountId: "organization-owner", organizationId, targetAccountId: "organization-member-two" });
    await assert.rejects(getCustomerEngagement(engagement.id, "organization-member-two"), (error) => error?.status === 404);
    assert.equal((await listOrganizations("organization-member-two")).some((item) => item.id === organizationId), false);
    await removeOrganizationMember({ actorAccountId: "organization-member", organizationId, targetAccountId: "organization-member" });
    assert.equal((await listOrganizations("organization-member")).some((item) => item.id === organizationId), false);
    assert.equal(await db.prepare("SELECT COUNT(*) AS total FROM security_engagement_members WHERE engagement_id = ? AND account_id = ?").bind(engagement.id, "organization-member").first("total"), 0);
    access = await listOrganizationAccess({ accountId: "organization-owner", organizationId });
    assert.deepEqual(access.members.map((item) => item.accountId), ["organization-owner"]);
  } finally {
    closeSqliteDatabase(pathname);
    for (const [name, value] of Object.entries(previous)) {
      if (value === undefined) delete process.env[name];
      else process.env[name] = value;
    }
    await rm(directory, { recursive: true, force: true });
  }
});

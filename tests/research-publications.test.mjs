import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";
import {
  approveResearchPublication,
  createResearchPublicationDraft,
  getPublishedResearchPublication,
  listPublishedResearchPublications,
  publishResearchPublication,
  requestResearchPublicationReview,
  updateResearchPublicationDraft,
  withdrawResearchPublication,
} from "../lib/server/research-publications.ts";
import { closeSqliteDatabase } from "../lib/server/sqlite-database.ts";
import { migrateSqlite } from "../scripts/migrate-sqlite.mjs";

const managed = ["NODEZUNO_RUNTIME", "NODEZUNO_DATABASE_DRIVER", "NODEZUNO_SQLITE_PATH", "RATE_LIMIT_SECRET"];
const publication = {
  slug: "reproducible-wallet-study",
  kind: "technical_article",
  title: "A Reproducible Wallet Security Study",
  abstract: "This study describes a bounded and reproducible review of wallet authorization assumptions, with explicit evidence, scope, and limitations for each conclusion.",
  bodyMarkdown: `# Method\n\n${"Evidence was collected from the documented public specification and independently reproduced against the stated test model. ".repeat(4)}`,
  provenance: "verified_external_research",
  sources: [{ kind: "primary", title: "Primary protocol specification", url: "https://example.org/specification", citation: "Defines the authorization behavior compared by this study." }],
  limitations: "The model covers only the documented authorization path and does not establish deployed-system security.",
};

test("research publications remain private until independent review and separate publication", async () => {
  const directory = await mkdtemp(path.join(tmpdir(), "nodezuno-research-"));
  const pathname = path.join(directory, "nodezuno.sqlite");
  const previous = Object.fromEntries(managed.map((key) => [key, process.env[key]]));
  try {
    process.env.NODEZUNO_RUNTIME = "container";
    process.env.NODEZUNO_DATABASE_DRIVER = "sqlite";
    process.env.NODEZUNO_SQLITE_PATH = pathname;
    process.env.RATE_LIMIT_SECRET = "research-publication-tests-rate-limit-secret-with-sufficient-entropy";
    await migrateSqlite({ pathname });

    const draft = await createResearchPublicationDraft({ actorId: "author-wallet", body: publication });
    assert.equal(draft.state, "draft");
    assert.deepEqual(await listPublishedResearchPublications(), []);
    await assert.rejects(createResearchPublicationDraft({ actorId: "other", body: { ...publication, slug: "invalid-source", sources: [{ ...publication.sources[0], url: "http://example.org/source" }] } }), (error) => error?.code === "research_sources_invalid");

    const edited = await updateResearchPublicationDraft({ id: draft.id, actorId: "author-wallet", body: { ...publication, title: "An Updated Reproducible Wallet Security Study" } });
    assert.notEqual(edited.contentSha256, draft.contentSha256);
    await assert.rejects(updateResearchPublicationDraft({ id: draft.id, actorId: "other", body: publication }), (error) => error?.status === 403);
    await requestResearchPublicationReview({ id: draft.id, actorId: "author-wallet" });
    await assert.rejects(approveResearchPublication({ id: draft.id, actorId: "author-wallet" }), (error) => error?.code === "independent_research_review_required");
    const approved = await approveResearchPublication({ id: draft.id, actorId: "independent-reviewer" });
    assert.equal(approved.state, "approved");
    await assert.rejects(publishResearchPublication({ id: draft.id, actorId: "independent-reviewer" }), (error) => error?.code === "independent_publication_required");

    const published = await publishResearchPublication({ id: draft.id, actorId: "separate-publisher" });
    assert.equal(published.state, "published");
    assert.equal((await listPublishedResearchPublications()).length, 1);
    assert.equal((await getPublishedResearchPublication(publication.slug)).contentSha256, edited.contentSha256);

    const sqlite = new DatabaseSync(pathname);
    assert.throws(() => sqlite.prepare("UPDATE security_research_publication_events SET event_type = 'tampered'" ).run(), /immutable/);
    assert.throws(() => sqlite.prepare("DELETE FROM security_research_publication_events").run(), /immutable/);
    sqlite.close();

    const withdrawn = await withdrawResearchPublication({ id: draft.id, actorId: "separate-publisher" });
    assert.equal(withdrawn.state, "withdrawn");
    assert.deepEqual(await listPublishedResearchPublications(), []);
    await assert.rejects(getPublishedResearchPublication(publication.slug), (error) => error?.status === 404);
  } finally {
    closeSqliteDatabase(pathname);
    for (const [key, value] of Object.entries(previous)) {
      if (value === undefined) delete process.env[key]; else process.env[key] = value;
    }
    await rm(directory, { recursive: true, force: true });
  }
});

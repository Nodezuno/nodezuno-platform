CREATE TABLE security_research_publications (
  id TEXT PRIMARY KEY NOT NULL,
  slug TEXT NOT NULL UNIQUE CHECK (length(slug) BETWEEN 3 AND 120),
  kind TEXT NOT NULL CHECK (kind IN ('technical_article','security_advisory','incident_postmortem','developer_guide','ecosystem_assessment')),
  title TEXT NOT NULL CHECK (length(title) BETWEEN 8 AND 200),
  abstract TEXT NOT NULL CHECK (length(abstract) BETWEEN 100 AND 2000),
  body_markdown TEXT NOT NULL CHECK (length(body_markdown) BETWEEN 300 AND 100000),
  provenance TEXT NOT NULL CHECK (provenance IN ('original_nodezuno_research','verified_external_research','unverified_hypothesis')),
  sources_json TEXT NOT NULL CHECK (length(sources_json) BETWEEN 2 AND 20000),
  limitations TEXT NOT NULL CHECK (length(limitations) BETWEEN 30 AND 3000),
  content_sha256 TEXT NOT NULL CHECK (length(content_sha256) = 64 AND content_sha256 NOT GLOB '*[^a-f0-9]*'),
  state TEXT NOT NULL DEFAULT 'draft' CHECK (state IN ('draft','review','approved','published','withdrawn')),
  created_by_hash TEXT NOT NULL CHECK (length(created_by_hash) = 64 AND created_by_hash NOT GLOB '*[^a-f0-9]*'),
  reviewer_hash TEXT CHECK (reviewer_hash IS NULL OR (length(reviewer_hash) = 64 AND reviewer_hash NOT GLOB '*[^a-f0-9]*')),
  reviewed_at INTEGER,
  publisher_hash TEXT CHECK (publisher_hash IS NULL OR (length(publisher_hash) = 64 AND publisher_hash NOT GLOB '*[^a-f0-9]*')),
  published_at INTEGER,
  withdrawn_by_hash TEXT CHECK (withdrawn_by_hash IS NULL OR (length(withdrawn_by_hash) = 64 AND withdrawn_by_hash NOT GLOB '*[^a-f0-9]*')),
  withdrawn_at INTEGER,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  CHECK ((state IN ('draft','review') AND reviewer_hash IS NULL AND reviewed_at IS NULL AND publisher_hash IS NULL AND published_at IS NULL) OR (state IN ('approved','published','withdrawn') AND reviewer_hash IS NOT NULL AND reviewed_at IS NOT NULL)),
  CHECK ((state = 'published' AND publisher_hash IS NOT NULL AND published_at IS NOT NULL) OR (state != 'published' AND publisher_hash IS NULL AND published_at IS NULL)),
  CHECK ((state = 'withdrawn' AND withdrawn_by_hash IS NOT NULL AND withdrawn_at IS NOT NULL) OR (state != 'withdrawn' AND withdrawn_by_hash IS NULL AND withdrawn_at IS NULL)),
  CHECK (reviewer_hash IS NULL OR reviewer_hash != created_by_hash),
  CHECK (publisher_hash IS NULL OR publisher_hash != reviewer_hash)
);
--> statement-breakpoint
CREATE INDEX security_research_publications_state_published_idx ON security_research_publications (state, published_at DESC);
--> statement-breakpoint
CREATE TABLE security_research_publication_events (
  id TEXT PRIMARY KEY NOT NULL,
  publication_id TEXT NOT NULL REFERENCES security_research_publications(id) ON DELETE RESTRICT,
  event_type TEXT NOT NULL CHECK (length(event_type) BETWEEN 1 AND 80),
  actor_hash TEXT NOT NULL CHECK (length(actor_hash) = 64 AND actor_hash NOT GLOB '*[^a-f0-9]*'),
  detail_json TEXT NOT NULL CHECK (length(detail_json) BETWEEN 2 AND 8192),
  created_at INTEGER NOT NULL
);
--> statement-breakpoint
CREATE INDEX security_research_publication_events_publication_created_idx ON security_research_publication_events (publication_id, created_at);
--> statement-breakpoint
CREATE TRIGGER security_research_publication_events_no_update
BEFORE UPDATE ON security_research_publication_events
BEGIN SELECT RAISE(ABORT, 'research publication events are immutable'); END;
--> statement-breakpoint
CREATE TRIGGER security_research_publication_events_no_delete
BEFORE DELETE ON security_research_publication_events
BEGIN SELECT RAISE(ABORT, 'research publication events are immutable'); END;
--> statement-breakpoint
CREATE TRIGGER security_research_publications_approved_content_immutable
BEFORE UPDATE ON security_research_publications
WHEN OLD.state IN ('approved','published','withdrawn') AND (
  NEW.slug != OLD.slug OR NEW.kind != OLD.kind OR NEW.title != OLD.title OR
  NEW.abstract != OLD.abstract OR NEW.body_markdown != OLD.body_markdown OR
  NEW.provenance != OLD.provenance OR NEW.sources_json != OLD.sources_json OR
  NEW.limitations != OLD.limitations OR NEW.content_sha256 != OLD.content_sha256 OR
  NEW.created_by_hash != OLD.created_by_hash OR NEW.created_at != OLD.created_at
)
BEGIN SELECT RAISE(ABORT, 'reviewed research publication content is immutable'); END;

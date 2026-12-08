CREATE TABLE security_reports (
  id TEXT PRIMARY KEY NOT NULL,
  engagement_id TEXT NOT NULL REFERENCES security_engagements(id) ON DELETE RESTRICT,
  version INTEGER NOT NULL CHECK (version >= 1),
  title TEXT NOT NULL CHECK (length(title) BETWEEN 3 AND 200),
  body_markdown TEXT NOT NULL CHECK (length(body_markdown) BETWEEN 100 AND 100000),
  content_hash TEXT NOT NULL CHECK (length(content_hash) = 64 AND content_hash NOT GLOB '*[^a-f0-9]*'),
  finding_set_hash TEXT NOT NULL CHECK (length(finding_set_hash) = 64 AND finding_set_hash NOT GLOB '*[^a-f0-9]*'),
  state TEXT NOT NULL DEFAULT 'draft' CHECK (state IN ('draft','approved','superseded','withdrawn')),
  created_by TEXT NOT NULL,
  approved_by TEXT,
  approved_at INTEGER,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  UNIQUE (engagement_id, version),
  CHECK ((state = 'approved' AND approved_by IS NOT NULL AND approved_at IS NOT NULL) OR (state != 'approved' AND approved_by IS NULL AND approved_at IS NULL))
);
--> statement-breakpoint
CREATE INDEX security_reports_engagement_state_idx ON security_reports (engagement_id, state, version);
--> statement-breakpoint

CREATE TABLE security_report_events (
  id TEXT PRIMARY KEY NOT NULL,
  report_id TEXT NOT NULL REFERENCES security_reports(id) ON DELETE RESTRICT,
  event_type TEXT NOT NULL CHECK (length(event_type) BETWEEN 1 AND 80),
  actor_account_hash TEXT CHECK (actor_account_hash IS NULL OR (length(actor_account_hash) = 64 AND actor_account_hash NOT GLOB '*[^a-f0-9]*')),
  actor_email TEXT NOT NULL,
  detail_json TEXT NOT NULL CHECK (length(detail_json) BETWEEN 2 AND 8192),
  created_at INTEGER NOT NULL
);
--> statement-breakpoint
CREATE INDEX security_report_events_report_created_idx ON security_report_events (report_id, created_at);
--> statement-breakpoint
CREATE TRIGGER security_report_events_no_update
BEFORE UPDATE ON security_report_events
BEGIN SELECT RAISE(ABORT, 'security report events are immutable'); END;
--> statement-breakpoint
CREATE TRIGGER security_report_events_no_delete
BEFORE DELETE ON security_report_events
BEGIN SELECT RAISE(ABORT, 'security report events are immutable'); END;
--> statement-breakpoint

CREATE TABLE security_report_publications (
  id TEXT PRIMARY KEY NOT NULL,
  report_id TEXT NOT NULL REFERENCES security_reports(id) ON DELETE RESTRICT,
  consented_by_account_id TEXT NOT NULL,
  consented_at INTEGER NOT NULL,
  published_at INTEGER,
  revoked_at INTEGER,
  state TEXT NOT NULL DEFAULT 'consented' CHECK (state IN ('consented','published','revoked')),
  created_at INTEGER NOT NULL,
  UNIQUE (report_id),
  CHECK ((state = 'consented' AND published_at IS NULL AND revoked_at IS NULL) OR (state = 'published' AND published_at IS NOT NULL AND revoked_at IS NULL) OR (state = 'revoked' AND revoked_at IS NOT NULL))
);
--> statement-breakpoint
CREATE INDEX security_report_publications_state_idx ON security_report_publications (state, published_at);
--> statement-breakpoint
CREATE TRIGGER security_report_publications_no_delete
BEFORE DELETE ON security_report_publications
BEGIN SELECT RAISE(ABORT, 'security report publication records are immutable'); END;
--> statement-breakpoint
CREATE TRIGGER security_reports_no_update_after_approval
BEFORE UPDATE ON security_reports
WHEN OLD.state = 'approved' AND (
  NEW.engagement_id != OLD.engagement_id OR NEW.version != OLD.version OR
  NEW.title != OLD.title OR NEW.body_markdown != OLD.body_markdown OR
  NEW.content_hash != OLD.content_hash OR NEW.finding_set_hash != OLD.finding_set_hash OR
  NEW.created_by != OLD.created_by OR NEW.created_at != OLD.created_at
)
BEGIN SELECT RAISE(ABORT, 'approved security report content is immutable'); END;

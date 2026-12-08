CREATE TABLE security_engagement_artifacts (
  id TEXT PRIMARY KEY NOT NULL,
  engagement_id TEXT NOT NULL REFERENCES security_engagements(id) ON DELETE RESTRICT,
  uploaded_by_account_id TEXT NOT NULL,
  state TEXT NOT NULL DEFAULT 'upload_pending' CHECK (state IN ('upload_pending','available','revoked')),
  object_key TEXT NOT NULL UNIQUE,
  file_name TEXT NOT NULL CHECK (length(file_name) BETWEEN 1 AND 180),
  content_type TEXT NOT NULL CHECK (content_type IN ('application/pdf','application/zip','application/json','text/plain')),
  size_bytes INTEGER NOT NULL CHECK (size_bytes BETWEEN 1 AND 94371840),
  sha256 TEXT NOT NULL CHECK (length(sha256) = 64 AND sha256 NOT GLOB '*[^a-f0-9]*'),
  storage_etag TEXT,
  storage_version_id TEXT,
  created_at INTEGER NOT NULL,
  uploaded_at INTEGER,
  revoked_at INTEGER,
  CHECK ((state = 'available' AND storage_etag IS NOT NULL AND storage_version_id IS NOT NULL AND uploaded_at IS NOT NULL) OR state != 'available')
);
--> statement-breakpoint
CREATE INDEX security_engagement_artifacts_engagement_created_idx ON security_engagement_artifacts (engagement_id, created_at);
--> statement-breakpoint
CREATE TRIGGER security_engagement_artifacts_limits
BEFORE INSERT ON security_engagement_artifacts
WHEN
  (SELECT COUNT(*) FROM security_engagement_artifacts WHERE engagement_id = NEW.engagement_id AND state != 'revoked') >= 50
  OR (SELECT COALESCE(SUM(size_bytes), 0) FROM security_engagement_artifacts WHERE engagement_id = NEW.engagement_id AND state != 'revoked') + NEW.size_bytes > 536870912
BEGIN SELECT RAISE(ABORT, 'security engagement artifact quota exceeded'); END;
--> statement-breakpoint

CREATE TABLE security_engagement_artifact_events (
  id TEXT PRIMARY KEY NOT NULL,
  artifact_id TEXT NOT NULL REFERENCES security_engagement_artifacts(id) ON DELETE RESTRICT,
  event_type TEXT NOT NULL CHECK (length(event_type) BETWEEN 1 AND 80),
  actor_account_hash TEXT NOT NULL CHECK (length(actor_account_hash) = 64 AND actor_account_hash NOT GLOB '*[^a-f0-9]*'),
  detail_json TEXT NOT NULL CHECK (length(detail_json) BETWEEN 2 AND 8192),
  created_at INTEGER NOT NULL
);
--> statement-breakpoint
CREATE INDEX security_engagement_artifact_events_artifact_created_idx ON security_engagement_artifact_events (artifact_id, created_at);
--> statement-breakpoint
CREATE TRIGGER security_engagement_artifact_events_no_update
BEFORE UPDATE ON security_engagement_artifact_events
BEGIN SELECT RAISE(ABORT, 'security engagement artifact events are immutable'); END;
--> statement-breakpoint
CREATE TRIGGER security_engagement_artifact_events_no_delete
BEFORE DELETE ON security_engagement_artifact_events
BEGIN SELECT RAISE(ABORT, 'security engagement artifact events are immutable'); END;

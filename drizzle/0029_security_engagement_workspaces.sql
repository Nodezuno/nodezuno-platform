CREATE TABLE security_projects (
  id TEXT PRIMARY KEY NOT NULL,
  owner_account_id TEXT NOT NULL,
  name TEXT NOT NULL CHECK (length(name) BETWEEN 2 AND 160),
  summary TEXT NOT NULL CHECK (length(summary) BETWEEN 1 AND 3000),
  state TEXT NOT NULL DEFAULT 'active' CHECK (state IN ('active','archived')),
  idempotency_key TEXT NOT NULL CHECK (length(idempotency_key) BETWEEN 16 AND 128),
  request_hash TEXT NOT NULL CHECK (length(request_hash) = 64 AND request_hash NOT GLOB '*[^a-f0-9]*'),
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  UNIQUE (owner_account_id, idempotency_key)
);
--> statement-breakpoint
CREATE INDEX security_projects_owner_created_idx ON security_projects (owner_account_id, created_at DESC);
--> statement-breakpoint

CREATE TABLE security_engagements (
  id TEXT PRIMARY KEY NOT NULL,
  project_id TEXT NOT NULL REFERENCES security_projects(id) ON DELETE RESTRICT,
  created_by_account_id TEXT NOT NULL,
  service_area TEXT NOT NULL CHECK (service_area IN ('smart_contract','protocol','defi','cross_chain','cryptography','wallet','institutional','application_infrastructure','monitoring','incident_response','disclosure','security_engineering','other')),
  ecosystem TEXT NOT NULL CHECK (length(ecosystem) BETWEEN 1 AND 120),
  scope_text TEXT NOT NULL CHECK (length(scope_text) BETWEEN 50 AND 8000),
  status TEXT NOT NULL DEFAULT 'requested' CHECK (status IN ('requested','qualifying','quoted','accepted','scheduled','active','remediation','retesting','completed','declined','cancelled')),
  authorization_state TEXT NOT NULL DEFAULT 'customer_attested' CHECK (authorization_state IN ('customer_attested','verified','revoked')),
  authorization_statement TEXT NOT NULL CHECK (length(authorization_statement) BETWEEN 40 AND 2000),
  authorization_attested_at INTEGER NOT NULL,
  authorization_reviewed_at INTEGER,
  authorization_reviewed_by TEXT,
  authorization_reference TEXT,
  agreement_reviewed_at INTEGER,
  agreement_reviewed_by TEXT,
  agreement_reference TEXT,
  quote_json TEXT,
  quote_hash TEXT,
  quote_version INTEGER NOT NULL DEFAULT 0 CHECK (quote_version >= 0),
  quote_expires_at INTEGER,
  accepted_at INTEGER,
  accepted_by_account_id TEXT,
  active_started_at INTEGER,
  idempotency_key TEXT NOT NULL CHECK (length(idempotency_key) BETWEEN 16 AND 128),
  request_hash TEXT NOT NULL CHECK (length(request_hash) = 64 AND request_hash NOT GLOB '*[^a-f0-9]*'),
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  UNIQUE (created_by_account_id, idempotency_key),
  CHECK ((quote_json IS NULL AND quote_hash IS NULL AND quote_version = 0 AND quote_expires_at IS NULL) OR (quote_json IS NOT NULL AND quote_hash IS NOT NULL AND quote_version > 0 AND quote_expires_at IS NOT NULL)),
  CHECK ((accepted_at IS NULL AND accepted_by_account_id IS NULL) OR (accepted_at IS NOT NULL AND accepted_by_account_id IS NOT NULL AND quote_json IS NOT NULL)),
  CHECK (status != 'active' OR (accepted_at IS NOT NULL AND authorization_state = 'verified' AND authorization_reviewed_at IS NOT NULL AND agreement_reviewed_at IS NOT NULL AND active_started_at IS NOT NULL)),
  CHECK ((authorization_reviewed_at IS NULL AND authorization_reviewed_by IS NULL AND authorization_reference IS NULL) OR (authorization_reviewed_at IS NOT NULL AND authorization_reviewed_by IS NOT NULL AND authorization_reference IS NOT NULL)),
  CHECK ((agreement_reviewed_at IS NULL AND agreement_reviewed_by IS NULL AND agreement_reference IS NULL) OR (agreement_reviewed_at IS NOT NULL AND agreement_reviewed_by IS NOT NULL AND agreement_reference IS NOT NULL))
);
--> statement-breakpoint
CREATE INDEX security_engagement_project_created_idx ON security_engagements (project_id, created_at DESC);
--> statement-breakpoint
CREATE INDEX security_engagement_status_updated_idx ON security_engagements (status, updated_at DESC);
--> statement-breakpoint

CREATE TABLE security_engagement_events (
  id TEXT PRIMARY KEY NOT NULL,
  engagement_id TEXT NOT NULL REFERENCES security_engagements(id) ON DELETE RESTRICT,
  event_type TEXT NOT NULL CHECK (length(event_type) BETWEEN 1 AND 80),
  actor_account_hash TEXT CHECK (actor_account_hash IS NULL OR (length(actor_account_hash) = 64 AND actor_account_hash NOT GLOB '*[^a-f0-9]*')),
  actor_email TEXT,
  detail_json TEXT NOT NULL CHECK (length(detail_json) BETWEEN 2 AND 16384),
  created_at INTEGER NOT NULL
);
--> statement-breakpoint
CREATE INDEX security_engagement_events_engagement_created_idx ON security_engagement_events (engagement_id, created_at);
--> statement-breakpoint
CREATE TRIGGER security_engagement_events_no_update
BEFORE UPDATE ON security_engagement_events
BEGIN SELECT RAISE(ABORT, 'security engagement events are immutable'); END;
--> statement-breakpoint
CREATE TRIGGER security_engagement_events_no_delete
BEFORE DELETE ON security_engagement_events
BEGIN SELECT RAISE(ABORT, 'security engagement events are immutable'); END;

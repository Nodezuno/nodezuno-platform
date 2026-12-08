CREATE TABLE security_disclosures (
  id TEXT PRIMARY KEY NOT NULL,
  reporter_hash TEXT NOT NULL CHECK (length(reporter_hash) = 64 AND reporter_hash NOT GLOB '*[^a-f0-9]*'),
  title TEXT NOT NULL CHECK (length(title) BETWEEN 8 AND 180),
  ecosystem TEXT NOT NULL CHECK (length(ecosystem) BETWEEN 1 AND 80),
  affected_asset TEXT NOT NULL CHECK (length(affected_asset) BETWEEN 3 AND 500),
  summary TEXT NOT NULL CHECK (length(summary) BETWEEN 100 AND 8000),
  impact TEXT NOT NULL CHECK (length(impact) BETWEEN 20 AND 3000),
  reproduction_steps TEXT NOT NULL CHECK (length(reproduction_steps) BETWEEN 20 AND 8000),
  state TEXT NOT NULL DEFAULT 'submitted' CHECK (state IN ('submitted','triage','needs_researcher','accepted','declined','closed')),
  idempotency_key TEXT NOT NULL CHECK (length(idempotency_key) BETWEEN 16 AND 128),
  request_hash TEXT NOT NULL CHECK (length(request_hash) = 64 AND request_hash NOT GLOB '*[^a-f0-9]*'),
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  UNIQUE (reporter_hash, idempotency_key)
);
--> statement-breakpoint
CREATE INDEX security_disclosures_reporter_created_idx ON security_disclosures (reporter_hash, created_at DESC);
--> statement-breakpoint
CREATE INDEX security_disclosures_state_created_idx ON security_disclosures (state, created_at DESC);
--> statement-breakpoint
CREATE TABLE security_disclosure_messages (
  id TEXT PRIMARY KEY NOT NULL,
  disclosure_id TEXT NOT NULL REFERENCES security_disclosures(id) ON DELETE RESTRICT,
  actor_type TEXT NOT NULL CHECK (actor_type IN ('reporter','admin')),
  actor_hash TEXT NOT NULL CHECK (length(actor_hash) = 64 AND actor_hash NOT GLOB '*[^a-f0-9]*'),
  body TEXT NOT NULL CHECK (length(body) BETWEEN 1 AND 8000),
  created_at INTEGER NOT NULL
);
--> statement-breakpoint
CREATE INDEX security_disclosure_messages_case_created_idx ON security_disclosure_messages (disclosure_id, created_at, id);
--> statement-breakpoint
CREATE TABLE security_disclosure_events (
  id TEXT PRIMARY KEY NOT NULL,
  disclosure_id TEXT NOT NULL REFERENCES security_disclosures(id) ON DELETE RESTRICT,
  actor_type TEXT NOT NULL CHECK (actor_type IN ('reporter','admin')),
  actor_hash TEXT NOT NULL CHECK (length(actor_hash) = 64 AND actor_hash NOT GLOB '*[^a-f0-9]*'),
  event_type TEXT NOT NULL CHECK (event_type IN ('disclosure.submitted','disclosure.message_added','disclosure.state_changed')),
  detail_json TEXT NOT NULL CHECK (length(detail_json) BETWEEN 2 AND 2000),
  created_at INTEGER NOT NULL
);
--> statement-breakpoint
CREATE INDEX security_disclosure_events_case_created_idx ON security_disclosure_events (disclosure_id, created_at, id);
--> statement-breakpoint
CREATE TRIGGER security_disclosure_messages_no_update BEFORE UPDATE ON security_disclosure_messages
BEGIN SELECT RAISE(ABORT, 'security disclosure messages are immutable'); END;
--> statement-breakpoint
CREATE TRIGGER security_disclosure_messages_no_delete BEFORE DELETE ON security_disclosure_messages
BEGIN SELECT RAISE(ABORT, 'security disclosure messages are immutable'); END;
--> statement-breakpoint
CREATE TRIGGER security_disclosure_events_no_update BEFORE UPDATE ON security_disclosure_events
BEGIN SELECT RAISE(ABORT, 'security disclosure events are immutable'); END;
--> statement-breakpoint
CREATE TRIGGER security_disclosure_events_no_delete BEFORE DELETE ON security_disclosure_events
BEGIN SELECT RAISE(ABORT, 'security disclosure events are immutable'); END;
--> statement-breakpoint
CREATE TRIGGER security_disclosure_state_transition_guard BEFORE UPDATE OF state ON security_disclosures
WHEN NOT (
  (OLD.state = 'submitted' AND NEW.state IN ('triage','declined')) OR
  (OLD.state = 'triage' AND NEW.state IN ('needs_researcher','accepted','declined')) OR
  (OLD.state = 'needs_researcher' AND NEW.state IN ('triage','declined')) OR
  (OLD.state = 'accepted' AND NEW.state = 'closed')
)
BEGIN SELECT RAISE(ABORT, 'invalid security disclosure state transition'); END;
--> statement-breakpoint
CREATE TRIGGER security_disclosure_identity_immutable BEFORE UPDATE ON security_disclosures
WHEN NEW.reporter_hash != OLD.reporter_hash OR NEW.title != OLD.title OR NEW.ecosystem != OLD.ecosystem OR
  NEW.affected_asset != OLD.affected_asset OR NEW.summary != OLD.summary OR NEW.impact != OLD.impact OR
  NEW.reproduction_steps != OLD.reproduction_steps OR NEW.idempotency_key != OLD.idempotency_key OR
  NEW.request_hash != OLD.request_hash OR NEW.created_at != OLD.created_at
BEGIN SELECT RAISE(ABORT, 'submitted security disclosure content is immutable'); END;

CREATE TABLE security_findings (
  id TEXT PRIMARY KEY NOT NULL,
  engagement_id TEXT NOT NULL REFERENCES security_engagements(id) ON DELETE RESTRICT,
  finding_code TEXT NOT NULL CHECK (length(finding_code) BETWEEN 8 AND 20),
  title TEXT NOT NULL CHECK (length(title) BETWEEN 3 AND 200),
  weakness_id TEXT NOT NULL DEFAULT '' CHECK (length(weakness_id) <= 80),
  category TEXT NOT NULL CHECK (category IN ('access_control','arithmetic','authorization','business_logic','cryptography','dos','integration','oracle','reentrancy','signature','upgradeability','other')),
  severity TEXT NOT NULL CHECK (severity IN ('critical','high','medium','low','informational')),
  confidence TEXT NOT NULL CHECK (confidence IN ('high','medium','low')),
  summary TEXT NOT NULL CHECK (length(summary) BETWEEN 40 AND 6000),
  impact TEXT NOT NULL CHECK (length(impact) BETWEEN 20 AND 4000),
  recommendation TEXT NOT NULL CHECK (length(recommendation) BETWEEN 20 AND 4000),
  severity_rationale TEXT NOT NULL CHECK (length(severity_rationale) BETWEEN 20 AND 3000),
  state TEXT NOT NULL DEFAULT 'draft' CHECK (state IN ('draft','confirmed','remediation','retest','resolved','risk_pending','accepted_risk','withdrawn')),
  created_by TEXT NOT NULL,
  confirmed_by TEXT,
  evidence_reference TEXT,
  risk_previous_state TEXT CHECK (risk_previous_state IS NULL OR risk_previous_state IN ('confirmed','remediation','retest')),
  risk_accepted_by_account_id TEXT,
  risk_accepted_at INTEGER,
  version INTEGER NOT NULL DEFAULT 1 CHECK (version >= 1),
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  confirmed_at INTEGER,
  UNIQUE (engagement_id, finding_code),
  CHECK ((state IN ('draft','withdrawn')) OR (confirmed_by IS NOT NULL AND confirmed_at IS NOT NULL AND evidence_reference IS NOT NULL)),
  CHECK ((state = 'risk_pending' AND risk_previous_state IS NOT NULL) OR (state != 'risk_pending' AND risk_previous_state IS NULL)),
  CHECK ((state = 'accepted_risk' AND risk_accepted_by_account_id IS NOT NULL AND risk_accepted_at IS NOT NULL) OR (state != 'accepted_risk' AND risk_accepted_by_account_id IS NULL AND risk_accepted_at IS NULL))
);
--> statement-breakpoint
CREATE INDEX security_findings_engagement_state_idx ON security_findings (engagement_id, state, created_at);
--> statement-breakpoint
CREATE INDEX security_findings_state_updated_idx ON security_findings (state, updated_at DESC);
--> statement-breakpoint

CREATE TABLE security_finding_events (
  id TEXT PRIMARY KEY NOT NULL,
  finding_id TEXT NOT NULL REFERENCES security_findings(id) ON DELETE RESTRICT,
  event_type TEXT NOT NULL CHECK (length(event_type) BETWEEN 1 AND 80),
  actor_account_hash TEXT CHECK (actor_account_hash IS NULL OR (length(actor_account_hash) = 64 AND actor_account_hash NOT GLOB '*[^a-f0-9]*')),
  actor_email TEXT NOT NULL,
  detail_json TEXT NOT NULL CHECK (length(detail_json) BETWEEN 2 AND 8192),
  created_at INTEGER NOT NULL
);
--> statement-breakpoint
CREATE INDEX security_finding_events_finding_created_idx ON security_finding_events (finding_id, created_at);
--> statement-breakpoint
CREATE TRIGGER security_finding_events_no_update
BEFORE UPDATE ON security_finding_events
BEGIN SELECT RAISE(ABORT, 'security finding events are immutable'); END;
--> statement-breakpoint
CREATE TRIGGER security_finding_events_no_delete
BEFORE DELETE ON security_finding_events
BEGIN SELECT RAISE(ABORT, 'security finding events are immutable'); END;

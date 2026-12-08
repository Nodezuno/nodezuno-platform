CREATE TABLE security_intelligence_advisories (
  ghsa_id TEXT PRIMARY KEY NOT NULL CHECK (ghsa_id GLOB 'GHSA-????-????-????'),
  cve_id TEXT,
  summary TEXT NOT NULL CHECK (length(summary) BETWEEN 1 AND 500),
  severity TEXT NOT NULL CHECK (severity IN ('unknown', 'low', 'medium', 'high', 'critical')),
  published_at TEXT NOT NULL,
  source_updated_at TEXT NOT NULL,
  source_reviewed_at TEXT,
  withdrawn_at TEXT,
  packages_json TEXT NOT NULL CHECK (length(packages_json) <= 12000),
  source_url TEXT NOT NULL,
  record_sha256 TEXT NOT NULL CHECK (length(record_sha256) = 64),
  retrieved_at INTEGER NOT NULL
);
--> statement-breakpoint
CREATE INDEX security_intelligence_advisories_updated_idx ON security_intelligence_advisories (source_updated_at DESC, ghsa_id DESC);
--> statement-breakpoint
CREATE TABLE security_intelligence_sync_runs (
  run_id TEXT PRIMARY KEY NOT NULL,
  source TEXT NOT NULL CHECK (source = 'github-advisory-database'),
  status TEXT NOT NULL CHECK (status IN ('running', 'complete', 'failed')),
  scope_json TEXT NOT NULL CHECK (length(scope_json) <= 4000),
  fetched_count INTEGER NOT NULL DEFAULT 0 CHECK (fetched_count >= 0),
  imported_count INTEGER NOT NULL DEFAULT 0 CHECK (imported_count >= 0),
  started_at INTEGER NOT NULL,
  completed_at INTEGER,
  failure_code TEXT
);
--> statement-breakpoint
CREATE INDEX security_intelligence_sync_runs_status_idx ON security_intelligence_sync_runs (status, started_at DESC);

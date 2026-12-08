ALTER TABLE security_engagement_artifacts
  ADD COLUMN scan_status TEXT NOT NULL DEFAULT 'pending'
  CHECK (scan_status IN ('pending', 'clean', 'malicious', 'unscannable'));
--> statement-breakpoint
ALTER TABLE security_engagement_artifacts ADD COLUMN scan_engine TEXT;
--> statement-breakpoint
ALTER TABLE security_engagement_artifacts ADD COLUMN scan_version TEXT;
--> statement-breakpoint
ALTER TABLE security_engagement_artifacts ADD COLUMN scanned_sha256 TEXT
  CHECK (scanned_sha256 IS NULL OR (length(scanned_sha256) = 64 AND scanned_sha256 NOT GLOB '*[^a-f0-9]*'));
--> statement-breakpoint
ALTER TABLE security_engagement_artifacts ADD COLUMN scanned_at INTEGER;
--> statement-breakpoint
ALTER TABLE security_engagement_artifacts ADD COLUMN scanned_by_hash TEXT
  CHECK (scanned_by_hash IS NULL OR (length(scanned_by_hash) = 64 AND scanned_by_hash NOT GLOB '*[^a-f0-9]*'));
--> statement-breakpoint
CREATE TRIGGER security_engagement_artifacts_scan_evidence_guard
BEFORE UPDATE OF scan_status, scan_engine, scan_version, scanned_sha256, scanned_at, scanned_by_hash ON security_engagement_artifacts
WHEN OLD.scan_status != 'pending' OR NEW.scan_status = 'pending' OR NOT (
  NEW.scan_status = 'pending' AND NEW.scan_engine IS NULL AND NEW.scan_version IS NULL AND NEW.scanned_sha256 IS NULL AND NEW.scanned_at IS NULL AND NEW.scanned_by_hash IS NULL
  OR NEW.scan_status IN ('clean', 'malicious', 'unscannable')
    AND length(NEW.scan_engine) BETWEEN 2 AND 120
    AND length(NEW.scan_version) BETWEEN 1 AND 80
    AND NEW.scanned_sha256 = NEW.sha256
    AND NEW.scanned_at IS NOT NULL
    AND length(NEW.scanned_by_hash) = 64
)
BEGIN SELECT RAISE(ABORT, 'security engagement artifact scan evidence invalid'); END;

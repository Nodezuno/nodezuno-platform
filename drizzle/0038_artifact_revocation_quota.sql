ALTER TABLE security_engagement_artifacts
  ADD COLUMN storage_reclaimed_at INTEGER
  CHECK (storage_reclaimed_at IS NULL OR storage_reclaimed_at >= 0);
--> statement-breakpoint
DROP TRIGGER security_engagement_artifacts_limits;
--> statement-breakpoint
CREATE TRIGGER security_engagement_artifacts_limits
BEFORE INSERT ON security_engagement_artifacts
WHEN
  (SELECT COUNT(*) FROM security_engagement_artifacts WHERE storage_reclaimed_at IS NULL AND engagement_id = NEW.engagement_id) >= 50
  OR (SELECT COALESCE(SUM(size_bytes), 0) FROM security_engagement_artifacts WHERE storage_reclaimed_at IS NULL AND engagement_id = NEW.engagement_id) + NEW.size_bytes > 536870912
BEGIN SELECT RAISE(ABORT, 'security engagement artifact quota exceeded'); END;

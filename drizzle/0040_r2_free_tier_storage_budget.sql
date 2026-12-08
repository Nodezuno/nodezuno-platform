-- Reserve a conservative slice of the Cloudflare R2 Standard free storage
-- allowance for all Nodezuno-managed objects in the shared bucket.
ALTER TABLE review_deliverables
  ADD COLUMN storage_reclaimed_at INTEGER
  CHECK (storage_reclaimed_at IS NULL OR storage_reclaimed_at >= 0);
--> statement-breakpoint

CREATE TABLE r2_storage_budget_reservations (
  id TEXT PRIMARY KEY NOT NULL,
  object_key TEXT NOT NULL UNIQUE,
  size_bytes INTEGER NOT NULL CHECK (size_bytes BETWEEN 1 AND 104857600),
  created_at INTEGER NOT NULL,
  storage_reclaimed_at INTEGER CHECK (storage_reclaimed_at IS NULL OR storage_reclaimed_at >= 0)
);
--> statement-breakpoint

CREATE INDEX r2_storage_budget_reservations_active_idx
  ON r2_storage_budget_reservations (storage_reclaimed_at, created_at);
--> statement-breakpoint

-- Existing objects remain charged unless deletion was already verified.
INSERT INTO r2_storage_budget_reservations (id, object_key, size_bytes, created_at, storage_reclaimed_at)
SELECT 'review-deliverable:' || id, object_key, size_bytes, created_at, storage_reclaimed_at
FROM review_deliverables;
--> statement-breakpoint
INSERT INTO r2_storage_budget_reservations (id, object_key, size_bytes, created_at, storage_reclaimed_at)
SELECT 'engagement-artifact:' || id, object_key, size_bytes, created_at, storage_reclaimed_at
FROM security_engagement_artifacts;
--> statement-breakpoint

CREATE TABLE r2_storage_budget_usage (
  id INTEGER PRIMARY KEY NOT NULL CHECK (id = 1),
  reserved_bytes INTEGER NOT NULL CHECK (reserved_bytes >= 0)
);
--> statement-breakpoint
INSERT INTO r2_storage_budget_usage (id, reserved_bytes)
SELECT 1, COALESCE(SUM(size_bytes), 0)
FROM r2_storage_budget_reservations
WHERE storage_reclaimed_at IS NULL;
--> statement-breakpoint

CREATE TRIGGER r2_storage_budget_reservation_limit
BEFORE INSERT ON r2_storage_budget_reservations
WHEN NEW.storage_reclaimed_at IS NULL AND
  (SELECT reserved_bytes FROM r2_storage_budget_usage WHERE id = 1) + NEW.size_bytes > 8000000000
BEGIN SELECT RAISE(ABORT, 'R2 application storage budget exceeded'); END;
--> statement-breakpoint
CREATE TRIGGER r2_storage_budget_reservation_increment
AFTER INSERT ON r2_storage_budget_reservations
WHEN NEW.storage_reclaimed_at IS NULL
BEGIN UPDATE r2_storage_budget_usage SET reserved_bytes = reserved_bytes + NEW.size_bytes WHERE id = 1; END;
--> statement-breakpoint

CREATE TRIGGER r2_storage_budget_reservation_update_guard
BEFORE UPDATE ON r2_storage_budget_reservations
WHEN OLD.id IS NOT NEW.id OR OLD.object_key IS NOT NEW.object_key OR OLD.size_bytes IS NOT NEW.size_bytes OR
  OLD.created_at IS NOT NEW.created_at OR OLD.storage_reclaimed_at IS NOT NULL OR NEW.storage_reclaimed_at IS NULL
BEGIN SELECT RAISE(ABORT, 'R2 storage budget reservations are immutable except verified reclamation'); END;
--> statement-breakpoint
CREATE TRIGGER r2_storage_budget_reservation_no_delete
BEFORE DELETE ON r2_storage_budget_reservations
BEGIN SELECT RAISE(ABORT, 'R2 storage budget reservations cannot be deleted'); END;
--> statement-breakpoint
CREATE TRIGGER r2_storage_budget_reservation_reclaim
AFTER UPDATE OF storage_reclaimed_at ON r2_storage_budget_reservations
WHEN OLD.storage_reclaimed_at IS NULL AND NEW.storage_reclaimed_at IS NOT NULL
BEGIN UPDATE r2_storage_budget_usage SET reserved_bytes = reserved_bytes - NEW.size_bytes WHERE id = 1; END;
--> statement-breakpoint

CREATE TRIGGER review_deliverable_reserve_r2_storage
AFTER INSERT ON review_deliverables
BEGIN
  INSERT INTO r2_storage_budget_reservations (id, object_key, size_bytes, created_at)
  VALUES ('review-deliverable:' || NEW.id, NEW.object_key, NEW.size_bytes, NEW.created_at);
END;
--> statement-breakpoint
CREATE TRIGGER engagement_artifact_reserve_r2_storage
AFTER INSERT ON security_engagement_artifacts
BEGIN
  INSERT INTO r2_storage_budget_reservations (id, object_key, size_bytes, created_at)
  VALUES ('engagement-artifact:' || NEW.id, NEW.object_key, NEW.size_bytes, NEW.created_at);
END;
--> statement-breakpoint

CREATE TRIGGER review_deliverable_reclaim_r2_storage
AFTER UPDATE OF storage_reclaimed_at ON review_deliverables
WHEN OLD.storage_reclaimed_at IS NULL AND NEW.storage_reclaimed_at IS NOT NULL AND NEW.state = 'revoked'
BEGIN
  UPDATE r2_storage_budget_reservations SET storage_reclaimed_at = NEW.storage_reclaimed_at
  WHERE object_key = NEW.object_key AND storage_reclaimed_at IS NULL;
END;
--> statement-breakpoint
CREATE TRIGGER engagement_artifact_reclaim_r2_storage
AFTER UPDATE OF storage_reclaimed_at ON security_engagement_artifacts
WHEN OLD.storage_reclaimed_at IS NULL AND NEW.storage_reclaimed_at IS NOT NULL AND NEW.state = 'revoked'
BEGIN
  UPDATE r2_storage_budget_reservations SET storage_reclaimed_at = NEW.storage_reclaimed_at
  WHERE object_key = NEW.object_key AND storage_reclaimed_at IS NULL;
END;
--> statement-breakpoint
CREATE TRIGGER engagement_artifact_reclamation_guard
BEFORE UPDATE OF storage_reclaimed_at ON security_engagement_artifacts
WHEN OLD.storage_reclaimed_at IS NOT NULL OR NEW.storage_reclaimed_at IS NULL OR NEW.state != 'revoked'
BEGIN SELECT RAISE(ABORT, 'R2 storage may be reclaimed only once after artifact revocation'); END;
--> statement-breakpoint
CREATE TRIGGER review_deliverable_reclamation_guard
BEFORE UPDATE OF storage_reclaimed_at ON review_deliverables
WHEN OLD.storage_reclaimed_at IS NOT NULL OR NEW.storage_reclaimed_at IS NULL OR NEW.state != 'revoked'
BEGIN SELECT RAISE(ABORT, 'R2 storage may be reclaimed only once after deliverable revocation'); END;
--> statement-breakpoint

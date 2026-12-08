CREATE TABLE security_disclosure_storage_usage (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  reserved_bytes INTEGER NOT NULL CHECK (reserved_bytes BETWEEN 0 AND 64000000)
);
--> statement-breakpoint
INSERT INTO security_disclosure_storage_usage (id, reserved_bytes) VALUES (1, 0);
--> statement-breakpoint
CREATE TRIGGER security_disclosure_case_storage_budget_before_insert
BEFORE INSERT ON security_disclosures
WHEN (SELECT reserved_bytes FROM security_disclosure_storage_usage WHERE id = 1) +
  1024 + length(CAST(NEW.title AS BLOB)) + length(CAST(NEW.ecosystem AS BLOB)) +
  length(CAST(NEW.affected_asset AS BLOB)) + length(CAST(NEW.summary AS BLOB)) +
  length(CAST(NEW.impact AS BLOB)) + length(CAST(NEW.reproduction_steps AS BLOB)) > 64000000
BEGIN SELECT RAISE(ABORT, 'disclosure storage budget exceeded'); END;
--> statement-breakpoint
CREATE TRIGGER security_disclosure_case_storage_budget_after_insert
AFTER INSERT ON security_disclosures
BEGIN
  UPDATE security_disclosure_storage_usage SET reserved_bytes = reserved_bytes +
    1024 + length(CAST(NEW.title AS BLOB)) + length(CAST(NEW.ecosystem AS BLOB)) +
    length(CAST(NEW.affected_asset AS BLOB)) + length(CAST(NEW.summary AS BLOB)) +
    length(CAST(NEW.impact AS BLOB)) + length(CAST(NEW.reproduction_steps AS BLOB)) WHERE id = 1;
END;
--> statement-breakpoint
CREATE TRIGGER security_disclosure_case_storage_budget_after_delete
AFTER DELETE ON security_disclosures
BEGIN
  UPDATE security_disclosure_storage_usage SET reserved_bytes = reserved_bytes -
    1024 - length(CAST(OLD.title AS BLOB)) - length(CAST(OLD.ecosystem AS BLOB)) -
    length(CAST(OLD.affected_asset AS BLOB)) - length(CAST(OLD.summary AS BLOB)) -
    length(CAST(OLD.impact AS BLOB)) - length(CAST(OLD.reproduction_steps AS BLOB)) WHERE id = 1;
END;
--> statement-breakpoint
CREATE TRIGGER security_disclosure_message_storage_budget_before_insert
BEFORE INSERT ON security_disclosure_messages
WHEN (SELECT reserved_bytes FROM security_disclosure_storage_usage WHERE id = 1) + 512 + length(CAST(NEW.body AS BLOB)) > 64000000
BEGIN SELECT RAISE(ABORT, 'disclosure storage budget exceeded'); END;
--> statement-breakpoint
CREATE TRIGGER security_disclosure_message_storage_budget_after_insert
AFTER INSERT ON security_disclosure_messages
BEGIN
  UPDATE security_disclosure_storage_usage SET reserved_bytes = reserved_bytes + 512 + length(CAST(NEW.body AS BLOB)) WHERE id = 1;
END;
--> statement-breakpoint
CREATE TRIGGER security_disclosure_message_storage_budget_after_delete
AFTER DELETE ON security_disclosure_messages
BEGIN
  UPDATE security_disclosure_storage_usage SET reserved_bytes = reserved_bytes - 512 - length(CAST(OLD.body AS BLOB)) WHERE id = 1;
END;
--> statement-breakpoint
CREATE TRIGGER security_disclosure_event_storage_budget_before_insert
BEFORE INSERT ON security_disclosure_events
WHEN (SELECT reserved_bytes FROM security_disclosure_storage_usage WHERE id = 1) + 256 + length(CAST(NEW.event_type AS BLOB)) + length(CAST(NEW.detail_json AS BLOB)) > 64000000
BEGIN SELECT RAISE(ABORT, 'disclosure storage budget exceeded'); END;
--> statement-breakpoint
CREATE TRIGGER security_disclosure_event_storage_budget_after_insert
AFTER INSERT ON security_disclosure_events
BEGIN
  UPDATE security_disclosure_storage_usage SET reserved_bytes = reserved_bytes + 256 + length(CAST(NEW.event_type AS BLOB)) + length(CAST(NEW.detail_json AS BLOB)) WHERE id = 1;
END;
--> statement-breakpoint
CREATE TRIGGER security_disclosure_event_storage_budget_after_delete
AFTER DELETE ON security_disclosure_events
BEGIN
  UPDATE security_disclosure_storage_usage SET reserved_bytes = reserved_bytes - 256 - length(CAST(OLD.event_type AS BLOB)) - length(CAST(OLD.detail_json AS BLOB)) WHERE id = 1;
END;

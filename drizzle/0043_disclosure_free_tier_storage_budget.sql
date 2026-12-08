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
  1024 + length(NEW.title) + length(NEW.ecosystem) + length(NEW.affected_asset) +
  length(NEW.summary) + length(NEW.impact) + length(NEW.reproduction_steps) > 64000000
BEGIN SELECT RAISE(ABORT, 'disclosure storage budget exceeded'); END;
--> statement-breakpoint
CREATE TRIGGER security_disclosure_case_storage_budget_after_insert
AFTER INSERT ON security_disclosures
BEGIN
  UPDATE security_disclosure_storage_usage SET reserved_bytes = reserved_bytes +
    1024 + length(NEW.title) + length(NEW.ecosystem) + length(NEW.affected_asset) +
    length(NEW.summary) + length(NEW.impact) + length(NEW.reproduction_steps) WHERE id = 1;
END;
--> statement-breakpoint
CREATE TRIGGER security_disclosure_case_storage_budget_after_delete
AFTER DELETE ON security_disclosures
BEGIN
  UPDATE security_disclosure_storage_usage SET reserved_bytes = reserved_bytes -
    1024 - length(OLD.title) - length(OLD.ecosystem) - length(OLD.affected_asset) -
    length(OLD.summary) - length(OLD.impact) - length(OLD.reproduction_steps) WHERE id = 1;
END;
--> statement-breakpoint
CREATE TRIGGER security_disclosure_message_storage_budget_before_insert
BEFORE INSERT ON security_disclosure_messages
WHEN (SELECT reserved_bytes FROM security_disclosure_storage_usage WHERE id = 1) + 512 + length(NEW.body) > 64000000
BEGIN SELECT RAISE(ABORT, 'disclosure storage budget exceeded'); END;
--> statement-breakpoint
CREATE TRIGGER security_disclosure_message_storage_budget_after_insert
AFTER INSERT ON security_disclosure_messages
BEGIN
  UPDATE security_disclosure_storage_usage SET reserved_bytes = reserved_bytes + 512 + length(NEW.body) WHERE id = 1;
END;
--> statement-breakpoint
CREATE TRIGGER security_disclosure_message_storage_budget_after_delete
AFTER DELETE ON security_disclosure_messages
BEGIN
  UPDATE security_disclosure_storage_usage SET reserved_bytes = reserved_bytes - 512 - length(OLD.body) WHERE id = 1;
END;
--> statement-breakpoint
CREATE TRIGGER security_disclosure_event_storage_budget_before_insert
BEFORE INSERT ON security_disclosure_events
WHEN (SELECT reserved_bytes FROM security_disclosure_storage_usage WHERE id = 1) + 256 + length(NEW.event_type) + length(NEW.detail_json) > 64000000
BEGIN SELECT RAISE(ABORT, 'disclosure storage budget exceeded'); END;
--> statement-breakpoint
CREATE TRIGGER security_disclosure_event_storage_budget_after_insert
AFTER INSERT ON security_disclosure_events
BEGIN
  UPDATE security_disclosure_storage_usage SET reserved_bytes = reserved_bytes + 256 + length(NEW.event_type) + length(NEW.detail_json) WHERE id = 1;
END;
--> statement-breakpoint
CREATE TRIGGER security_disclosure_event_storage_budget_after_delete
AFTER DELETE ON security_disclosure_events
BEGIN
  UPDATE security_disclosure_storage_usage SET reserved_bytes = reserved_bytes - 256 - length(OLD.event_type) - length(OLD.detail_json) WHERE id = 1;
END;

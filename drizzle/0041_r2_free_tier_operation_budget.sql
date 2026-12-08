-- Cap Nodezuno's R2 request volume below the account's monthly free allowances.
CREATE TABLE r2_operation_budget_counters (
  operation_class TEXT NOT NULL CHECK (operation_class IN ('class_a', 'class_b')),
  day_utc TEXT NOT NULL CHECK (day_utc GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'),
  used_count INTEGER NOT NULL CHECK (used_count BETWEEN 1 AND 50000),
  PRIMARY KEY (operation_class, day_utc)
);
--> statement-breakpoint
CREATE INDEX r2_operation_budget_day_idx
  ON r2_operation_budget_counters (day_utc, operation_class);

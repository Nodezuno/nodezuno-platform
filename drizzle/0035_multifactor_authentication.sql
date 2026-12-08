ALTER TABLE auth_users ADD COLUMN two_factor_enabled INTEGER NOT NULL DEFAULT 0
  CHECK (two_factor_enabled IN (0, 1));
--> statement-breakpoint

CREATE TABLE auth_two_factors (
  id TEXT PRIMARY KEY NOT NULL,
  secret TEXT NOT NULL,
  backup_codes TEXT NOT NULL,
  user_id TEXT NOT NULL REFERENCES auth_users(id) ON DELETE CASCADE,
  verified INTEGER NOT NULL DEFAULT 0 CHECK (verified IN (0, 1)),
  failed_verification_count INTEGER NOT NULL DEFAULT 0 CHECK (failed_verification_count >= 0),
  locked_until INTEGER
);
--> statement-breakpoint

CREATE INDEX auth_two_factors_user_idx ON auth_two_factors (user_id);

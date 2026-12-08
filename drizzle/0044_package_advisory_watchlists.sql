CREATE TABLE security_watchlists_next (
  id TEXT PRIMARY KEY NOT NULL,
  owner_account_id TEXT NOT NULL REFERENCES auth_users(id) ON DELETE CASCADE,
  label TEXT NOT NULL CHECK (length(label) BETWEEN 2 AND 120),
  network TEXT NOT NULL CHECK (length(network) BETWEEN 1 AND 80),
  target_type TEXT NOT NULL CHECK (target_type IN ('address','contract','domain','transaction','project','package','other')),
  target_value TEXT NOT NULL CHECK (length(target_value) BETWEEN 2 AND 256),
  notes TEXT NOT NULL DEFAULT '' CHECK (length(notes) <= 500),
  idempotency_key TEXT NOT NULL CHECK (length(idempotency_key) BETWEEN 16 AND 128),
  request_hash TEXT NOT NULL CHECK (length(request_hash) = 64),
  created_at INTEGER NOT NULL,
  UNIQUE (owner_account_id, idempotency_key),
  UNIQUE (owner_account_id, network, target_type, target_value),
  CHECK (target_type != 'package' OR network = 'npm')
);
--> statement-breakpoint
INSERT INTO security_watchlists_next (
  id, owner_account_id, label, network, target_type, target_value, notes,
  idempotency_key, request_hash, created_at
)
SELECT id, owner_account_id, label, network, target_type, target_value, notes,
  idempotency_key, request_hash, created_at
FROM security_watchlists;
--> statement-breakpoint
DROP TABLE security_watchlists;
--> statement-breakpoint
ALTER TABLE security_watchlists_next RENAME TO security_watchlists;
--> statement-breakpoint
CREATE INDEX security_watchlists_owner_created_idx ON security_watchlists (owner_account_id, created_at DESC);

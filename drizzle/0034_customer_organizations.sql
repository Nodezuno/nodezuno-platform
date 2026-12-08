CREATE TABLE security_organizations (
  id TEXT PRIMARY KEY NOT NULL,
  name TEXT NOT NULL CHECK (length(name) BETWEEN 2 AND 160),
  kind TEXT NOT NULL CHECK (kind IN ('personal','shared')),
  created_by_account_id TEXT REFERENCES auth_users(id) ON DELETE SET NULL,
  idempotency_key TEXT,
  request_hash TEXT,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  CHECK ((idempotency_key IS NULL AND request_hash IS NULL) OR
         (kind = 'shared' AND length(idempotency_key) BETWEEN 16 AND 128 AND
          length(request_hash) = 64 AND request_hash NOT GLOB '*[^a-f0-9]*'))
);
--> statement-breakpoint
CREATE UNIQUE INDEX security_organizations_create_idempotency_unique
  ON security_organizations (created_by_account_id, idempotency_key);
--> statement-breakpoint
CREATE UNIQUE INDEX security_organizations_personal_owner_unique
  ON security_organizations (created_by_account_id) WHERE kind = 'personal';
--> statement-breakpoint
CREATE INDEX security_organizations_creator_created_idx
  ON security_organizations (created_by_account_id, created_at DESC);
--> statement-breakpoint

CREATE TABLE security_organization_members (
  organization_id TEXT NOT NULL REFERENCES security_organizations(id) ON DELETE RESTRICT,
  account_id TEXT NOT NULL REFERENCES auth_users(id) ON DELETE CASCADE,
  role TEXT NOT NULL CHECK (role IN ('owner','admin','member')),
  invited_by_account_id TEXT REFERENCES auth_users(id) ON DELETE SET NULL,
  joined_at INTEGER NOT NULL,
  PRIMARY KEY (organization_id, account_id)
);
--> statement-breakpoint
CREATE INDEX security_organization_members_account_joined_idx
  ON security_organization_members (account_id, joined_at DESC);
--> statement-breakpoint

CREATE TABLE security_organization_invitations (
  id TEXT PRIMARY KEY NOT NULL,
  organization_id TEXT NOT NULL REFERENCES security_organizations(id) ON DELETE RESTRICT,
  token_hash TEXT NOT NULL UNIQUE CHECK (length(token_hash) = 64 AND token_hash NOT GLOB '*[^a-f0-9]*'),
  role TEXT NOT NULL DEFAULT 'member' CHECK (role = 'member'),
  created_by_account_id TEXT NOT NULL REFERENCES auth_users(id) ON DELETE CASCADE,
  created_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL CHECK (expires_at > created_at),
  accepted_at INTEGER,
  accepted_by_account_id TEXT REFERENCES auth_users(id) ON DELETE SET NULL,
  revoked_at INTEGER,
  CHECK ((accepted_at IS NULL AND accepted_by_account_id IS NULL) OR
         (accepted_at IS NOT NULL AND accepted_by_account_id IS NOT NULL)),
  CHECK (revoked_at IS NULL OR accepted_at IS NULL)
);
--> statement-breakpoint
CREATE INDEX security_organization_invitations_active_idx
  ON security_organization_invitations (organization_id, expires_at, accepted_at, revoked_at);
--> statement-breakpoint

CREATE TABLE security_organization_events (
  id TEXT PRIMARY KEY NOT NULL,
  organization_id TEXT NOT NULL REFERENCES security_organizations(id) ON DELETE RESTRICT,
  actor_account_id TEXT REFERENCES auth_users(id) ON DELETE SET NULL,
  event_type TEXT NOT NULL CHECK (length(event_type) BETWEEN 1 AND 80),
  detail_json TEXT NOT NULL DEFAULT '{}' CHECK (length(detail_json) BETWEEN 2 AND 4096),
  created_at INTEGER NOT NULL CHECK (created_at >= 0)
);
--> statement-breakpoint
CREATE INDEX security_organization_events_org_created_idx
  ON security_organization_events (organization_id, created_at);
--> statement-breakpoint
CREATE TRIGGER security_organization_events_no_update
BEFORE UPDATE ON security_organization_events
WHEN NEW.id != OLD.id OR NEW.organization_id != OLD.organization_id OR
     (NEW.actor_account_id IS NOT OLD.actor_account_id AND NEW.actor_account_id IS NOT NULL) OR
     NEW.event_type != OLD.event_type OR NEW.detail_json != OLD.detail_json OR NEW.created_at != OLD.created_at
BEGIN SELECT RAISE(ABORT, 'security organization events are immutable'); END;
--> statement-breakpoint
CREATE TRIGGER security_organization_events_no_delete
BEFORE DELETE ON security_organization_events
BEGIN SELECT RAISE(ABORT, 'security organization events are immutable'); END;
--> statement-breakpoint

WITH owners AS (
  SELECT owner_account_id AS account_id, MIN(created_at) AS created_at,
         MAX(updated_at) AS updated_at
  FROM security_projects GROUP BY owner_account_id
)
INSERT INTO security_organizations
  (id, name, kind, created_by_account_id, created_at, updated_at)
SELECT
  lower(hex(randomblob(16))),
  'Personal workspace', 'personal', account_id, created_at, updated_at
FROM owners;
--> statement-breakpoint
INSERT INTO security_organization_members
  (organization_id, account_id, role, joined_at)
SELECT id, created_by_account_id, 'owner', created_at
FROM security_organizations WHERE kind = 'personal';
--> statement-breakpoint
ALTER TABLE security_projects ADD COLUMN organization_id TEXT
  REFERENCES security_organizations(id) ON DELETE RESTRICT;
--> statement-breakpoint
UPDATE security_projects
SET organization_id = (
  SELECT id FROM security_organizations
  WHERE kind = 'personal'
    AND created_by_account_id = security_projects.owner_account_id
);
--> statement-breakpoint
CREATE INDEX security_projects_organization_created_idx
  ON security_projects (organization_id, created_at DESC);
--> statement-breakpoint
CREATE UNIQUE INDEX security_projects_org_idempotency_unique
  ON security_projects (organization_id, idempotency_key);
--> statement-breakpoint
CREATE TRIGGER security_projects_member_insert
BEFORE INSERT ON security_projects
WHEN NEW.organization_id IS NULL OR (NOT EXISTS (
  SELECT 1 FROM security_organization_members
  WHERE organization_id = NEW.organization_id AND account_id = NEW.owner_account_id
))
BEGIN SELECT RAISE(ABORT, 'project owner must be an organization member'); END;
--> statement-breakpoint
CREATE TRIGGER security_projects_member_update
BEFORE UPDATE OF organization_id, owner_account_id ON security_projects
WHEN NEW.organization_id IS NULL OR (NOT EXISTS (
  SELECT 1 FROM security_organization_members
  WHERE organization_id = NEW.organization_id AND account_id = NEW.owner_account_id
) AND NEW.owner_account_id NOT LIKE 'deleted:%')
BEGIN SELECT RAISE(ABORT, 'project owner must be an organization member'); END;

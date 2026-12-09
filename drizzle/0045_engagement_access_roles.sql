CREATE TABLE security_engagement_members (
  engagement_id TEXT NOT NULL REFERENCES security_engagements(id) ON DELETE CASCADE,
  account_id TEXT NOT NULL REFERENCES auth_users(id) ON DELETE CASCADE,
  role TEXT NOT NULL CHECK (role IN ('lead','contributor','viewer')),
  granted_by_account_id TEXT REFERENCES auth_users(id) ON DELETE SET NULL,
  granted_at INTEGER NOT NULL,
  PRIMARY KEY (engagement_id, account_id)
);
--> statement-breakpoint
CREATE INDEX security_engagement_members_account_role_idx
  ON security_engagement_members (account_id, role, engagement_id);
--> statement-breakpoint
INSERT INTO security_engagement_members (
  engagement_id, account_id, role, granted_by_account_id, granted_at
)
SELECT e.id, m.account_id,
  CASE WHEN m.account_id = e.created_by_account_id OR m.account_id = e.accepted_by_account_id
    THEN 'lead' ELSE 'contributor' END,
  e.created_by_account_id,
  e.created_at
FROM security_engagements e
JOIN security_projects p ON p.id = e.project_id
JOIN security_organization_members m ON m.organization_id = p.organization_id;

CREATE TABLE "agent_delegations" (
	"agent_id" text NOT NULL,
	"allowed_actions" jsonb DEFAULT '[]' NOT NULL,
	"anchors" jsonb DEFAULT '[]' NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"delegating_user_id" text NOT NULL,
	"expires_at" timestamp NOT NULL,
	"id" text PRIMARY KEY,
	"revoked_at" timestamp,
	"tenant_id" text NOT NULL,
	CONSTRAINT "agent_delegations_tenant_id_key" UNIQUE("tenant_id","id")
);
--> statement-breakpoint
CREATE TABLE "approvals" (
	"action" text NOT NULL,
	"agent_id" text NOT NULL,
	"approver_id" text NOT NULL,
	"consumed_at" timestamp,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"delegation_id" text NOT NULL,
	"digest" text NOT NULL,
	"expires_at" timestamp NOT NULL,
	"id" text PRIMARY KEY,
	"resource_id" text NOT NULL,
	"resource_type" text NOT NULL,
	"status" text DEFAULT 'pending' NOT NULL,
	"tenant_id" text NOT NULL,
	CONSTRAINT "approvals_tenant_id_key" UNIQUE("tenant_id","id"),
	CONSTRAINT "approvals_status" CHECK ("status" IN ('pending','consumed','revoked','expired'))
);
--> statement-breakpoint
CREATE TABLE "invites" (
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"email" text NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"id" text PRIMARY KEY,
	"invited_by" text NOT NULL,
	"revoked_at" timestamp with time zone,
	"role_key" text NOT NULL,
	"target_org_id" text NOT NULL,
	"tenant_id" text NOT NULL,
	"token_hash" text NOT NULL UNIQUE,
	"used_at" timestamp with time zone,
	CONSTRAINT "invites_tenant_id_key" UNIQUE("tenant_id","id"),
	CONSTRAINT "invites_role_key" CHECK ("role_key" <> '')
);
--> statement-breakpoint
CREATE TABLE "org_capabilities" (
	"capability" text NOT NULL,
	"id" text PRIMARY KEY,
	"org_id" text NOT NULL,
	"owner_org_id" text,
	"tenant_id" text NOT NULL,
	"valid_from" timestamp with time zone NOT NULL,
	"valid_to" timestamp with time zone,
	CONSTRAINT "org_capabilities_tenant_id_key" UNIQUE("tenant_id","id"),
	CONSTRAINT "org_capabilities_valid_range" CHECK ("valid_to" IS NULL OR "valid_to" > "valid_from")
);
--> statement-breakpoint
CREATE TABLE "org_change_events" (
	"actor_id" text NOT NULL,
	"applied_at" timestamp with time zone,
	"effective_at" timestamp with time zone NOT NULL,
	"id" text,
	"tenant_id" text,
	CONSTRAINT "org_change_events_pkey" PRIMARY KEY("tenant_id","id")
);
--> statement-breakpoint
CREATE TABLE "org_edges" (
	"change_event_id" text NOT NULL,
	"child_id" text,
	"hierarchy" text,
	"parent_id" text NOT NULL,
	"tenant_id" text,
	"valid_from" timestamp with time zone,
	"valid_to" timestamp with time zone,
	CONSTRAINT "org_edges_pkey" PRIMARY KEY("tenant_id","hierarchy","child_id","valid_from"),
	CONSTRAINT "org_edges_hierarchy" CHECK ("hierarchy" IN ('ledger','structure')),
	CONSTRAINT "org_edges_valid_range" CHECK ("valid_to" IS NULL OR "valid_to" > "valid_from")
);
--> statement-breakpoint
CREATE TABLE "org_kinds" (
	"base_kind" text NOT NULL,
	"id" text,
	"tenant_id" text,
	CONSTRAINT "org_kinds_pkey" PRIMARY KEY("tenant_id","id"),
	CONSTRAINT "org_kinds_id_format" CHECK ("id" ~ '^[a-z0-9]+$'),
	CONSTRAINT "org_kinds_base_kind" CHECK ("base_kind" IN ('board','committee','team','personal'))
);
--> statement-breakpoint
CREATE TABLE "org_paths" (
	"hierarchy" text,
	"org_id" text,
	"path" text NOT NULL,
	"tenant_id" text,
	CONSTRAINT "org_paths_pkey" PRIMARY KEY("tenant_id","hierarchy","org_id"),
	CONSTRAINT "org_paths_path_key" UNIQUE("tenant_id","hierarchy","path"),
	CONSTRAINT "org_paths_path_format" CHECK ("path" ~ '^[a-z0-9]+(.[a-z0-9]+)*$')
);
--> statement-breakpoint
ALTER TABLE "role_overrides" DROP CONSTRAINT "role_overrides_org_id_orgs_id_fkey";--> statement-breakpoint
ALTER TABLE "seats" DROP CONSTRAINT "seats_org_id_orgs_id_fkey";--> statement-breakpoint
ALTER TABLE "tasks" DROP CONSTRAINT "tasks_org_id_orgs_id_fkey";--> statement-breakpoint
ALTER TABLE "orgs" DROP CONSTRAINT "orgs_parent_id_orgs_id_fkey";--> statement-breakpoint
ALTER TABLE "orgs" DROP CONSTRAINT "orgs_path_key";--> statement-breakpoint
ALTER TABLE "orgs" DROP CONSTRAINT "orgs_path_format";--> statement-breakpoint
DROP INDEX "access_decisions_subject_idx";--> statement-breakpoint
DROP INDEX "orgs_parent_idx";--> statement-breakpoint
DROP INDEX "seats_user_idx";--> statement-breakpoint
DROP INDEX "seats_org_idx";--> statement-breakpoint
ALTER TABLE "access_decisions" ADD COLUMN "act_chain" jsonb DEFAULT '[]' NOT NULL;--> statement-breakpoint
ALTER TABLE "access_decisions" ADD COLUMN "actor_id" text NOT NULL;--> statement-breakpoint
ALTER TABLE "access_decisions" ADD COLUMN "after" jsonb;--> statement-breakpoint
ALTER TABLE "access_decisions" ADD COLUMN "approval_id" text;--> statement-breakpoint
ALTER TABLE "access_decisions" ADD COLUMN "before" jsonb;--> statement-breakpoint
ALTER TABLE "access_decisions" ADD COLUMN "tenant_id" text NOT NULL;--> statement-breakpoint
ALTER TABLE "orgs" ADD COLUMN "kind_id" text NOT NULL;--> statement-breakpoint
ALTER TABLE "orgs" ADD COLUMN "tenant_id" text;--> statement-breakpoint
ALTER TABLE "role_overrides" ADD COLUMN "tenant_id" text;--> statement-breakpoint
ALTER TABLE "seats" ADD COLUMN "tenant_id" text;--> statement-breakpoint
ALTER TABLE "tasks" ADD COLUMN "ledger_path" text NOT NULL;--> statement-breakpoint
ALTER TABLE "tasks" ADD COLUMN "tenant_id" text;--> statement-breakpoint
ALTER TABLE "orgs" DROP COLUMN "created_at";--> statement-breakpoint
ALTER TABLE "orgs" DROP COLUMN "kind";--> statement-breakpoint
ALTER TABLE "orgs" DROP COLUMN "parent_id";--> statement-breakpoint
ALTER TABLE "orgs" DROP COLUMN "path";--> statement-breakpoint
ALTER TABLE "tasks" DROP CONSTRAINT "tasks_pkey";--> statement-breakpoint
ALTER TABLE "tasks" ADD CONSTRAINT "tasks_pkey" PRIMARY KEY("tenant_id","id");--> statement-breakpoint
ALTER TABLE "role_overrides" DROP CONSTRAINT "role_overrides_pkey";--> statement-breakpoint
ALTER TABLE "role_overrides" ADD CONSTRAINT "role_overrides_pkey" PRIMARY KEY("tenant_id","org_id","role_key","action");--> statement-breakpoint
ALTER TABLE "orgs" DROP CONSTRAINT "orgs_pkey";--> statement-breakpoint
ALTER TABLE "orgs" ADD CONSTRAINT "orgs_pkey" PRIMARY KEY("tenant_id","id");--> statement-breakpoint
ALTER TABLE "seats" DROP CONSTRAINT "seats_pkey";--> statement-breakpoint
ALTER TABLE "seats" ADD CONSTRAINT "seats_pkey" PRIMARY KEY("tenant_id","id");--> statement-breakpoint
ALTER TABLE "orgs" ALTER COLUMN "ends_at" SET DATA TYPE timestamp with time zone USING "ends_at"::timestamp with time zone;--> statement-breakpoint
ALTER TABLE "access_decisions" ADD CONSTRAINT "access_decisions_tenant_id_key" UNIQUE("tenant_id","id");--> statement-breakpoint
ALTER TABLE "orgs" ADD CONSTRAINT "orgs_tenant_id_key" UNIQUE("tenant_id","id");--> statement-breakpoint
ALTER TABLE "seats" ADD CONSTRAINT "seats_tenant_id_key" UNIQUE("tenant_id","id");--> statement-breakpoint
ALTER TABLE "tasks" ADD CONSTRAINT "tasks_tenant_id_key" UNIQUE("tenant_id","id");--> statement-breakpoint
CREATE INDEX "access_decisions_tenant_subject_idx" ON "access_decisions" ("tenant_id","subject_id");--> statement-breakpoint
CREATE INDEX "access_decisions_tenant_action_idx" ON "access_decisions" ("tenant_id","action");--> statement-breakpoint
CREATE INDEX "agent_delegations_agent_idx" ON "agent_delegations" ("agent_id");--> statement-breakpoint
CREATE INDEX "agent_delegations_delegating_user_idx" ON "agent_delegations" ("delegating_user_id");--> statement-breakpoint
CREATE INDEX "approvals_agent_idx" ON "approvals" ("agent_id");--> statement-breakpoint
CREATE INDEX "approvals_approver_idx" ON "approvals" ("approver_id");--> statement-breakpoint
CREATE INDEX "invites_tenant_email_idx" ON "invites" ("tenant_id","email");--> statement-breakpoint
CREATE INDEX "org_capabilities_org_idx" ON "org_capabilities" ("tenant_id","org_id","capability");--> statement-breakpoint
CREATE INDEX "org_change_events_due_idx" ON "org_change_events" ("tenant_id","effective_at");--> statement-breakpoint
CREATE INDEX "org_change_events_applied_idx" ON "org_change_events" ("applied_at");--> statement-breakpoint
CREATE INDEX "org_edges_parent_idx" ON "org_edges" ("tenant_id","hierarchy","parent_id");--> statement-breakpoint
CREATE INDEX "org_paths_path_idx" ON "org_paths" ("tenant_id","hierarchy","path");--> statement-breakpoint
CREATE INDEX "orgs_tenant_idx" ON "orgs" ("tenant_id");--> statement-breakpoint
CREATE INDEX "role_overrides_tenant_org_idx" ON "role_overrides" ("tenant_id","org_id");--> statement-breakpoint
CREATE UNIQUE INDEX "seats_active_user_org_role_key" ON "seats" ("tenant_id","user_id","org_id","role_key") WHERE "valid_to" IS NULL;--> statement-breakpoint
CREATE INDEX "seats_tenant_user_idx" ON "seats" ("tenant_id","user_id");--> statement-breakpoint
CREATE INDEX "seats_tenant_org_idx" ON "seats" ("tenant_id","org_id");--> statement-breakpoint
CREATE INDEX "tasks_tenant_org_idx" ON "tasks" ("tenant_id","org_id");--> statement-breakpoint
CREATE INDEX "tasks_ledger_path_idx" ON "tasks" ("ledger_path");--> statement-breakpoint
CREATE INDEX "tasks_tenant_ledger_path_idx" ON "tasks" ("tenant_id","ledger_path");--> statement-breakpoint
ALTER TABLE "access_decisions" ADD CONSTRAINT "access_decisions_approval_fkey" FOREIGN KEY ("tenant_id","approval_id") REFERENCES "approvals"("tenant_id","id");--> statement-breakpoint
ALTER TABLE "agent_delegations" ADD CONSTRAINT "agent_delegations_delegating_user_id_user_id_fkey" FOREIGN KEY ("delegating_user_id") REFERENCES "user"("id");--> statement-breakpoint
ALTER TABLE "approvals" ADD CONSTRAINT "approvals_approver_id_user_id_fkey" FOREIGN KEY ("approver_id") REFERENCES "user"("id");--> statement-breakpoint
ALTER TABLE "approvals" ADD CONSTRAINT "approvals_delegation_fkey" FOREIGN KEY ("tenant_id","delegation_id") REFERENCES "agent_delegations"("tenant_id","id");--> statement-breakpoint
ALTER TABLE "invites" ADD CONSTRAINT "invites_invited_by_user_id_fkey" FOREIGN KEY ("invited_by") REFERENCES "user"("id");--> statement-breakpoint
ALTER TABLE "invites" ADD CONSTRAINT "invites_target_org_fkey" FOREIGN KEY ("tenant_id","target_org_id") REFERENCES "orgs"("tenant_id","id");--> statement-breakpoint
ALTER TABLE "org_capabilities" ADD CONSTRAINT "org_capabilities_org_fkey" FOREIGN KEY ("tenant_id","org_id") REFERENCES "orgs"("tenant_id","id");--> statement-breakpoint
ALTER TABLE "org_capabilities" ADD CONSTRAINT "org_capabilities_owner_org_fkey" FOREIGN KEY ("tenant_id","owner_org_id") REFERENCES "orgs"("tenant_id","id");--> statement-breakpoint
ALTER TABLE "org_edges" ADD CONSTRAINT "org_edges_parent_org_fkey" FOREIGN KEY ("tenant_id","parent_id") REFERENCES "orgs"("tenant_id","id");--> statement-breakpoint
ALTER TABLE "org_edges" ADD CONSTRAINT "org_edges_child_org_fkey" FOREIGN KEY ("tenant_id","child_id") REFERENCES "orgs"("tenant_id","id");--> statement-breakpoint
ALTER TABLE "org_paths" ADD CONSTRAINT "org_paths_org_fkey" FOREIGN KEY ("tenant_id","org_id") REFERENCES "orgs"("tenant_id","id");--> statement-breakpoint
ALTER TABLE "role_overrides" ADD CONSTRAINT "role_overrides_tenant_org_fkey" FOREIGN KEY ("tenant_id","org_id") REFERENCES "orgs"("tenant_id","id");--> statement-breakpoint
ALTER TABLE "seats" ADD CONSTRAINT "seats_tenant_org_fkey" FOREIGN KEY ("tenant_id","org_id") REFERENCES "orgs"("tenant_id","id");--> statement-breakpoint
ALTER TABLE "tasks" ADD CONSTRAINT "tasks_tenant_org_fkey" FOREIGN KEY ("tenant_id","org_id") REFERENCES "orgs"("tenant_id","id");--> statement-breakpoint
ALTER TABLE "seats" ADD CONSTRAINT "seats_valid_range" CHECK ("valid_to" IS NULL OR "valid_to" > "valid_from");--> statement-breakpoint
ALTER TABLE "role_overrides" DROP CONSTRAINT "role_overrides_scope", ADD CONSTRAINT "role_overrides_scope" CHECK ("scope" IN ('self','own_org','subtree','tree'));--> statement-breakpoint
ALTER TABLE "role_overrides" DROP CONSTRAINT "role_overrides_locked", ADD CONSTRAINT "role_overrides_locked" CHECK ("action" NOT IN ('org.create','org.move','org.kind.create','org.invite','org.role.edit','delegation.create') AND "action" NOT LIKE 'org.seat.%');
--> statement-breakpoint
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='ns_app') THEN
    CREATE ROLE ns_app LOGIN PASSWORD 'apppass' NOSUPERUSER NOBYPASSRLS;
  ELSE
    ALTER ROLE ns_app LOGIN PASSWORD 'apppass' NOSUPERUSER NOBYPASSRLS;
  END IF;
END $$;
--> statement-breakpoint
GRANT ALL ON ALL TABLES IN SCHEMA public TO ns_app;
--> statement-breakpoint
GRANT ALL ON ALL SEQUENCES IN SCHEMA public TO ns_app;
--> statement-breakpoint
ALTER TABLE orgs ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE orgs FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE seats ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE seats FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE role_overrides ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE role_overrides FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE tasks ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE tasks FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE access_decisions ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE access_decisions FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE invites ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE invites FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE org_paths ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE org_paths FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE org_edges ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE org_edges FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE org_kinds ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE org_kinds FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE org_capabilities ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE org_capabilities FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE org_change_events ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE org_change_events FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE agent_delegations ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE agent_delegations FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE approvals ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE approvals FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
DROP POLICY IF EXISTS orgs_tenant_isolation ON orgs;
--> statement-breakpoint
CREATE POLICY orgs_tenant_isolation ON orgs USING (tenant_id = nullif(current_setting('app.tenant_id', true), '')) WITH CHECK (tenant_id = nullif(current_setting('app.tenant_id', true), ''));
--> statement-breakpoint
DROP POLICY IF EXISTS seats_tenant_isolation ON seats;
--> statement-breakpoint
CREATE POLICY seats_tenant_isolation ON seats USING (tenant_id = nullif(current_setting('app.tenant_id', true), '')) WITH CHECK (tenant_id = nullif(current_setting('app.tenant_id', true), ''));
--> statement-breakpoint
DROP POLICY IF EXISTS role_overrides_tenant_isolation ON role_overrides;
--> statement-breakpoint
CREATE POLICY role_overrides_tenant_isolation ON role_overrides USING (tenant_id = nullif(current_setting('app.tenant_id', true), '')) WITH CHECK (tenant_id = nullif(current_setting('app.tenant_id', true), ''));
--> statement-breakpoint
DROP POLICY IF EXISTS tasks_tenant_isolation ON tasks;
--> statement-breakpoint
CREATE POLICY tasks_tenant_isolation ON tasks USING (tenant_id = nullif(current_setting('app.tenant_id', true), '')) WITH CHECK (tenant_id = nullif(current_setting('app.tenant_id', true), ''));
--> statement-breakpoint
DROP POLICY IF EXISTS access_decisions_tenant_isolation ON access_decisions;
--> statement-breakpoint
CREATE POLICY access_decisions_tenant_isolation ON access_decisions USING (tenant_id = nullif(current_setting('app.tenant_id', true), '')) WITH CHECK (tenant_id = nullif(current_setting('app.tenant_id', true), ''));
--> statement-breakpoint
DROP POLICY IF EXISTS invites_tenant_isolation ON invites;
--> statement-breakpoint
CREATE POLICY invites_tenant_isolation ON invites USING (tenant_id = nullif(current_setting('app.tenant_id', true), '')) WITH CHECK (tenant_id = nullif(current_setting('app.tenant_id', true), ''));
--> statement-breakpoint
DROP POLICY IF EXISTS org_paths_tenant_isolation ON org_paths;
--> statement-breakpoint
CREATE POLICY org_paths_tenant_isolation ON org_paths USING (tenant_id = nullif(current_setting('app.tenant_id', true), '')) WITH CHECK (tenant_id = nullif(current_setting('app.tenant_id', true), ''));
--> statement-breakpoint
DROP POLICY IF EXISTS org_edges_tenant_isolation ON org_edges;
--> statement-breakpoint
CREATE POLICY org_edges_tenant_isolation ON org_edges USING (tenant_id = nullif(current_setting('app.tenant_id', true), '')) WITH CHECK (tenant_id = nullif(current_setting('app.tenant_id', true), ''));
--> statement-breakpoint
DROP POLICY IF EXISTS org_kinds_tenant_isolation ON org_kinds;
--> statement-breakpoint
CREATE POLICY org_kinds_tenant_isolation ON org_kinds USING (tenant_id = nullif(current_setting('app.tenant_id', true), '')) WITH CHECK (tenant_id = nullif(current_setting('app.tenant_id', true), ''));
--> statement-breakpoint
DROP POLICY IF EXISTS org_capabilities_tenant_isolation ON org_capabilities;
--> statement-breakpoint
CREATE POLICY org_capabilities_tenant_isolation ON org_capabilities USING (tenant_id = nullif(current_setting('app.tenant_id', true), '')) WITH CHECK (tenant_id = nullif(current_setting('app.tenant_id', true), ''));
--> statement-breakpoint
DROP POLICY IF EXISTS org_change_events_tenant_isolation ON org_change_events;
--> statement-breakpoint
CREATE POLICY org_change_events_tenant_isolation ON org_change_events USING (tenant_id = nullif(current_setting('app.tenant_id', true), '')) WITH CHECK (tenant_id = nullif(current_setting('app.tenant_id', true), ''));
--> statement-breakpoint
DROP POLICY IF EXISTS agent_delegations_tenant_isolation ON agent_delegations;
--> statement-breakpoint
CREATE POLICY agent_delegations_tenant_isolation ON agent_delegations USING (tenant_id = nullif(current_setting('app.tenant_id', true), '')) WITH CHECK (tenant_id = nullif(current_setting('app.tenant_id', true), ''));
--> statement-breakpoint
DROP POLICY IF EXISTS approvals_tenant_isolation ON approvals;
--> statement-breakpoint
CREATE POLICY approvals_tenant_isolation ON approvals USING (tenant_id = nullif(current_setting('app.tenant_id', true), '')) WITH CHECK (tenant_id = nullif(current_setting('app.tenant_id', true), ''));
--> statement-breakpoint
CREATE OR REPLACE FUNCTION invite_by_token(p_token_hash text) RETURNS TABLE(id text, tenant_id text, org_id text, role_key text, inviter_user_id text, email text, expires_at timestamptz, used_at timestamptz, revoked_at timestamptz) AS $func$
  SELECT i.id, i.tenant_id, i.target_org_id, i.role_key, i.invited_by, i.email, i.expires_at, i.used_at, i.revoked_at FROM invites i WHERE i.token_hash = p_token_hash
$func$ LANGUAGE sql SECURITY DEFINER SET search_path = public;
--> statement-breakpoint
REVOKE ALL ON FUNCTION invite_by_token(text) FROM PUBLIC;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION invite_by_token(text) TO ns_app;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION tenant_members_by_user(p_user_id text) RETURNS TABLE(tenant_id text, org_id text, role_key text) AS $func$
  SELECT s.tenant_id, s.org_id, s.role_key FROM seats s WHERE s.user_id = p_user_id AND s.valid_to IS NULL ORDER BY s.tenant_id, s.org_id
$func$ LANGUAGE sql SECURITY DEFINER SET search_path = public;
--> statement-breakpoint
REVOKE ALL ON FUNCTION tenant_members_by_user(text) FROM PUBLIC;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION tenant_members_by_user(text) TO ns_app;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION list_due_reorg_tenants() RETURNS TABLE(tenant_id text) AS $func$
  SELECT DISTINCT e.tenant_id FROM org_change_events e WHERE e.effective_at <= now() AND e.applied_at IS NULL
$func$ LANGUAGE sql SECURITY DEFINER SET search_path = public;
--> statement-breakpoint
REVOKE ALL ON FUNCTION list_due_reorg_tenants() FROM PUBLIC;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION list_due_reorg_tenants() TO ns_app;

CREATE TABLE "agents" (
	"tenant_id" text,
	"id" text,
	"owner_user_id" text NOT NULL,
	"name" text NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"disabled_at" timestamp,
	CONSTRAINT "agents_pkey" PRIMARY KEY("tenant_id","id"),
	CONSTRAINT "agents_id_prefix" CHECK ("id" LIKE 'agt\_%' ESCAPE '\')
);
--> statement-breakpoint
ALTER TABLE "agent_delegations" ADD CONSTRAINT "agent_delegations_agent_fkey" FOREIGN KEY ("tenant_id","agent_id") REFERENCES "agents"("tenant_id","id");--> statement-breakpoint
ALTER TABLE "agents" ADD CONSTRAINT "agents_owner_user_id_user_id_fkey" FOREIGN KEY ("owner_user_id") REFERENCES "user"("id");--> statement-breakpoint
ALTER TABLE "user" ADD CONSTRAINT "user_id_not_agent" CHECK ("id" NOT LIKE 'agt\_%' ESCAPE '\');
--> statement-breakpoint
GRANT ALL ON TABLE "agents" TO ns_app;
--> statement-breakpoint
ALTER TABLE "agents" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "agents" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
DROP POLICY IF EXISTS agents_tenant_isolation ON agents;
--> statement-breakpoint
CREATE POLICY agents_tenant_isolation ON agents USING (tenant_id = nullif(current_setting('app.tenant_id', true), '')) WITH CHECK (tenant_id = nullif(current_setting('app.tenant_id', true), ''));
--> statement-breakpoint
CREATE OR REPLACE FUNCTION tenant_members_by_user(p_user_id text) RETURNS TABLE(tenant_id text, org_id text, role_key text) AS $func$
  SELECT s.tenant_id, s.org_id, s.role_key FROM seats s WHERE s.user_id = p_user_id AND s.valid_to IS NULL UNION ALL SELECT a.tenant_id, NULL::text AS org_id, NULL::text AS role_key FROM agents a WHERE a.id = p_user_id AND a.disabled_at IS NULL ORDER BY 1, 2
$func$ LANGUAGE sql SECURITY DEFINER SET search_path = public;
--> statement-breakpoint
REVOKE ALL ON FUNCTION tenant_members_by_user(text) FROM PUBLIC;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION tenant_members_by_user(text) TO ns_app;
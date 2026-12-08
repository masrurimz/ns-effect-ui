CREATE TABLE "agent_credentials" (
	"agent_id" text NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"disabled_at" timestamp,
	"id" text PRIMARY KEY,
	"tenant_id" text NOT NULL,
	"token_hash" text NOT NULL UNIQUE
);
--> statement-breakpoint
CREATE INDEX "agent_credentials_agent_idx" ON "agent_credentials" ("tenant_id","agent_id");--> statement-breakpoint
ALTER TABLE "agent_credentials" ADD CONSTRAINT "agent_credentials_agent_fkey" FOREIGN KEY ("tenant_id","agent_id") REFERENCES "agents"("tenant_id","id");
--> statement-breakpoint
GRANT ALL ON TABLE "agent_credentials" TO ns_app;
--> statement-breakpoint
ALTER TABLE "agent_credentials" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "agent_credentials" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
DROP POLICY IF EXISTS agent_credentials_tenant_isolation ON agent_credentials;
--> statement-breakpoint
CREATE POLICY agent_credentials_tenant_isolation ON agent_credentials USING (tenant_id = nullif(current_setting('app.tenant_id', true), '')) WITH CHECK (tenant_id = nullif(current_setting('app.tenant_id', true), ''));
--> statement-breakpoint
CREATE OR REPLACE FUNCTION agent_credential_by_token_hash(p_token_hash text) RETURNS TABLE(tenant_id text, agent_id text, owner_user_id text, credential_active boolean) AS $$
  SELECT ac.tenant_id, ac.agent_id, a.owner_user_id, ac.disabled_at IS NULL AND a.disabled_at IS NULL FROM agent_credentials ac JOIN agents a ON a.tenant_id = ac.tenant_id AND a.id = ac.agent_id WHERE ac.token_hash = p_token_hash
$$ LANGUAGE sql SECURITY DEFINER SET search_path = public;
--> statement-breakpoint
REVOKE ALL ON FUNCTION agent_credential_by_token_hash(text) FROM PUBLIC;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION agent_credential_by_token_hash(text) TO ns_app;
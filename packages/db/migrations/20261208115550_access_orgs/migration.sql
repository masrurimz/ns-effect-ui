CREATE TABLE IF NOT EXISTS "orgs" (
	"created_at" timestamp DEFAULT now() NOT NULL,
	"ends_at" timestamp,
	"id" text PRIMARY KEY,
	"kind" text,
	"name" text,
	"parent_id" text,
	"path" text COLLATE "C" NOT NULL UNIQUE,
	CONSTRAINT "orgs_id_format" CHECK ("id" ~ '^[a-z0-9]+$'),
	CONSTRAINT "orgs_path_format" CHECK ("path" ~ '^[a-z0-9]+(.[a-z0-9]+)*$')
);--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "seats" (
	"created_at" timestamp DEFAULT now() NOT NULL,
	"id" text PRIMARY KEY,
	"org_id" text NOT NULL,
	"role_key" text NOT NULL,
	"user_id" text NOT NULL,
	"valid_from" timestamp DEFAULT now() NOT NULL,
	"valid_to" timestamp
);--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "role_overrides" (
	"action" text,
	"org_id" text,
	"role_key" text,
	"scope" text NOT NULL,
	CONSTRAINT "role_overrides_pkey" PRIMARY KEY("org_id","role_key","action"),
	CONSTRAINT "role_overrides_scope" CHECK ("scope" IN ('self','own_org','subtree')),
	CONSTRAINT "role_overrides_role" CHECK ("role_key" <> ''),
	CONSTRAINT "role_overrides_locked" CHECK ("action" NOT IN ('org.create','org.role.edit','org.seat.assign_chair','org.seat.assign_member','org.seat.assign_officer','org.seat.remove'))
);--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "access_decisions" (
	"action" text NOT NULL,
	"at" timestamp DEFAULT now() NOT NULL,
	"decision" text NOT NULL,
	"id" text PRIMARY KEY,
	"reasons" jsonb DEFAULT '[]' NOT NULL,
	"resource_id" text,
	"resource_type" text,
	"subject_id" text NOT NULL,
	CONSTRAINT "access_decisions_decision" CHECK ("decision" IN ('allow','deny'))
);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "access_decisions_subject_idx" ON "access_decisions" ("subject_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "orgs_parent_idx" ON "orgs" ("parent_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "seats_user_idx" ON "seats" ("user_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "seats_org_idx" ON "seats" ("org_id");--> statement-breakpoint
DO $$
BEGIN
	IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'orgs_parent_id_orgs_id_fkey') THEN
		ALTER TABLE "orgs" ADD CONSTRAINT "orgs_parent_id_orgs_id_fkey" FOREIGN KEY ("parent_id") REFERENCES "orgs"("id");
	END IF;
	IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'role_overrides_org_id_orgs_id_fkey') THEN
		ALTER TABLE "role_overrides" ADD CONSTRAINT "role_overrides_org_id_orgs_id_fkey" FOREIGN KEY ("org_id") REFERENCES "orgs"("id");
	END IF;
	IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'seats_org_id_orgs_id_fkey') THEN
		ALTER TABLE "seats" ADD CONSTRAINT "seats_org_id_orgs_id_fkey" FOREIGN KEY ("org_id") REFERENCES "orgs"("id");
	END IF;
	IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'seats_user_id_user_id_fkey') THEN
		ALTER TABLE "seats" ADD CONSTRAINT "seats_user_id_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "user"("id");
	END IF;
END $$;--> statement-breakpoint
ALTER TABLE "tasks" ADD COLUMN IF NOT EXISTS "org_id" text;--> statement-breakpoint
INSERT INTO "orgs" ("id", "path", "kind", "name")
SELECT regexp_replace(lower('p' || "id"), '[^a-z0-9]+', '', 'g'), regexp_replace(lower('p' || "id"), '[^a-z0-9]+', '', 'g'), 'personal', "name"
FROM "user"
ON CONFLICT ("id") DO NOTHING;--> statement-breakpoint
INSERT INTO "seats" ("id", "user_id", "org_id", "role_key")
SELECT 'seat-' || regexp_replace(lower('p' || "user"."id"), '[^a-z0-9]+', '', 'g'), "user"."id", regexp_replace(lower('p' || "user"."id"), '[^a-z0-9]+', '', 'g'), 'chair'
FROM "user"
ON CONFLICT ("id") DO NOTHING;--> statement-breakpoint
UPDATE "tasks" SET "org_id" = regexp_replace(lower('p' || "owner_id"), '[^a-z0-9]+', '', 'g')
WHERE "org_id" IS NULL;--> statement-breakpoint
ALTER TABLE "tasks" ALTER COLUMN "org_id" SET NOT NULL;--> statement-breakpoint
DO $$
BEGIN
	IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'tasks_org_id_orgs_id_fkey') THEN
		ALTER TABLE "tasks" ADD CONSTRAINT "tasks_org_id_orgs_id_fkey" FOREIGN KEY ("org_id") REFERENCES "orgs"("id");
	END IF;
END $$;

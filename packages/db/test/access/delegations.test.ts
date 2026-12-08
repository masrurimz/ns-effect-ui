import { expect, layer } from "@effect/vitest";
import { agentSubject } from "@ns-effect-ui/domain";
import { ConfigProvider, Effect } from "effect";

import { AccessRepo } from "../../src/access/access-repo.ts";
import { agentDelegations } from "../../src/access/schema.ts";
import { user } from "../../src/auth/schema.ts";
import { Database } from "../../src/database.ts";
import { TestPostgres } from "../support/postgres.ts";

const Tenant = "tenant";

const OtherTenant = "other";

const ActiveAgent = "active-agent";

const InactiveAgent = "inactive-agent";

const ActiveUser = "active-user";

const InactiveUser = "inactive-user";

const activeDelegation = {
  agentId: ActiveAgent,
  allowedActions: ["task.read"],
  anchors: [],
  createdAt: new Date("2025-01-01T00:00:00Z"),
  delegatingUserId: ActiveUser,
  expiresAt: new Date("2100-01-01T00:00:00Z"),
  id: "delegation-active",
  revokedAt: null,
  tenantId: Tenant,
};

const revokedDelegation = {
  agentId: ActiveAgent,
  allowedActions: ["task.toggle"],
  anchors: [],
  createdAt: new Date("2025-01-01T00:00:00Z"),
  delegatingUserId: ActiveUser,
  expiresAt: new Date("2100-01-01T00:00:00Z"),
  id: "delegation-revoked",
  revokedAt: new Date("2025-01-02T00:00:00Z"),
  tenantId: Tenant,
};

const expiredDelegation = {
  agentId: ActiveAgent,
  allowedActions: ["task.delete"],
  anchors: [],
  createdAt: new Date("2025-01-01T00:00:00Z"),
  delegatingUserId: ActiveUser,
  expiresAt: new Date("2000-01-01T00:00:00Z"),
  id: "delegation-expired",
  revokedAt: null,
  tenantId: Tenant,
};

const inactiveRevokedDelegation = {
  agentId: InactiveAgent,
  allowedActions: ["task.read"],
  anchors: [],
  createdAt: new Date("2025-01-01T00:00:00Z"),
  delegatingUserId: InactiveUser,
  expiresAt: new Date("2100-01-01T00:00:00Z"),
  id: "delegation-inactive-revoked",
  revokedAt: new Date("2025-01-02T00:00:00Z"),
  tenantId: Tenant,
};

const inactiveExpiredDelegation = {
  agentId: InactiveAgent,
  allowedActions: ["task.toggle"],
  anchors: [],
  createdAt: new Date("2025-01-01T00:00:00Z"),
  delegatingUserId: InactiveUser,
  expiresAt: new Date("2000-01-01T00:00:00Z"),
  id: "delegation-inactive-expired",
  revokedAt: null,
  tenantId: Tenant,
};

const otherTenantDelegation = {
  agentId: ActiveAgent,
  allowedActions: ["task.delete"],
  anchors: [],
  createdAt: new Date("2025-01-01T00:00:00Z"),
  delegatingUserId: ActiveUser,
  expiresAt: new Date("2200-01-01T00:00:00Z"),
  id: "delegation-other-tenant",
  revokedAt: null,
  tenantId: OtherTenant,
};

layer(TestPostgres.layer, {
  excludeTestServices: true,
  timeout: "120 seconds",
})("delegations", (it) => {
  it.effect(
    "tenant queries return only active delegations and hide inactive subjects",
    () =>
      Effect.gen(function* delegationQueries() {
        const url = yield* (yield* TestPostgres).database;
        const provider = ConfigProvider.fromEnv({ env: { DATABASE_URL: url } });

        yield* Effect.gen(function* check() {
          const db = yield* Database;
          const repo = yield* AccessRepo;

          yield* db.insert(user).values([
            {
              email: `${ActiveUser}@example.com`,
              id: ActiveUser,
              name: ActiveUser,
            },
            {
              email: `${InactiveUser}@example.com`,
              id: InactiveUser,
              name: InactiveUser,
            },
          ]);

          yield* db.withTenant(
            Tenant,
            Effect.gen(function* seedTenant() {
              yield* db
                .insert(agentDelegations)
                .values([
                  activeDelegation,
                  revokedDelegation,
                  expiredDelegation,
                  inactiveRevokedDelegation,
                  inactiveExpiredDelegation,
                ]);
            })
          );

          yield* db.withTenant(
            OtherTenant,
            db.insert(agentDelegations).values(otherTenantDelegation)
          );

          yield* db.withTenant(
            Tenant,
            Effect.gen(function* loadTenant() {
              const delegations = yield* repo.loadDelegations(ActiveAgent);

              expect(delegations).toHaveLength(1);
              expect(delegations[0]?.allowedActions).toEqual(["task.read"]);

              const searched = yield* repo.searchDelegations(ActiveUser);

              expect(searched).toHaveLength(1);
              expect(searched[0]?.allowedActions).toEqual(["task.read"]);

              expect(yield* repo.loadDelegations(InactiveAgent)).toEqual([]);
              expect(yield* repo.searchDelegations(InactiveUser)).toEqual([]);

              const subjects = yield* repo.loadSubjects([
                ActiveAgent,
                InactiveAgent,
              ]);

              expect(subjects).toEqual([agentSubject(ActiveAgent, ActiveUser)]);
            })
          );
        }).pipe(
          Effect.provide(AccessRepo.layer),
          Effect.provide(Database.layer),
          Effect.provideService(ConfigProvider.ConfigProvider, provider)
        );
      })
  );
});

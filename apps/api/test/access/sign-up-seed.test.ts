import { expect, layer } from "@effect/vitest";
import { Database, orgs, seats } from "@ns-effect-ui/db";
import { eq } from "drizzle-orm";
import { ConfigProvider, Effect } from "effect";

import { TestApi, TestApiLive, signUp } from "../support/test-api.ts";

layer(TestApiLive, { excludeTestServices: true, timeout: "120 seconds" })(
  "sign-up seeding",
  (it) => {
    it.effect("gives a new user a personal root org with a chair seat", () =>
      Effect.gen(function* signUpSeeds() {
        const api = yield* TestApi;

        const { userId } = yield* signUp("seed@example.com");

        const provider = ConfigProvider.fromEnv({
          env: { DATABASE_URL: api.databaseUrl },
        });

        const rows = yield* Effect.gen(function* readSeats() {
          const db = yield* Database;

          return yield* db
            .select({
              kind: orgs.kind,
              orgId: orgs.id,
              orgPath: orgs.path,
              role: seats.roleKey,
            })
            .from(seats)
            .innerJoin(orgs, eq(seats.orgId, orgs.id))
            .where(eq(seats.userId, userId));
        }).pipe(
          Effect.provide(Database.layer),
          Effect.provideService(ConfigProvider.ConfigProvider, provider)
        );

        expect(
          rows.map((row) => ({
            kind: row.kind,
            role: row.role,
            root: row.orgPath === row.orgId,
          }))
        ).toEqual([{ kind: "personal", role: "chair", root: true }]);
      })
    );
  }
);

import { PgClient } from "@effect/sql-pg";
import { expect, layer } from "@effect/vitest";
import { user } from "@ns-effect-ui/db";
import { TestPostgres } from "@ns-effect-ui/db/testing";
import { eq } from "drizzle-orm";
import { Effect, Layer, Redacted } from "effect";

import { AuthDb, AuthDbLive } from "../../src/auth/auth-db.ts";

const AuthDbTestLive = Layer.unwrap(
  Effect.gen(function* buildTestDb() {
    const databaseUrl = yield* (yield* TestPostgres).database;
    const pgLayer = PgClient.layer({ url: Redacted.make(databaseUrl) });

    return Layer.provide(AuthDbLive, pgLayer);
  })
).pipe(Layer.provide(TestPostgres.layer));

layer(AuthDbTestLive, { excludeTestServices: true, timeout: "120 seconds" })(
  "auth database transactions",
  (it) => {
    it.effect("rolls back an inserted row when the transaction throws", () =>
      Effect.gen(function* rollback() {
        const { db } = yield* AuthDb;

        const attempt = db.transaction((tx) =>
          tx
            .insert(user)
            .values({
              email: "rollback@example.com",
              id: "rollback",
              name: "Rollback",
            })
            .then(() => {
              throw new Error("rollback");
            })
        );

        yield* Effect.promise(() =>
          expect(attempt).rejects.toThrow("rollback")
        );

        const rows = yield* Effect.promise(() =>
          db.select().from(user).where(eq(user.id, "rollback"))
        );

        expect(rows).toEqual([]);
      })
    );

    it.effect("commits an inserted row", () =>
      Effect.gen(function* commit() {
        const { db } = yield* AuthDb;

        yield* Effect.promise(() =>
          db.transaction((tx) =>
            tx.insert(user).values({
              email: "commit@example.com",
              id: "commit",
              name: "Commit",
            })
          )
        );

        const rows = yield* Effect.promise(() =>
          db.select().from(user).where(eq(user.id, "commit"))
        );

        expect(rows).toHaveLength(1);
      })
    );

    it.effect("keeps concurrent transactions isolated", () =>
      Effect.gen(function* concurrent() {
        const { db } = yield* AuthDb;

        const rollback = db.transaction((tx) =>
          tx
            .insert(user)
            .values({
              email: "rollback-concurrent@example.com",
              id: "rollback-concurrent",
              name: "Rollback Concurrent",
            })
            .then(() => {
              throw new Error("rollback concurrent");
            })
        );

        const commit = db.transaction((tx) =>
          tx.insert(user).values({
            email: "commit-concurrent@example.com",
            id: "commit-concurrent",
            name: "Commit Concurrent",
          })
        );

        const [rollbackResult, commitResult] = yield* Effect.promise(() =>
          Promise.allSettled([rollback, commit])
        );

        expect(rollbackResult.status).toBe("rejected");
        expect(commitResult.status).toBe("fulfilled");

        const rollbackRows = yield* Effect.promise(() =>
          db.select().from(user).where(eq(user.id, "rollback-concurrent"))
        );

        const commitRows = yield* Effect.promise(() =>
          db.select().from(user).where(eq(user.id, "commit-concurrent"))
        );

        expect(rollbackRows).toEqual([]);
        expect(commitRows).toHaveLength(1);
      })
    );
  }
);

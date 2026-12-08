import { PgClient } from "@effect/sql-pg";
import type { EmptyRelations } from "drizzle-orm";
import { PgDialect } from "drizzle-orm/pg-core";
import { PgRemoteDatabase } from "drizzle-orm/pg-proxy";
import { Context, Effect, Layer, ManagedRuntime } from "effect";

import { createSession } from "./auth-session.ts";
import type { Run } from "./auth-transaction.ts";

export class AuthDb extends Context.Service<
  AuthDb,
  { readonly db: PgRemoteDatabase }
>()("@ns-effect-ui/api/AuthDb") {}

export const createTransactionalDb = (
  client: PgClient.PgClient,
  run: Run
): PgRemoteDatabase => {
  const dialect = new PgDialect();
  const relations: EmptyRelations = {};

  return new PgRemoteDatabase(
    dialect,
    createSession(client, dialect, relations, run, 0),
    relations
  );
};

export const AuthDbLive = Layer.unwrap(
  Effect.gen(function* buildAuthDb() {
    const pgClient = yield* PgClient.PgClient;

    const runtime = yield* Effect.acquireRelease(
      Effect.sync(() =>
        ManagedRuntime.make(Layer.succeed(PgClient.PgClient, pgClient))
      ),
      (opened) => Effect.promise(() => opened.dispose())
    );

    const db = createTransactionalDb(pgClient, (effect) =>
      runtime.runPromise(effect)
    );

    return Layer.succeed(AuthDb, { db });
  })
);

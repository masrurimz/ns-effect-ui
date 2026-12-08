import { CurrentUserProvider } from "@ns-effect-ui/contracts";
import { account, session, user, verification } from "@ns-effect-ui/db";
import { RoleSchema, Unauthorized } from "@ns-effect-ui/domain";
import type { Subject } from "@ns-effect-ui/domain";
import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { admin } from "better-auth/plugins/admin";
import { bearer } from "better-auth/plugins/bearer";
import { drizzle } from "drizzle-orm/node-postgres";
import { Effect, Layer, Option, Schema } from "effect";
import type { Pool } from "pg";

export const makeAuth = (config: {
  readonly pool: Pool;
  readonly secret: string;
  readonly baseURL: string;
  readonly trustedOrigins: readonly string[];
}) => {
  const schema = { account, session, user, verification };
  const db = drizzle({ client: config.pool, schema });

  return betterAuth({
    baseURL: config.baseURL,
    database: drizzleAdapter(db, { provider: "pg", schema }),
    emailAndPassword: { enabled: true },
    plugins: [
      admin({ adminRoles: ["admin"], defaultRole: "viewer" }),
      bearer(),
    ],
    secret: config.secret,
    trustedOrigins: [...config.trustedOrigins],
  });
};

export type Auth = ReturnType<typeof makeAuth>;

export const CurrentUserProviderLive = (auth: Auth) =>
  Layer.succeed(
    CurrentUserProvider,
    CurrentUserProvider.of({
      get: (headers) =>
        Effect.gen(function* getCurrentUser() {
          const requestHeaders = new Headers(Object.entries(headers));

          const result = yield* Effect.tryPromise({
            catch: () => new Unauthorized({ message: "Unauthorized" }),
            try: () => auth.api.getSession({ headers: requestHeaders }),
          });

          const sessionUser = result?.user;

          if (!sessionUser) {
            return yield* new Unauthorized({ message: "Unauthorized" });
          }

          const role = Option.getOrElse(
            Schema.decodeUnknownOption(RoleSchema)(sessionUser.role),
            () => "viewer" as const
          );

          const subject: Subject = {
            id: sessionUser.id,
            name: sessionUser.name,
            role,
          };

          return subject;
        }),
    })
  );

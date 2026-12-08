import { CurrentUserProvider } from "@ns-effect-ui/contracts";
import {
  account,
  orgs,
  seats,
  session,
  user,
  verification,
} from "@ns-effect-ui/db";
import {
  AuthBackendError,
  RoleSchema,
  Unauthorized,
} from "@ns-effect-ui/domain";
import type { Subject } from "@ns-effect-ui/domain";
import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { bearer } from "better-auth/plugins/bearer";
import type { PgRemoteDatabase } from "drizzle-orm/pg-proxy";
import { Config, Context, Effect, Layer, Redacted, Schema } from "effect";

const personalOrgOf = (userId: string) =>
  `p${userId.toLowerCase().replaceAll(/[^a-z0-9]/gu, "")}`;

export const seedPersonalOrg = (
  db: PgRemoteDatabase,
  userId: string,
  name: string
) =>
  Effect.gen(function* seedPersonalOrgEffect() {
    const orgId = personalOrgOf(userId);
    yield* Effect.tryPromise({
      catch: (cause) => new AuthBackendError({ cause }),
      try: () =>
        db
          .insert(orgs)
          .values({
            id: orgId,
            kind: "personal",
            name: name === "" ? "Personal" : name,
            path: orgId,
          })
          .onConflictDoNothing(),
    });
    yield* Effect.tryPromise({
      catch: (cause) => new AuthBackendError({ cause }),
      try: () =>
        db
          .insert(seats)
          .values({
            id: `seat-${orgId}`,
            orgId,
            roleKey: "chair",
            userId,
          })
          .onConflictDoNothing(),
    });
  });

export const makeAuth = (config: {
  readonly db: PgRemoteDatabase;
  readonly secret: string;
  readonly baseURL: string;
  readonly trustedOrigins: readonly string[];
}) => {
  const schema = { account, session, user, verification };

  return betterAuth({
    baseURL: config.baseURL,
    database: drizzleAdapter(config.db, {
      provider: "pg",
      schema,
      transaction: true,
    }),
    databaseHooks: {
      user: {
        create: {
          after: (createdUser) =>
            Effect.runPromise(
              seedPersonalOrg(config.db, createdUser.id, createdUser.name)
            ),
        },
      },
    },
    emailAndPassword: { enabled: true },
    plugins: [bearer()],
    secret: config.secret,
    trustedOrigins: [...config.trustedOrigins],
    user: {
      additionalFields: {
        role: {
          defaultValue: "viewer",
          input: false,
          required: false,
          type: "string",
        },
      },
    },
  });
};

export type Auth = ReturnType<typeof makeAuth>;

export class BetterAuth extends Context.Service<
  BetterAuth,
  { readonly auth: Auth }
>()("auth/BetterAuth") {
  static readonly layer = (db: PgRemoteDatabase) =>
    Layer.effect(
      BetterAuth,
      Effect.gen(function* makeBetterAuth() {
        const secret = yield* Config.Redacted("BETTER_AUTH_SECRET");
        const baseURL = yield* Config.URL("BETTER_AUTH_URL");

        const trustedOrigins = yield* Config.String(
          "BETTER_AUTH_TRUSTED_ORIGINS"
        ).pipe(
          Config.withDefault(""),
          Config.map((value) =>
            value
              .split(",")
              .map((origin) => origin.trim())
              .filter((origin) => origin.length > 0)
          )
        );

        return BetterAuth.of({
          auth: makeAuth({
            baseURL: baseURL.toString(),
            db,
            secret: Redacted.value(secret),
            trustedOrigins,
          }),
        });
      })
    );
}

const SessionUser = Schema.Struct({
  id: Schema.String,
  name: Schema.String,
  role: RoleSchema,
});

export const CurrentUserProviderLive = Layer.effect(
  CurrentUserProvider,
  Effect.gen(function* makeCurrentUserProvider() {
    const { auth } = yield* BetterAuth;

    const get = Effect.fn("auth.getCurrentUser")(function* getCurrentUser(
      headers: Record<string, string>
    ) {
      const requestHeaders = new Headers(Object.entries(headers));

      const result = yield* Effect.tryPromise({
        catch: (cause) => new AuthBackendError({ cause }),
        try: () => auth.api.getSession({ headers: requestHeaders }),
      });

      const sessionUser = result?.user;

      if (!sessionUser) {
        return yield* new Unauthorized({ message: "Unauthorized" });
      }

      const decodedUser = yield* Schema.decodeUnknownEffect(SessionUser)(
        sessionUser
      ).pipe(Effect.mapError((cause) => new AuthBackendError({ cause })));

      const subject: Subject = {
        id: decodedUser.id,
        name: decodedUser.name,
        role: decodedUser.role,
      };

      return subject;
    });

    return CurrentUserProvider.of({ get });
  })
);

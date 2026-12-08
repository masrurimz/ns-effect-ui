import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";
import { Command } from "effect/ui";

import { AuthClient } from "../api/auth-client.ts";
import { AuthFailure } from "../api/auth-failure.ts";
import { SessionQuery } from "./session.ts";
import { TasksQuery, TasksTag } from "./tasks-query.ts";

export const AuthModeSchema = Schema.Literals(["sign-in", "sign-up"]);

export type AuthMode = typeof AuthModeSchema.Type;

export class Authenticate extends Command.Service<Authenticate>()(
  "pulse/Authenticate",
  {
    args: {
      email: Schema.String,
      mode: AuthModeSchema,
      password: Schema.Redacted(Schema.String),
    },
    error: AuthFailure,
    invalidates: () => [SessionQuery, TasksTag, TasksQuery],
  }
) {
  static readonly layer = this.toLayer(
    Effect.gen(function* build() {
      const authClient = yield* AuthClient;

      return ({ email, mode, password }) =>
        mode === "sign-in"
          ? authClient.signIn({ email, password })
          : authClient.signUp({ email, password });
    })
  );
}

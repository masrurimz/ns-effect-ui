import {
  AuthBackendError,
  CurrentUser,
  Unauthorized,
} from "@ns-effect-ui/domain";
import { Effect, Layer, Schema } from "effect";
import { RpcMiddleware } from "effect/rpc";

import { CurrentUserProvider } from "./current-user-provider.ts";

export class CurrentUserRpc extends RpcMiddleware.Service<
  CurrentUserRpc,
  { readonly provides: CurrentUser; readonly requires: CurrentUserProvider }
>()("contracts/CurrentUserRpc", {
  error: Schema.Union([Unauthorized, AuthBackendError]),
}) {}

export const CurrentUserRpcLive = Layer.effect(
  CurrentUserRpc,
  Effect.gen(function* makeCurrentUserRpc() {
    const provider = yield* CurrentUserProvider;

    return CurrentUserRpc.of((effect, options) =>
      Effect.gen(function* runCurrentUserRpc() {
        const subject = yield* provider.get(options.headers);

        return yield* Effect.provideService(effect, CurrentUser, subject).pipe(
          Effect.annotateLogs({ "user.id": subject.id })
        );
      })
    );
  })
);

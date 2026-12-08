import { CurrentUser, Unauthorized } from "@ns-effect-ui/domain";
import { Effect, Layer } from "effect";
import { RpcMiddleware } from "effect/rpc";

import { CurrentUserProvider } from "./current-user-provider.ts";

export class CurrentUserRpc extends RpcMiddleware.Service<
  CurrentUserRpc,
  { readonly provides: CurrentUser; readonly requires: CurrentUserProvider }
>()("contracts/CurrentUserRpc", { error: Unauthorized }) {}

export const CurrentUserRpcLive = Layer.succeed(
  CurrentUserRpc,
  (effect, options) =>
    Effect.gen(function* runCurrentUserRpc() {
      const provider = yield* CurrentUserProvider;
      const subject = yield* provider.get(options.headers);

      return yield* Effect.provideService(effect, CurrentUser, subject);
    })
);

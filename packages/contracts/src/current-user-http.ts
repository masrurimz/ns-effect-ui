import { CurrentUser, Unauthorized } from "@ns-effect-ui/domain";
import { Effect, Layer } from "effect";
import { HttpServerRequest } from "effect/http";
import { HttpApiMiddleware } from "effect/http-api";

import { CurrentUserProvider } from "./current-user-provider.ts";

export class CurrentUserHttp extends HttpApiMiddleware.Service<
  CurrentUserHttp,
  { readonly provides: CurrentUser; readonly requires: CurrentUserProvider }
>()("contracts/CurrentUserHttp", { error: Unauthorized }) {}

export const CurrentUserHttpLive = Layer.succeed(
  CurrentUserHttp,
  (httpEffect) =>
    Effect.gen(function* runCurrentUserHttp() {
      const request = yield* HttpServerRequest.HttpServerRequest;
      const provider = yield* CurrentUserProvider;
      const subject = yield* provider.get(request.headers);

      return yield* Effect.provideService(httpEffect, CurrentUser, subject);
    })
);

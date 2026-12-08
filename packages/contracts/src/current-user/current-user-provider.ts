import type {
  AuthBackendError,
  Subject,
  Unauthorized,
} from "@ns-effect-ui/domain";
import { Context } from "effect";
import type { Effect } from "effect";
import type { Headers } from "effect/http";

export class CurrentUserProvider extends Context.Service<
  CurrentUserProvider,
  {
    readonly get: (
      headers: Headers.Headers
    ) => Effect.Effect<Subject, Unauthorized | AuthBackendError>;
  }
>()("contracts/CurrentUserProvider") {}

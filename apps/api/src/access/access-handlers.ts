import { Access } from "@ns-effect-ui/contracts";
import { Effect } from "effect";

export const grantsHandler = Effect.gen(function* getGrants() {
  const access = yield* Access;

  return yield* access.grants;
});

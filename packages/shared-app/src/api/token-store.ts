import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";

export interface TokenStoreService {
  readonly get: Effect.Effect<Option.Option<string>>;
  readonly set: (token: Option.Option<string>) => Effect.Effect<void>;
}

export class TokenStore extends Context.Service<
  TokenStore,
  TokenStoreService
>()("shared/TokenStore") {
  static readonly layerMemory = Layer.sync(TokenStore, () => {
    let token: Option.Option<string> = Option.none();

    return TokenStore.of({
      get: Effect.sync(() => token),
      set: (next) =>
        Effect.sync(() => {
          token = next;
        }),
    });
  });
}

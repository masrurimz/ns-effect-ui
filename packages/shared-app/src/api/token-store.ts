import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import type * as Redacted from "effect/Redacted";
import * as Schema from "effect/Schema";

export const tokenValueSchema = Schema.Redacted(Schema.String);

export const decodeStoredToken = (
  raw: string | null
): Option.Option<Redacted.Redacted> =>
  Option.fromNullishOr(raw).pipe(
    Option.flatMap((value) =>
      Schema.decodeUnknownOption(tokenValueSchema)(value)
    )
  );

export interface TokenStoreService {
  readonly get: Effect.Effect<Option.Option<Redacted.Redacted>>;
  readonly set: (
    token: Option.Option<Redacted.Redacted>
  ) => Effect.Effect<void>;
}

export class TokenStore extends Context.Service<
  TokenStore,
  TokenStoreService
>()("shared/TokenStore") {
  static readonly layerMemory = Layer.sync(TokenStore, () => {
    let token: Option.Option<Redacted.Redacted> = Option.none();

    return TokenStore.of({
      get: Effect.sync(() => token),
      set: (next) =>
        Effect.sync(() => {
          token = next;
        }),
    });
  });
}

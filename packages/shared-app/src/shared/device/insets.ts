import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Schema from "effect/Schema";
import * as Stream from "effect/Stream";
import { Subscription } from "effect/ui";

export const WindowInsetsSchema = Schema.Struct({
  bottom: Schema.Finite,
  top: Schema.Finite,
});

export type WindowInsetsState = typeof WindowInsetsSchema.Type;

export const hiddenWindowInsets: WindowInsetsState = {
  bottom: 0,
  top: 0,
};

export interface InsetsService {
  readonly changes: Stream.Stream<WindowInsetsState>;
  readonly current: Effect.Effect<WindowInsetsState>;
}

export class Insets extends Context.Service<Insets, InsetsService>()(
  "app/Insets"
) {
  static readonly layerTest: Layer.Layer<Insets> = Layer.succeed(Insets, {
    changes: Stream.never,
    current: Effect.succeed(hiddenWindowInsets),
  });

  static readonly layerWeb: Layer.Layer<Insets> = Layer.succeed(Insets, {
    changes: Stream.never,
    current: Effect.succeed(hiddenWindowInsets),
  });
}

export const watchInsets = <Msg>(
  toMessage: (state: WindowInsetsState) => Msg
): Subscription.Subscription<Msg, Insets> =>
  Subscription.make(
    "app/Insets/watchInsets",
    Stream.unwrap(
      Effect.gen(function* build() {
        const insets = yield* Insets;
        const current = yield* insets.current;

        return insets.changes.pipe(
          Stream.prepend([current]),
          Stream.map(toMessage)
        );
      })
    )
  );

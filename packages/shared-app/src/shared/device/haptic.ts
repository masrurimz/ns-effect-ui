import { Haptics } from "@effect/ui-nativescript/Platform";
import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";
import { Command } from "effect/ui";

export class TriggerHaptic extends Command.Service<TriggerHaptic>()(
  "pulse/TriggerHaptic",
  {
    args: {
      enabled: Schema.Boolean,
      style: Schema.Literals([
        "tick",
        "tap",
        "thud",
        "success",
        "warning",
        "error",
      ]),
    },
  }
) {
  static readonly layer = this.toLayer(
    Effect.gen(function* build() {
      const haptics = yield* Haptics;

      return ({ style, enabled }) =>
        enabled ? haptics.trigger(style) : Effect.void;
    })
  );
}

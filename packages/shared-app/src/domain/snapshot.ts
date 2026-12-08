import { DeviceInfo } from "@effect/ui-nativescript/Platform";
import * as Effect from "effect/Effect";
import * as Ref from "effect/Ref";
import * as Schema from "effect/Schema";
import { Query } from "effect/ui";

import { PulseSnapshotSchema } from "./task.ts";

export class FetchPulseSnapshot extends Query.Service<FetchPulseSnapshot>()(
  "pulse/FetchPulseSnapshot",
  {
    args: { cycle: Schema.Finite },
    error: Schema.Never,
    staleTime: "30 seconds",
    success: PulseSnapshotSchema,
  }
) {
  static readonly layer = this.toLayer(
    Effect.gen(function* build() {
      const { info } = yield* DeviceInfo;
      const syncCounter = yield* Ref.make(0);

      return ({ cycle }) =>
        Effect.gen(function* fetch() {
          yield* Effect.sleep("120 millis");
          const syncCount = yield* Ref.updateAndGet(syncCounter, (n) => n + 1);

          return {
            hostLabel: info.model,
            latencyMs: info.isNative ? 14 : 22,
            revision: cycle + syncCount,
            runtimeLabel: `${info.platform.toUpperCase()} • ${info.osVersion}`,
            status: info.isNative
              ? "Native UI Thread Healthy"
              : "Browser DOM Healthy",
          };
        });
    })
  );
}

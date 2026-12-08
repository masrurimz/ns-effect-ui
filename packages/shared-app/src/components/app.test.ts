import type { HapticStyle } from "@effect/ui-nativescript/Platform";
import { TestPlatform } from "@effect/ui-nativescript/testing";
import { assert, layer } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import { Locator, Play, TestHost } from "effect/ui/testing";

import { TriggerHaptic } from "../domain/haptic.ts";
import { FetchPulseSnapshot } from "../domain/snapshot.ts";
import { PulseApp } from "./app.ts";

const hapticsLog: HapticStyle[] = [];

const byId = (id: string) => Locator.attr("id", id);

const makeAppTestLayer = () => {
  const platform = TestPlatform.layer({
    device: {
      isNative: true,
      model: "iPhone Duo",
      osVersion: "iOS 27",
      platform: "ios",
    },
    haptics: hapticsLog,
  });

  const domain = Layer.mergeAll(
    FetchPulseSnapshot.toLayer(({ cycle }) =>
      Effect.succeed({
        hostLabel: "iPhone Duo",
        latencyMs: 12,
        revision: cycle + 10,
        runtimeLabel: "IOS • iOS 27",
        status: "Native UI Thread Healthy",
      })
    ),
    TriggerHaptic.layer
  ).pipe(Layer.provide(platform));

  return Layer.mergeAll(TestHost.layer(), platform, domain);
};

layer(makeAppTestLayer(), { buildPerTest: true })(
  "Shared PulseApp (portable across BrowserHost & MasonHost)",
  (it) => {
    it.effect(
      "filters tasks, toggles effect/ui/kit Switch, creates a task via <dialog>, and dispatches Haptics",
      () =>
        Effect.gen(function* test() {
          hapticsLog.length = 0;
          const play = yield* Play.make(PulseApp, {});

          yield* play.expect(Locator.text("Effect Pulse")).toExist();
          yield* play.expect(Locator.text("5 shown")).toExist();
          yield* play
            .expect(byId("telemetry-status"))
            .toHaveText("Native UI Thread Healthy");

          yield* play.click(byId("filter-active"));
          yield* play.expect(Locator.text("3 shown")).toExist();

          yield* play.click(byId("switch-compact"));
          yield* play
            .expect(byId("switch-compact"))
            .toHaveAttribute("aria-checked", "true");

          yield* play.click(byId("new-task-btn"));
          yield* play.fire(byId("draft-title-input"), "input", {
            checked: false,
            composing: false,
            files: [],
            inputType: "insertText",
            value: "Verify on iPhone Simulator",
          });
          yield* play.fire(Locator.tag("form"), "submit", {
            entries: [
              ["title", "Verify on iPhone Simulator"],
              ["tag", "Feature"],
            ],
            fields: { tag: "Feature", title: "Verify on iPhone Simulator" },
          });

          yield* play
            .expect(Locator.text("Verify on iPhone Simulator"))
            .toExist();
          yield* play.expect(Locator.text("4 shown")).toExist();

          assert.deepStrictEqual(hapticsLog, [
            "tick",
            "tick",
            "tap",
            "success",
          ]);
        })
    );

    it.effect(
      "silences Haptics when the effect/ui/kit Haptics Switch is turned off",
      () =>
        Effect.gen(function* test() {
          hapticsLog.length = 0;
          const play = yield* Play.make(PulseApp, {});

          yield* play.click(byId("switch-haptics"));
          yield* play
            .expect(byId("switch-haptics"))
            .toHaveAttribute("aria-checked", "false");

          yield* play.click(byId("filter-done"));
          yield* play.expect(Locator.text("2 shown")).toExist();

          assert.deepStrictEqual(hapticsLog, []);
        })
    );
  }
);

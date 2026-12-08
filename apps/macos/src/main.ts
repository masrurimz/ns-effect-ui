import { MacosHost, MacosPlatform } from "@effect/ui-nativescript-desktop";
import { PulseApp, SharedDomainLayer } from "@ns-effect-ui/shared";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";

const AppLayer = SharedDomainLayer.pipe(
  Layer.provideMerge(MacosPlatform.layer)
);

const captureArg = process.argv.find((a) => a.startsWith("--capture="));

const capturePath =
  captureArg === undefined ? undefined : captureArg.slice("--capture=".length);

const darkArg = process.argv.includes("--dark");

await MacosHost.run(
  PulseApp,
  {},
  {
    appearance: darkArg ? "dark" : "light",
    height: 820,
    layer: AppLayer,
    onReady:
      capturePath === undefined
        ? undefined
        : (context) => {
            void Effect.runPromise(
              Effect.sleep("900 millis").pipe(
                Effect.andThen(
                  Effect.sync(() => {
                    context.capture(capturePath);
                    context.exit();
                  })
                )
              )
            );
          },
    title: "Effect Pulse",
    width: 460,
  }
);

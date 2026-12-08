import { WindowsHost, WindowsPlatform } from "@effect/ui-nativescript-desktop";
import { PulseApp, SharedDomainLayer } from "@ns-effect-ui/shared";
import * as Layer from "effect/Layer";

const AppLayer = SharedDomainLayer.pipe(
  Layer.provideMerge(WindowsPlatform.layer)
);

const darkArg = process.argv.includes("--dark");

const closeArg = process.argv.find((a) => a.startsWith("--auto-close="));

const autoCloseMs =
  closeArg === undefined
    ? undefined
    : Number(closeArg.slice("--auto-close=".length));

await WindowsHost.run(
  PulseApp,
  {},
  {
    appearance: darkArg ? "dark" : "light",
    autoCloseMs:
      autoCloseMs !== undefined && !Number.isNaN(autoCloseMs)
        ? autoCloseMs
        : undefined,
    height: 820,
    layer: AppLayer,
    title: "Effect Pulse",
    width: 460,
  }
);

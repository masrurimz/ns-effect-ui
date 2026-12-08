import { WindowsHost, WindowsPlatform } from "@effect/ui-nativescript-desktop";
import {
  ApiClient,
  AuthClient,
  PulseApp,
  SharedDomainLayer,
  TokenStore,
} from "@ns-effect-ui/shared";
import * as Layer from "effect/Layer";

const tokenStoreLayer = TokenStore.layerMemory;

const apiClientLayer = ApiClient.layer({
  baseUrl: process.env.API_BASE_URL ?? "http://127.0.0.1:3000",
}).pipe(Layer.provideMerge(tokenStoreLayer));

const authClientLayer = AuthClient.layer({
  baseUrl: process.env.API_BASE_URL ?? "http://127.0.0.1:3000",
}).pipe(Layer.provideMerge(tokenStoreLayer));

const AppLayer = SharedDomainLayer.pipe(
  Layer.provideMerge(apiClientLayer),
  Layer.provideMerge(authClientLayer),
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

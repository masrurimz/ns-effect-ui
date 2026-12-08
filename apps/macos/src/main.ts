import { MacosHost, MacosPlatform } from "@effect/ui-nativescript-desktop";
import {
  ApiBaseUrl,
  ApiClient,
  AuthClient,
  PulseApp,
  SharedDomainLayer,
  TokenStore,
} from "@ns-effect-ui/shared";
import * as Effect from "effect/Effect";
import { FetchHttpClient } from "effect/http";
import * as Layer from "effect/Layer";

const clientSupport = Layer.mergeAll(
  TokenStore.layerMemory,
  FetchHttpClient.layer,
  Layer.succeed(ApiBaseUrl, process.env.API_BASE_URL ?? "http://127.0.0.1:3000")
);

const apiClientLayer = ApiClient.layer.pipe(Layer.provideMerge(clientSupport));

const authClientLayer = AuthClient.layer.pipe(
  Layer.provideMerge(clientSupport)
);

const AppLayer = SharedDomainLayer.pipe(
  Layer.provideMerge(apiClientLayer),
  Layer.provideMerge(authClientLayer),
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

import "./main.css";
import { layerWeb } from "@effect/ui-nativescript/Platform";
import {
  ApiClient,
  AuthClient,
  PulseApp,
  SharedDomainLayer,
  TokenStore,
} from "@ns-effect-ui/shared";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";
import { BrowserHost } from "effect/ui/html";

const tokenStoreLayer = Layer.sync(TokenStore, () =>
  TokenStore.of({
    get: Effect.sync(() => {
      const value = globalThis.localStorage.getItem("effect-pulse-token");

      return value === null ? Option.none() : Option.some(value);
    }),
    set: (token) =>
      Effect.sync(() => {
        if (Option.isSome(token)) {
          globalThis.localStorage.setItem("effect-pulse-token", token.value);
        } else {
          globalThis.localStorage.removeItem("effect-pulse-token");
        }
      }),
  })
);

const apiBaseUrl =
  Schema.decodeUnknownSync(Schema.optional(Schema.String))(
    import.meta.env.VITE_API_BASE_URL
  ) ?? "";

const apiClientLayer = ApiClient.layer({ baseUrl: apiBaseUrl }).pipe(
  Layer.provideMerge(tokenStoreLayer)
);

const authClientLayer = AuthClient.layer({ baseUrl: apiBaseUrl }).pipe(
  Layer.provideMerge(tokenStoreLayer)
);

const AppLayer = SharedDomainLayer.pipe(
  Layer.provideMerge(apiClientLayer),
  Layer.provideMerge(authClientLayer),
  Layer.provideMerge(layerWeb)
);

const appElement = document.querySelector("#app");

if (appElement === null) {
  throw new Error("Missing #app element");
}

const Main = BrowserHost.mount(PulseApp, {}, appElement).pipe(
  Layer.provide(AppLayer)
);

Effect.runFork(Layer.launch(Main));

import "./main.css";
import { layerWeb } from "@effect/ui-nativescript/Platform";
import { PulseApp, SharedDomainLayer } from "@ns-effect-ui/shared";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import { BrowserHost } from "effect/ui/html";

const AppLayer = SharedDomainLayer.pipe(Layer.provideMerge(layerWeb));

const appElement = document.querySelector("#app");

if (appElement === null) {
  throw new Error("Missing #app element");
}

const Main = BrowserHost.mount(PulseApp, {}, appElement).pipe(
  Layer.provide(AppLayer)
);

Effect.runFork(Layer.launch(Main));

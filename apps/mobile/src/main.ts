import {
  MasonHost,
  NativeScriptCrash,
  NativeScriptDevTools,
  NativeScriptKeyboard,
  NativeScriptMotion,
  NativeScriptPlatform,
  Platform,
} from "@effect/ui-nativescript";
import { DeviceInfo } from "@effect/ui-nativescript/Platform";
import {
  Application,
  ApplicationSettings,
  ContentView,
  Frame,
  GridLayout,
  Page,
  TouchManager,
  Utils,
} from "@nativescript/core";
import {
  APP_TITLE,
  ApiBaseUrl,
  ApiClient,
  AuthClient,
  Keyboard,
  decodeStoredToken,
  App,
  SharedDomainLayer,
  TokenStore,
} from "@ns-effect-ui/shared";
import type { KeyboardState as SharedKeyboardState } from "@ns-effect-ui/shared";
import { View as MasonView } from "@triniwiz/nativescript-masonkit";
import * as Effect from "effect/Effect";
import {
  FetchHttpClient,
  HttpBody,
  HttpClient,
  HttpClientRequest,
} from "effect/http";
import * as Layer from "effect/Layer";
import * as ManagedRuntime from "effect/ManagedRuntime";
import * as Match from "effect/Match";
import * as Option from "effect/Option";
import * as Redacted from "effect/Redacted";
import * as Stream from "effect/Stream";

import { parseBenchMode, runBenchMount } from "./bench.ts";
import type { BenchMode } from "./bench.ts";
import { ChartCanvasView, runsChartMounts } from "./chart-canvas/index.ts";

declare const __API_BASE_URL__: string;

MasonView.preflight = true;

TouchManager.enableGlobalTapAnimations = true;

const devTools = NativeScriptDevTools.layer({
  server: NativeScriptDevTools.defaultServer(4774),
  size: 500,
});

const KeyboardLayer = Layer.mergeAll(
  NativeScriptKeyboard.layer,
  NativeScriptKeyboard.DismissKeyboard.layer.pipe(
    Layer.provide(NativeScriptKeyboard.layer)
  )
);

const iosSafeBottom = (): number => {
  try {
    // oxlint-disable-next-line typescript/no-deprecated -- keyWindow is the only synchronous window accessor available here; iOS is unverified on this host
    const window = UIApplication.sharedApplication.keyWindow;

    return window === null || window === undefined
      ? 0
      : Math.max(0, window.safeAreaInsets.bottom);
  } catch {
    return 0;
  }
};

const sharedKeyboardLayer = Layer.effect(
  Keyboard,
  Effect.gen(function* build() {
    const keyboard = yield* NativeScriptKeyboard.Keyboard;

    const { info } = yield* DeviceInfo;

    const toShared = (
      state: NativeScriptKeyboard.KeyboardState
    ): SharedKeyboardState => {
      if (!state.visible) {
        return { height: 0, visible: false };
      }

      const rounded = Math.max(0, Math.round(state.height));

      const height =
        info.platform === "ios"
          ? Math.max(0, rounded - iosSafeBottom())
          : rounded;

      return { height, visible: height > 0 };
    };

    return Keyboard.of({
      changes: keyboard.changes.pipe(Stream.map(toShared)),
      current: keyboard.current.pipe(Effect.map(toShared)),
    });
  })
).pipe(
  Layer.provide(
    Layer.mergeAll(NativeScriptKeyboard.layer, NativeScriptPlatform.layer)
  )
);

const tokenStoreLayer = Layer.sync(TokenStore, () =>
  TokenStore.of({
    get: Effect.sync(() =>
      decodeStoredToken(
        ApplicationSettings.hasKey("app-token")
          ? ApplicationSettings.getString("app-token")
          : null
      )
    ),
    set: (token) =>
      Effect.sync(() => {
        if (Option.isSome(token)) {
          ApplicationSettings.setString(
            "app-token",
            Redacted.value(token.value)
          );
        } else {
          ApplicationSettings.remove("app-token");
        }
      }),
  })
);

const toNativeBody = (request: HttpClientRequest.HttpClientRequest) =>
  Match.value(request.body).pipe(
    Match.tag("Uint8Array", (body) => {
      const bytes = body.body;

      const value =
        body.text ??
        bytes.buffer.slice(
          bytes.byteOffset,
          bytes.byteOffset + bytes.byteLength
        );

      return HttpClientRequest.setBody(
        request,
        HttpBody.raw(value, {
          contentLength: body.contentLength,
          contentType: body.contentType,
        })
      );
    }),
    Match.orElse(() => request)
  );

const httpClientLayer = Layer.effect(
  HttpClient.HttpClient,
  Effect.gen(function* build() {
    const client = yield* HttpClient.HttpClient;

    return HttpClient.mapRequest(client, toNativeBody);
  })
).pipe(Layer.provide(FetchHttpClient.layer));

const clientSupport = Layer.mergeAll(
  tokenStoreLayer,
  httpClientLayer,
  Layer.succeed(ApiBaseUrl, __API_BASE_URL__)
);

const apiClientLayer = ApiClient.layer.pipe(Layer.provideMerge(clientSupport));

const authClientLayer = AuthClient.layer.pipe(
  Layer.provideMerge(clientSupport)
);

const AppLayer = Layer.mergeAll(
  SharedDomainLayer.pipe(
    Layer.provideMerge(apiClientLayer),
    Layer.provideMerge(authClientLayer),
    Layer.provideMerge(NativeScriptPlatform.layer)
  ),
  NativeScriptMotion.layer,
  KeyboardLayer,
  sharedKeyboardLayer,
  devTools
);

const runtime = ManagedRuntime.make(AppLayer);

const copyToNativeClipboard = (text: string) => {
  runtime.runFork(
    Effect.gen(function* copyText() {
      const cb = yield* Platform.Clipboard;
      yield* cb.copy(text);
    })
  );
};

const readBenchMode = (): BenchMode | null => {
  try {
    return parseBenchMode(
      Utils.android
        .getCurrentActivity()
        ?.getIntent()
        ?.getStringExtra("benchMode")
    );
  } catch {
    return null;
  }
};

const benchMode = readBenchMode();

if (benchMode === null) {
  MasonHost.run(
    App,
    {},
    {
      createRoot: (mountInto) => {
        const frame = new Frame();

        frame.navigate({
          animated: false,
          create: () => {
            const page = new Page();

            page.actionBarHidden = true;

            const container = new GridLayout();

            container.className = "mason-root";
            mountInto(container, page);
            page.content = container;

            return page;
          },
        });

        return frame;
      },
      fallback: NativeScriptCrash.makeHtmlCrashFallback({
        componentName: APP_TITLE,
        onCopy: copyToNativeClipboard,
      }),
      host: {
        elements: { canvas: ChartCanvasView },
        runsMounts: runsChartMounts,
      },
      layer: AppLayer,
      title: APP_TITLE,
    }
  );
} else {
  Application.run({
    create: () => {
      const frame = new Frame();
      frame.navigate({
        animated: false,
        create: () => {
          const page = new Page();
          const container = new ContentView();
          page.content = container;
          runBenchMount(benchMode, container);

          return page;
        },
      });

      return frame;
    },
  });
}

import {
  MasonHost,
  NativeScriptCrash,
  NativeScriptDevTools,
  NativeScriptKeyboard,
  NativeScriptMotion,
  NativeScriptPlatform,
  Platform,
} from "@effect/ui-nativescript";
import {
  Application,
  Frame,
  Page,
  TouchManager,
  Utils,
} from "@nativescript/core";
import type { View as NSView } from "@nativescript/core";
import {
  ApiClient,
  AuthClient,
  PulseApp,
  SharedDomainLayer,
  TokenStore,
} from "@ns-effect-ui/shared";
import { Scroll, View as MasonView } from "@triniwiz/nativescript-masonkit";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";

import { parseBenchMode, runBenchMount } from "./bench.ts";
import type { BenchMode } from "./bench.ts";

interface MasonStyle {
  height: string;
  paddingBottom: number;
  width: string;
}

MasonView.preflight = true;

TouchManager.enableGlobalTapAnimations = true;

const devTools = NativeScriptDevTools.layer({
  server: NativeScriptDevTools.defaultServer(4774),
  size: 500,
});

const copyToNativeClipboard = (text: string) => {
  Effect.runFork(
    Effect.gen(function* copyText() {
      const cb = yield* Platform.Clipboard;
      yield* cb.copy(text);
    }).pipe(Effect.provide(NativeScriptPlatform.layerClipboard))
  );
};

const KeyboardLayer = Layer.mergeAll(
  NativeScriptKeyboard.layer,
  NativeScriptKeyboard.DismissKeyboard.layer.pipe(
    Layer.provide(NativeScriptKeyboard.layer)
  )
);

const tokenStoreLayer = TokenStore.layerMemory;

const apiClientLayer = ApiClient.layer({
  baseUrl: "http://10.0.2.2:3000",
}).pipe(Layer.provideMerge(tokenStoreLayer));

const authClientLayer = AuthClient.layer({
  baseUrl: "http://10.0.2.2:3000",
}).pipe(Layer.provideMerge(tokenStoreLayer));

const AppLayer = Layer.mergeAll(
  SharedDomainLayer.pipe(
    Layer.provideMerge(apiClientLayer),
    Layer.provideMerge(authClientLayer),
    Layer.provideMerge(NativeScriptPlatform.layer)
  ),
  NativeScriptMotion.layer,
  KeyboardLayer,
  devTools
);

Application.run({
  create: () => {
    const frame = new Frame();
    frame.navigate({
      animated: false,
      create: () => {
        const page = new Page();
        page.actionBarHidden = false;

        if (page.actionBar !== null) {
          page.actionBar.title = "Effect Pulse";
          page.actionBar.flat = true;
        }

        let androidBottomInsetDip = 0;

        if (__ANDROID__) {
          page.androidOverflowEdge = "bottom";

          try {
            const activity = Utils.android.getCurrentActivity();

            if (activity !== null && android.os.Build.VERSION.SDK_INT >= 30) {
              const navPx = activity
                .getWindowManager()
                .getCurrentWindowMetrics()
                .getWindowInsets()
                .getInsets(
                  android.view.WindowInsets.Type.navigationBars()
                ).bottom;

              androidBottomInsetDip = Math.round(
                Utils.layout.toDeviceIndependentPixels(navPx)
              );
            }
          } catch {
            androidBottomInsetDip = 0;
          }
        }

        // SAFETY: Mason Scroll is a NativeScript View at runtime; the pinned mason types split style from View.
        // oxlint-disable-next-line anti-slop/no-chained-type-assertions, typescript/no-unsafe-type-assertion -- pinned mason types split style from View, so the cast must pass through unknown
        const masonRoot = new Scroll() as unknown as NSView;

        // SAFETY: Mason supplies the style surface the host writes sizing onto; the pinned types leave it open.
        // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- mason style has no declared contract in the pinned types
        const masonStyle = masonRoot.style as MasonStyle;
        masonStyle.width = "100%";
        masonStyle.height = "100%";

        if (androidBottomInsetDip > 0) {
          masonStyle.paddingBottom = androidBottomInsetDip;
        }

        page.content = masonRoot;

        const mountShared = () => {
          const sharedMount = MasonHost.mount(PulseApp, {}, masonRoot, {
            fallback: NativeScriptCrash.makeHtmlCrashFallback({
              componentName: "Effect Pulse",
              onCopy: copyToNativeClipboard,
              onRestart: () => {
                mountShared();
              },
            }),
            host: {
              onTitle: (title) => {
                if (page.actionBar !== null) {
                  page.actionBar.title = title;
                }
              },
            },
          }).pipe(Layer.provide(AppLayer));

          Effect.runFork(Layer.launch(sharedMount));
        };

        let benchMode: BenchMode | null = null;

        try {
          benchMode = parseBenchMode(
            Utils.android
              .getCurrentActivity()
              ?.getIntent()
              ?.getStringExtra("benchMode")
          );
        } catch {
          benchMode = null;
        }

        if (benchMode === null) {
          mountShared();
        } else {
          runBenchMount(benchMode, masonRoot);
        }

        return page;
      },
    });

    return frame;
  },
});

import {
  Application,
  Frame,
  Page,
  TouchManager,
  Utils,
  type View as NSView,
} from '@nativescript/core';
import {
  MasonHost,
  NativeScriptCrash,
  NativeScriptDevTools,
  NativeScriptKeyboard,
  NativeScriptMotion,
  NativeScriptPlatform,
  Platform,
} from '@effect/ui-nativescript';
import { PulseApp, SharedDomainLayer } from '@ns-effect-ui/shared';
import { parseBenchMode, runBenchMount, type BenchMode } from './bench.ts';
import {
  Scroll,
  View as MasonView,
} from '@triniwiz/nativescript-masonkit';
import * as Effect from 'effect/Effect';
import * as Layer from 'effect/Layer';

MasonView.preflight = true;
TouchManager.enableGlobalTapAnimations = true;

const devTools = NativeScriptDevTools.layer({
  server: NativeScriptDevTools.defaultServer(4774),
  size: 500,
});

const copyToNativeClipboard = (text: string) => {
  Effect.runFork(
    Effect.gen(function* () {
      const cb = yield* Platform.Clipboard;
      yield* cb.copy(text);
    }).pipe(Effect.provide(NativeScriptPlatform.layerClipboard)),
  );
};

const KeyboardLayer = Layer.mergeAll(
  NativeScriptKeyboard.layer,
  NativeScriptKeyboard.DismissKeyboard.layer.pipe(Layer.provide(NativeScriptKeyboard.layer)),
);
const AppLayer = Layer.mergeAll(
  SharedDomainLayer.pipe(Layer.provideMerge(NativeScriptPlatform.layer)),
  NativeScriptMotion.layer,
  KeyboardLayer,
  devTools,
);

Application.run({
  create: () => {
    const frame = new Frame();
    frame.navigate({
      create: () => {
        const page = new Page();
        page.actionBarHidden = false;
        if (page.actionBar) {
          page.actionBar.title = 'Effect Pulse';
          page.actionBar.flat = true;
        }

        let androidBottomInsetDip = 0;
        if (typeof __ANDROID__ !== 'undefined' && __ANDROID__) {
          (page as unknown as { androidOverflowEdge?: string }).androidOverflowEdge = 'bottom';
          try {
            const activity = Utils.android.getCurrentActivity();
            if (activity && android.os.Build.VERSION.SDK_INT >= 30) {
              const navPx = activity
                .getWindowManager()
                .getCurrentWindowMetrics()
                .getWindowInsets()
                .getInsets(android.view.WindowInsets.Type.navigationBars()).bottom;
              androidBottomInsetDip = Math.round(Utils.layout.toDeviceIndependentPixels(navPx));
            }
          } catch {
            // Fallback to default padding when window metrics are unavailable.
          }
        }

        const masonRoot = new Scroll() as unknown as NSView;
        const masonStyle = masonRoot.style as unknown as Record<string, unknown>;
        masonStyle['width'] = '100%';
        masonStyle['height'] = '100%';
        if (androidBottomInsetDip > 0) {
          masonStyle['paddingBottom'] = androidBottomInsetDip;
        }
        page.content = masonRoot;

        const mountShared = () => {
          const sharedMount = MasonHost.mount(PulseApp, {}, masonRoot, {
            host: {
              onTitle: (title) => {
                if (page.actionBar) page.actionBar.title = title;
              },
            },
            fallback: NativeScriptCrash.makeHtmlCrashFallback({
              componentName: 'Effect Pulse',
              onCopy: copyToNativeClipboard,
              onRestart: () => mountShared(),
            }),
          }).pipe(Layer.provide(AppLayer));

          Effect.runFork(Layer.launch(sharedMount));
        };

        let benchMode: BenchMode | null = null;
        try {
          benchMode = parseBenchMode(Utils.android.getCurrentActivity()?.getIntent()?.getStringExtra('benchMode'));
        } catch {
          benchMode = null;
        }

        if (benchMode) {
          runBenchMount(benchMode, masonRoot);
        } else {
          mountShared();
        }
        return page;
      },
      animated: false,
    });
    return frame;
  },
});

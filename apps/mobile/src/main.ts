import {
  Application,
  Frame,
  Page,
  TouchManager,
  Utils,
  type View as NSView,
} from '@nativescript/core';
import { makeHtmlCrashFallback } from '@nstudio/nativescript-effect-ui/crash';
import {
  makeBridge,
  resolveDevToolsUrl,
} from '@nstudio/nativescript-effect-ui/devtools';
import {
  DismissKeyboard,
  KeyboardNativeLayer,
} from '@nstudio/nativescript-effect-ui/keyboard';
import {
  ensureRuntimeGlobals,
  MasonHost,
} from '@nstudio/nativescript-effect-ui/mason';
import { NativeMotionLayer } from '@nstudio/nativescript-effect-ui/motion';
import {
  ClipboardNativeLayer,
  NativePlatformLayer,
} from '@nstudio/nativescript-effect-ui/platform/native';
import { Clipboard } from '@nstudio/nativescript-effect-ui/platform';
import { PulseApp, SharedDomainLayer } from '@ns-effect-ui/shared';
import {
  Scroll,
  View as MasonView,
} from '@triniwiz/nativescript-masonkit';
import * as Effect from 'effect/Effect';
import * as Layer from 'effect/Layer';

ensureRuntimeGlobals();
MasonView.preflight = true;
TouchManager.enableGlobalTapAnimations = true;

const devToolsUrl = resolveDevToolsUrl(4774);
const devTools = makeBridge({ serverUrl: devToolsUrl, bufferSize: 500 });

const copyToNativeClipboard = (text: string) => {
  Effect.runFork(
    Effect.gen(function* () {
      const cb = yield* Clipboard;
      yield* cb.copy(text);
    }).pipe(Effect.provide(ClipboardNativeLayer)),
  );
};

const KeyboardLayer = Layer.mergeAll(
  KeyboardNativeLayer,
  DismissKeyboard.layer.pipe(Layer.provide(KeyboardNativeLayer)),
);
const AppLayer = Layer.mergeAll(
  SharedDomainLayer.pipe(Layer.provideMerge(NativePlatformLayer)),
  NativeMotionLayer,
  KeyboardLayer,
  devTools.layer,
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
            fallback: makeHtmlCrashFallback({
              componentName: 'Effect Pulse',
              onCopy: copyToNativeClipboard,
              onRestart: () => mountShared(),
            }),
          }).pipe(Layer.provide(AppLayer));

          Effect.runFork(Layer.launch(sharedMount));
        };

        mountShared();
        return page;
      },
      animated: false,
    });
    return frame;
  },
});

/**
 * Native macOS Desktop demo running the EXACT SAME `PulseApp` component
 * (`packages/shared-app/src/components/App.ts`) on real AppKit views via
 * `@effect/ui-nativescript-desktop` and `@nativescript/macos-node-api`
 * with zero WebViews, zero Electron, and zero Xcode build step.
 *
 * Run with: `bun run macos`
 * Capture screenshot: `bun run macos --capture=/path/to/macos.png`
 */
import { MacosHost, MacosPlatform } from '@effect/ui-nativescript-desktop';
import { PulseApp, SharedDomainLayer } from '@ns-effect-ui/shared';
import * as Layer from 'effect/Layer';

const AppLayer = SharedDomainLayer.pipe(Layer.provideMerge(MacosPlatform.layer));

const captureArg = process.argv.find((a) => a.startsWith('--capture='));
const capturePath = captureArg ? captureArg.slice('--capture='.length) : undefined;
const darkArg = process.argv.includes('--dark');

await MacosHost.run(PulseApp, {}, {
  title: 'Effect Pulse',
  width: 460,
  height: 820,
  appearance: darkArg ? 'dark' : 'light',
  layer: AppLayer,
  onReady: capturePath ? (context) => {
    setTimeout(() => {
      context.capture(capturePath);
      context.exit();
    }, 900);
  } : undefined,
});

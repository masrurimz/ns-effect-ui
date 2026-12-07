/**
 * Native Linux GTK4 Desktop demo running the exact same `PulseApp` component
 * (`packages/shared-app/src/components/App.ts`) on real GTK4 widgets via
 * `@effect/ui-nativescript-desktop` (`@nativescript/linux` or
 * `@nativescript/linux-napi`) with zero WebViews and zero Electron.
 *
 * Run on Linux with: `bun run linux` or `bun run --filter @ns-effect-ui/linux start:node`
 * Or run the full MasonKit GTK4 app with: `ns run linux` (from `apps/mobile`)
 */
import { LinuxHost, LinuxPlatform } from '@effect/ui-nativescript-desktop';
import { PulseApp, SharedDomainLayer } from '@ns-effect-ui/shared';
import * as Layer from 'effect/Layer';

const AppLayer = SharedDomainLayer.pipe(Layer.provideMerge(LinuxPlatform.layer));

const darkArg = process.argv.includes('--dark');
const closeArg = process.argv.find((a) => a.startsWith('--auto-close='));
const autoCloseMs = closeArg ? Number(closeArg.slice('--auto-close='.length)) : undefined;

await LinuxHost.run(PulseApp, {}, {
  title: 'Effect Pulse',
  width: 460,
  height: 820,
  appearance: darkArg ? 'dark' : 'light',
  layer: AppLayer,
  autoCloseMs: autoCloseMs && !Number.isNaN(autoCloseMs) ? autoCloseMs : undefined,
});

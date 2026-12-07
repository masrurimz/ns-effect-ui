import './main.css';
import { BrowserHost } from 'effect/ui/html';
import { layerWeb } from '@effect/ui-nativescript/Platform';
import { PulseApp, SharedDomainLayer } from '@ns-effect-ui/shared';
import * as Effect from 'effect/Effect';
import * as Layer from 'effect/Layer';

const AppLayer = SharedDomainLayer.pipe(Layer.provideMerge(layerWeb));

const Main = BrowserHost.mount(
  PulseApp,
  {},
  document.getElementById('app')!,
).pipe(Layer.provide(AppLayer));

Effect.runFork(Layer.launch(Main));

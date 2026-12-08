import type { NativeScriptConfig } from "@nativescript/core";

export default {
  android: {
    markingMode: "none",
    v8Flags: "--expose_gc",
  },
  appPath: "src",
  appResourcesPath: "App_Resources",
  bundler: "vite",
  bundlerConfigPath: "vite.config.mts",
  id: "org.nativescript.effectui",
} satisfies NativeScriptConfig;

# PROVENANCE

ns-effect-ui bans comments in code (see AGENTS.md). Credit for borrowed code lives here instead.

| Code | Origin | Notes |
| --- | --- | --- |
| `oxlint.config.ts`, `oxfmt.config.ts`, the Effect diagnostics map in `tsconfig.base.json` | [rat-stack](https://github.com/joelhooks/rat-stack) `oxlint.config.ts`, `oxfmt.config.ts`, `tsconfig.base.json` (MIT) | Trimmed to the rules that apply to a single-package Bun repo. The `xstate-effect` plugin and rule are dropped because this repo has no XState. |
| `scripts/oxlint-plugin-no-comments.ts`, `scripts/oxlint-plugin-patterns.ts` (`acquire-release-constructs-in-acquire-body`, `no-module-level-mutable-state` only) | rat-stack `scripts/` (MIT) | Copied; unused rules removed. |
| `scripts/oxlint-plugin-effect-tests.ts` | [t3code](https://github.com/pingdotgg/t3code) `oxlint-plugin-t3code/rules/no-manual-effect-runtime-in-tests.ts`, via rat-stack | Adapted. |
| `tools/oxlint/anti-slop/` | [dmmulroy/anti-slop](https://github.com/dmmulroy/anti-slop) at `c44ef22`, MIT, via rat-stack | Vendored and owned; see `UPSTREAM.md` there. Its files keep upstream's comments. |
| `.agents/skills/effect-ts/` | [Effect-TS/skills](https://github.com/Effect-TS/skills) `skills/effect-ts/SKILL.md` at `155c50c`, MIT | Copied unchanged with its license. Update by recopying from upstream. |

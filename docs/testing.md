# Testing

One gate runs everything locally and in CI.

```sh
bun run check
```

`bun run check` runs lint, format, strict types, formal specs, per-workspace checks, and the Vitest suite. Focused iteration runs one test file.

```sh
bun run test packages/access/test/access.test.ts
```

Vitest stays capped at two workers. This host is shared. Never raise the cap for local runs.

## Allocation

Budget follows the Testing Trophy. Static checks form the base. Integration tests carry the bulk. End to end tests stay fewest. Formal specs sit beside static checks for lifecycle laws that examples cannot cover.

| Layer | Where it lives here | Rule |
| --- | --- | --- |
| Static | oxlint, oxfmt, strict Effect types, slice and dependency lint tests | Zero violations. No weakened rules |
| Unit | `packages/access`, `packages/domain`, contracts, type-level assertions | Pure logic with no collaborators |
| Integration | `packages/db/test` on real Postgres, `apps/api/test` over HTTP, shared-app Layer tests, MasonHost kit tests | Bulk of new tests |
| Formal | `specs/formal` TLA+ checked by everystate | Lifecycle invariants only. Bounded constants |
| End to end | Android bench smoke through the CI-built APK | Few golden paths. No browser suite for native surfaces |

## Oracle rules

Stateful and generated tests follow the TanStack Oracle Testing Rubric. The short card below is the review gate for this repo.

- Contract. Name the promised law and its source. Access laws live in `packages/access/src/grants.ts`. Reorg laws live in `packages/db/src/reorgs/schema.ts`.
- Independence. Expected results come from a model that does not reuse production machinery. `scopeWhere` in SQL is judged by `decide` in TypeScript and the reverse.
- Production path. Exercise the real entry point. Compare public observations. Postgres rows, HTTP responses, and Layer results count. Internal helpers do not.
- Calibration. Every oracle ships a wrong variant that must fail. Everystate harness variants set one guard false and must break the named invariant. The scope oracle rejects an allow-all filter on seeded trees.
- Replay. Seeded campaigns stay reproducible. The default campaign is fixed seed 0 over 25 histories. Set `SCOPE_ORACLE_SEED` and `SCOPE_ORACLE_RUN` to replay one history. Set `SCOPE_ORACLE_RANDOM=1` for a random campaign.

```sh
SCOPE_ORACLE_SEED=7 SCOPE_ORACLE_RUN=3 bun run test packages/db/test/access/scope-equivalence.test.ts
```

- Boundaries. Boundary laws need witnesses on both sides. Delegation dies at `now >= expiresAt` and at `now >= revokedAt`. Exact-instant witnesses live in the delegated agents suite. Edge ranges require `validTo > validFrom` or a null `validTo`.

## Poteto gate

Every test answers two imagined edits.

1. Break the behavior. The test must fail.
2. Change internals only. The test must pass.

Assert observable results through public interfaces. Assert error types where callers branch on type. Delete tests that fail the second edit.

## Formal specs

`specs/formal` holds TLA+ models for the delegation lifecycle and the reorg due flow. Everystate checks them without Java.

```sh
bun run check:formal
```

The harness at `scripts/formal-check.ts` asserts three things per model. The real configuration passes every invariant. Each guard-off variant breaks its named invariant. Recorded traces conform. Fabricated traces mismatch. Trace logs come from real runs in JSONL. One line is one state.

Local everystate runs stay capped at `-workers 2`. CI may raise it.

## Bun tooling decisions

- Vitest stays. `@effect/vitest` layer helpers and root aliases drive the suite. `bun test` fails on these files today. Probed suites error because imports register into the Vitest runner. Upstream Bun test support for Effect is an open request with an unmerged compatibility PR. Revisit when that ships.
- Native `bun check` stays out of the gate for now. Bun 1.4.4 ships a TypeScript 7 checker. It passes the backend packages and fails shared-app with 129 inference errors in three files. Every host app inherits the failure. Pinned TypeScript 5.9 through workspace `tsc --noEmit` scripts plus strict Effect diagnostics stay the one checker. Revisit when Effect UI inference passes under the Bun checker or this repo moves to TypeScript 7. A deliberate probe error confirmed the native checker fails loudly where it runs.
- Shared versions live in the root catalog. `effect`, the `@effect/platform-*` packages, `@effect/vitest`, `drizzle-orm`, `typescript`, `vite`, `tailwindcss`, and `@types/node` resolve through `catalog:` in workspace manifests. Change a version in the root `package.json` workspaces catalog only.
- Workspace checks run sequentially locally through `bun run --sequential --filter '*' check`. Filter patterns select by name, path, or dependency relation. Dependents of a package run with `bun --filter '...@ns-effect-ui/domain' check`. CI runs the same filter with `--parallel` in its own job.
- Oxc lint and format stay. Native binaries already beat JS equivalents here.
- CI setup lives in one composite action. `.github/actions/setup-bun` pins Bun 1.4.4 and runs `bun install --frozen-lockfile`. Every job starts with checkout plus that action.

## Revisit triggers

- Turborepo. Revisit when the CI gate stays over ten minutes or workspaces pass twenty five.
- Bun test runner. Revisit when upstream Effect ships Bun test support. Third-party adapters exist today and stay out of the gate.
- Workers test pool. Revisit only if a Cloudflare Worker is deployed. This repo runs a Bun API server today.

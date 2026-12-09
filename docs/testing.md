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
- Calibration. Every oracle ships a wrong variant that must fail. Everystate harness variants set one guard false and must break the named invariant.
- Replay. Seeded campaigns stay reproducible. Set `SCOPE_ORACLE_SEED` and `SCOPE_ORACLE_RUN` to replay one scope equivalence history.

```sh
SCOPE_ORACLE_SEED=7 SCOPE_ORACLE_RUN=3 bun run test packages/db/test/access/scope-equivalence.test.ts
```

- Boundaries. Boundary laws need witnesses on both sides. Delegation dies at `now >= expiresAt` and at `now >= revokedAt`. Edge ranges require `validTo > validFrom` or a null `validTo`.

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

- Vitest stays. `@effect/vitest` layer helpers and root aliases drive the suite. `bun test` does not replace it.
- Bun runs the scripts. Typecheck project lists run through `scripts/typecheck.ts` under the Bun runtime. No shell loops.
- Workspace checks stay sequential locally. `bun --filter '*' check` runs one workspace at a time on this shared host. CI runs stages in parallel jobs instead.
- Oxc lint and format stay. Native binaries already beat JS equivalents here.
- Workspace catalogs stay deferred. Version strings repeat across manifests. Consolidation churns every package for no measured gain yet.

## Revisit triggers

- Turborepo. Revisit when the CI gate stays over ten minutes or workspaces pass twenty five.
- Bun catalogs. Revisit when a second version-skew incident lands.
- Workers test pool. Revisit only if a Cloudflare Worker is deployed. This repo runs a Bun API server today.

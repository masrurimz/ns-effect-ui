---
name: oracle-tests
description: Write or review an oracle test (generated histories judged by an independent model) the TanStack Oracle way. Use when adding a stateful or generated test, changing scopeWhere, decide, compileGrants or another law with a second implementation, or reviewing an oracle in a PR.
---

# Oracle tests

An oracle test tries many inputs or histories and judges each result with an independent model of the same law, so the expected answer never comes from the code under test. This repo follows the [TanStack Oracle Testing Rubric](https://tanstack.com/db/latest/docs/contributing/oracle-rubric). The review card is the "Oracle rules" section of `docs/testing.md`. Read that card before you start: this skill gives the steps, the card gives the rules.

The worked example is `packages/db/test/access/scope-equivalence.test.ts`. It builds seeded random org trees on real Postgres and checks that the SQL scope filter `scopeWhere` returns exactly the tasks that the TypeScript `decide` allows, and it carries a calibration test that an allow-all filter must fail.

## Write an oracle

1. **State the law.** One sentence that someone could check without reading the production code, and the file that promises it (for example `packages/access/src/grants.ts`). Done when the sentence names the input space and the observable result.
2. **Pick the judge.** An independent second implementation, a reference computation, or a TLA+ model. It may share types with production but not the machinery being judged: `decide` can judge `scopeWhere` because one is TypeScript over values and the other is SQL over rows. If the judge needs the production helper to compute its answer, it is not independent. Say so, and pick another judge.
3. **Drive the production path.** Run the real entry point (Postgres, HTTP handler, Layer) and compare what a caller observes: rows returned, response bodies, Layer results. Done when no internal helper is called to get the observed value.
4. **Generate histories with a seed.** Use a seeded generator. Print the seed and the run index in the failure message, and accept them from the environment so one history replays alone. Follow the `SCOPE_ORACLE_SEED`, `SCOPE_ORACLE_RUN`, `SCOPE_ORACLE_RANDOM` pattern. The default campaign is fixed so `bun run check` stays deterministic.
5. **Calibrate.** Add a test that plugs a deliberately wrong implementation into the same harness (an allow-all filter, a dropped guard, an off-by-one boundary) and asserts the oracle reports mismatches. An oracle that never failed is unproven.
6. **Witness the boundaries.** For every threshold in the law (expiry instant, revocation instant, `validTo > validFrom`), add example tests on both sides of it. Generated inputs rarely land exactly on a boundary.
7. **Run it.** The new file alone, then one replay with a fixed seed, then a random campaign:

```sh
bun run test <file>
SCOPE_ORACLE_SEED=7 SCOPE_ORACLE_RUN=3 bun run test <file>
SCOPE_ORACLE_RANDOM=1 bun run test <file>
```

Database oracles need Docker for `TestPostgres`. Vitest stays at two workers.

## Review an oracle

Ask both questions: does the test enforce its stated law, and is that the right law to promise? Check each item on the card in `docs/testing.md` and give evidence for each:

- Contract: the law and its source file are named.
- Independence: the judge does not call the code it judges.
- Production path: observations come from the public entry point.
- Calibration: a wrong variant exists and fails.
- Replay: a failing seed and run reproduce alone.
- Boundaries: each threshold has witnesses on both sides.

Then apply the two imagined edits from the "Poteto gate" in `docs/testing.md`: break the behavior and the oracle must fail; change only internals and it must pass. Report what you ran and what stays untested. Do not invent findings to make the review look decisive.

## When a lifecycle has concurrent actors

An oracle judges one history at a time. Orders between transactions (a revoke during a write, two writers on one approval) belong in the TLA+ models. Use the `verify-formal` skill for those, and keep a Postgres witness test that forces the bad order.

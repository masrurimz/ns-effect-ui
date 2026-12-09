---
name: verify-formal
description: Model-check the agent write, delegation and reorg lifecycles with everystate (TLA+, no Java). Use when a change touches access-live.ts write, approval, revoke or grant compilation, access-repo.ts locks or approvals, grants.ts delegation intersection, or reorg due logic, or when `bun run check:formal` fails.
---

# Formal verification

`specs/formal/` holds TLA+ models of three lifecycles. `scripts/formal-check.ts` checks them with `everystate`, a TLC-compatible model checker written in Rust (a dev dependency, so nothing to install). Java is banned on this machine, so TLC itself is out. The check is part of `bun run check` and the CI `formal` job.

```sh
bun run check:formal
```

It takes about ten seconds and runs 14 assertions. Every line must say `PASS`.

## What is verified

| Model | Property, in plain words | Harm if it breaks | Bounds |
| --- | --- | --- | --- |
| `AgentWrite` | `NoWriteAfterRevoke`: once `revokeDelegation` has returned, no agent write that was already in flight commits. | The owner believes the agent is cut off, and the agent still changes data. | 2 concurrent agent writers sharing one approval, 1 revoke |
| `AgentWrite` | `ApprovalAtMostOnce`: one approval lets at most one write commit. | One human approval authorizes several writes. | same |
| `Delegation` | `NoUseAfterExpiry`, `NoUseAfterRevocation`: a delegation grants nothing at or after its expiry or revocation instant. | An agent keeps rights after they end. | time 0..3, expiry at 2 |
| `Reorg` | `AppliedImpliesDue`, `AppliedAtMostOnce`, `NewParentImpliesApplied`: a dated org change applies only once it is due, only once, and the new parent shows only after it applied. | An org move takes effect early or twice. | time 0..3, effective at 2 |

## How each model maps to code

`AgentWrite` actions are the steps of one database transaction in `apps/api/src/access/access-live.ts`:

| Action | Code |
| --- | --- |
| `ReadGrants` | `compileForSubject` inside `write` or `writeMany`. `repo.loadDelegations` reads the delegation `FOR SHARE OF agent_delegations` and `repo.loadSeats` reads seats `FOR SHARE` (`packages/db/src/access/access-repo.ts`). |
| `Gate` | `agentApprovalGate`: the delegation is active and the approval is pending, unexpired and approved. |
| `Consume` | `repo.consumeApproval`: `UPDATE approvals SET status = 'consumed' WHERE id = ? AND status = 'pending'`. |
| `Commit` | The `db.withTenant` transaction commits after the write body. |
| `RevokeUpdate`, `RevokeCommit` | `revokeDelegation` updates `revoked_at`. The update waits while any writer holds the share lock. |

The constants are the guards. `LockDelegation` is the `FOR SHARE` on `loadDelegations`. `ConsumeChecksPending` is the `status = 'pending'` condition.

`Delegation` models `intersectWithDelegation` in `packages/access/src/grants.ts` (expiry and revocation compared with `now`). `Reorg` models the due predicate in `list_due_reorg_tenants()` (`packages/db/migrations/20261208162946_unit_b_tenant/migration.sql`). No code applies change events yet, so the `Apply` action describes the intended applier, not existing code.

## What the harness asserts

For each model, `scripts/formal-check.ts` checks:

1. The real configuration (every guard `TRUE`) passes every invariant.
2. Each guard set to `FALSE` breaks the invariant named for it. A variant that still passes means the model cannot see that guard, so the property it claims is untested.
3. `specs/formal/traces/<Model>.good.jsonl` conforms and `<Model>.bad.jsonl` does not (`everystate conform`). The traces are written by hand from the scenarios in the witness tests below. They are not recordings of real runs.

Witness tests that drive the real code through Postgres:

- `apps/api/test/access/access-live.test.ts`: "revoking a delegation waits for an approved agent write in flight" (`NoWriteAfterRevoke`) and "approval is single-use and the write audits the actor chain" (`ApprovalAtMostOnce`).
- `packages/access/test/access.test.ts`: "is dead at the exact expiry and revocation instants" (`Delegation`).
- `packages/db/test/reorgs/reorg.test.ts` (due listing).

## Reading a failure

Run one model directly to see the counterexample as numbered states:

```sh
./node_modules/.bin/everystate specs/formal/AgentWrite.tla -config specs/formal/AgentWrite.cfg -workers 2
```

Retell the trace as steps in the code's words: "writer w1 reads grants, passes the gate, consumes the approval; the owner revokes and the revoke commits; w1 commits". Then decide which side is wrong:

- **Real bug.** Each step maps to code in the table above, and the order is possible in Postgres under read committed. Write a witness test that forces that order on real Postgres first and watch it fail. The revoke race was found this way: the test used two fibers, a `Deferred` inside the write body and `pg_stat_activity` lock waits. Report the counterexample. Change product code only when the user asks.
- **Modeling error.** A step has no code behind it, or the model allows an order the code forbids (a lock the model omits). Fix the model, and confirm the guard-off variant still breaks its invariant.

Keep the property as it is until one of those two is settled. A model that was weakened until it passed proves nothing.

## When a change touches covered code

The covered files are the ones named in the mapping tables. Find what changed since the models were last confirmed:

```sh
since=$(git log -1 --format=%H -- specs/formal .agents/skills/verify-formal)
git diff --stat "$since"..HEAD -- apps/api/src/access/access-live.ts packages/db/src/access/access-repo.ts packages/access/src/grants.ts packages/db/src/reorgs packages/db/migrations
```

For each changed function in the tables, check that the action still matches. Then:

1. If the code changed a step, update the action and add a guard constant plus a variant in `scripts/formal-check.ts` for any new guard.
2. Run `bun run check:formal` and the witness tests.
3. Commit the spec change with the code change. That commit becomes the new `since`.

A new lifecycle worth modeling has several actors and an order that tests rarely reach: approvals decided while the write runs, invite acceptance (`acceptInvite` locks the invite row), credential rotation. Model the steps between reads and writes in one transaction, not the business rules that `decide` already covers.

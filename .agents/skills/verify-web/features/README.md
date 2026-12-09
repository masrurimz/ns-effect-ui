# Web verification map

This map is the maintained source for verifying what a web user can do. Read it before driving the app, then follow the feature file.

## Baseline preconditions

- A run started with `stack.ts up <run>` and a clean `stack.ts doctor <run>`.
- The database starts empty. `create-task` creates `verify@example.com`, and later journeys rely on it.
- Run order on one stack: `create-task`, `tenant-isolation`, `toggle-delete-task`.

## Driving conventions

- One journey per `drive.ts` call. Each call opens a fresh browser context with no stored token.
- Target elements by the ids the app sets. Use `label` for buttons that only carry an `aria-label`.
- Never drive an instance this run did not start.

## Proof and skip reporting

- A write is proven by a `reload` plus a `sql` read, not by the toast or the counter alone.
- Report a skipped feature with the journey you tried and the step that failed.
- A web run proves nothing about iOS, Android or desktop hosts.

## Features

- [Sign up and sign in](./auth.md) covers both auth modes and the stored session.
- [Tasks](./tasks.md) covers create, toggle, filter and delete.
- [Tenant isolation](./tenant-isolation.md) covers a second user who must not see the first user's tasks.

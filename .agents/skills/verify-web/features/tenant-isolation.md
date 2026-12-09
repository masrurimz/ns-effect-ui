# Tenant isolation

A second user who signs up sees an empty task list, even though another user's task exists in the same database. Row-level security and the access scope filter decide what the list returns.

## Sub-features

- `isolation-list` keeps another user's tasks out of the list and the stats.

## How to get to it (user POV)

- Sign up as a new user in a browser that has no stored session.

## Driving it with drive.ts

Preconditions:

- `create-task` ran on this stack and its task was not deleted yet.

- **Witness the other user's row.** Step 1 `sql` counts `1` row titled `Verify the web journey`, so the database does hold a task to hide.
- **Sign up as someone else.** Steps 2 to 7 sign up `other@example.com`. The task list appears.
- **See nothing foreign.** `stat-total` shows `0` and the title is absent.

## Gotchas

- Run this before `toggle-delete-task`, which deletes the witness row. Without the row, step 1 fails and the journey proves nothing.

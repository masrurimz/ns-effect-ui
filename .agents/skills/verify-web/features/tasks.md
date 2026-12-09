# Tasks

A signed-in user creates a task, marks it done, filters the list, and deletes the task. The stats row (`Tasks`, `Done`, `Progress`) follows every change.

## Sub-features

- `task-create` opens the composer and saves a task.
- `task-toggle` marks a task done by clicking its title.
- `task-filter` switches between `All`, `Active` and `Done`.
- `task-delete` removes a task with its delete button.

## How to get to it (user POV)

- `+ New Task` opens the composer dialog.
- Clicking a task's title toggles it.
- The `All`, `Active` and `Done` buttons filter the list.
- The `✕` button on a row deletes it. Its accessible name is `Delete <title>`.

## Driving it with drive.ts

Preconditions:

- Doctor is clean. `toggle-delete-task` needs the task that `create-task` saved.

- **Create.** Journey `create-task`: `click` `new-task-btn`, `expect` `task-composer-dialog`, `fill` `draft-title-input`, `click` `submit-task-btn`. The title appears, `stat-total` shows `1`, the title is still there after `reload`, and `sql` `SELECT title FROM tasks` returns it.
- **Toggle.** Journey `toggle-delete-task`: `click` the title text. `stat-done` shows `1` and `sql` reads `done = t`.
- **Filter.** `click` `filter-done` shows the task. `click` `filter-active` hides it. `click` `filter-all` restores the list.
- **Delete.** `click` label `Delete Verify the web journey`. The row is gone, `stat-total` shows `0`, and `sql` counts `0` rows.

## Gotchas

- The composer's `Tag` input has a default. The journey leaves it so the row shows `Feature`.
- `stat-total` counts the current user's tasks only. Use `sql` to see every tenant's rows.
- Clicking the title toggles. There is no checkbox element to target.

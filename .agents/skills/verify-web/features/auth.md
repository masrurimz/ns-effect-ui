# Sign up and sign in

A new user creates an account with email and password and lands on the task list. A returning user signs in with the same credentials. The session token survives a page reload.

## Sub-features

- `auth-sign-up` creates the account and a personal root org with a chair seat.
- `auth-sign-in` signs in an existing account.
- `auth-session` keeps the user signed in across a reload.

## How to get to it (user POV)

- Open the web origin while signed out. The sign-in screen shows two mode buttons, `Sign in` and `Sign up`.

## Driving it with drive.ts

Preconditions:

- Doctor is clean. For sign-in, `create-task` already created `verify@example.com`.

- **Sign up.** `create-task` steps 1 to 7: `click` `auth-mode-sign-up`, `fill` `email-input` and `password-input`, `click` `submit-auth-btn`. The task list appears (`new-task-btn` visible, `stat-total` shows `0`).
- **Sign in.** `toggle-delete-task` steps 1 to 6: `click` `auth-mode-sign-in`, same inputs. The user's task is listed.
- **Session.** `create-task` step 17 reloads and the task list is still shown without a sign-in screen.

## Gotchas

- Sign-up with an email that already exists stays on the auth screen. On a reused run, `create-task` fails at step 7 for that reason. Start a new run.
- Auth errors render in `auth-error`. Add an `expect` on it when you test a failure path.

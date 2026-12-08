import { TasksRepo } from "@ns-effect-ui/db";
import { can, CurrentUser, Forbidden } from "@ns-effect-ui/domain";
import type { Action, Priority } from "@ns-effect-ui/domain";
import { Effect } from "effect";

const ownerFor = Effect.fn("ownerFor")(function* ownerFor(action: Action) {
  const subject = yield* CurrentUser;

  if (!can(subject, action)) {
    return yield* new Forbidden({
      decisionId: subject.id,
      message: "Forbidden",
      rules: [`role:${subject.role}`],
    });
  }

  return subject.id;
});

export const listHandler = Effect.fn("tasks.list")(function* listHandler() {
  const repo = yield* TasksRepo;
  return yield* repo.listTasks(yield* ownerFor("task.read"));
});

export const createHandler = Effect.fn("tasks.create")(
  function* createHandler(input: {
    readonly title: string;
    readonly tag: string;
    readonly priority: Priority;
  }) {
    const repo = yield* TasksRepo;
    return yield* repo.createTask(yield* ownerFor("task.create"), input);
  }
);

export const toggleHandler = Effect.fn("tasks.toggle")(function* toggleHandler(
  id: string
) {
  const repo = yield* TasksRepo;
  return yield* repo.toggleTask(yield* ownerFor("task.toggle"), id);
});

export const deleteHandler = Effect.fn("tasks.delete")(function* deleteHandler(
  id: string
) {
  const repo = yield* TasksRepo;
  return yield* repo.deleteTask(yield* ownerFor("task.delete"), id);
});

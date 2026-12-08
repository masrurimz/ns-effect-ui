import { TaskNotFound, TaskSchema } from "@ns-effect-ui/domain";
import type { Priority, Task } from "@ns-effect-ui/domain";
import { Effect, Schema } from "effect";
import { SecureRandom } from "effect/crypto";

import { Database } from "./database.ts";

const decodeTasks = Schema.decodeUnknownEffect(Schema.Array(TaskSchema));

export const listTasks = Effect.fn("db.listTasks")(function* listTasks(
  ownerId: string
) {
  const sql = yield* Database;

  const rows =
    yield* sql`SELECT id, title, tag, priority, done FROM tasks WHERE owner_id = ${ownerId} ORDER BY created_at, id`;

  return yield* decodeTasks(rows);
}, Effect.orDie);

export const createTask = Effect.fn("db.createTask")(function* createTask(
  ownerId: string,
  input: {
    readonly title: string;
    readonly tag: string;
    readonly priority: Priority;
  }
) {
  const sql = yield* Database;
  const random = yield* SecureRandom.SecureRandom;

  const task: Task = {
    done: false,
    id: yield* random.uuidV7(),
    priority: input.priority,
    tag: input.tag,
    title: input.title,
  };

  yield* sql`INSERT INTO tasks (id, owner_id, title, tag, priority, done) VALUES (${task.id}, ${ownerId}, ${task.title}, ${task.tag}, ${task.priority}, false)`;

  return task;
}, Effect.orDie);

export const toggleTask = Effect.fn("db.toggleTask")(function* toggleTask(
  ownerId: string,
  id: string
) {
  const sql = yield* Database;

  const rows =
    yield* sql`UPDATE tasks SET done = NOT done, updated_at = NOW() WHERE id = ${id} AND owner_id = ${ownerId} RETURNING id, title, tag, priority, done`.pipe(
      Effect.flatMap(decodeTasks),
      Effect.orDie
    );

  const [task] = rows;

  if (task === undefined) {
    return yield* new TaskNotFound({ id });
  }

  return task;
});

export const deleteTask = Effect.fn("db.deleteTask")(function* deleteTask(
  ownerId: string,
  id: string
) {
  const sql = yield* Database;

  const rows =
    yield* sql`DELETE FROM tasks WHERE id = ${id} AND owner_id = ${ownerId} RETURNING id`.pipe(
      Effect.orDie
    );

  return yield* rows.length === 0
    ? Effect.fail(new TaskNotFound({ id }))
    : Effect.void;
});

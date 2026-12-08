import { TaskNotFound, TaskSchema } from "@ns-effect-ui/domain";
import type { Priority, Task } from "@ns-effect-ui/domain";
import { and, asc, eq, sql } from "drizzle-orm";
import { Effect, Schema } from "effect";
import { SecureRandom } from "effect/crypto";

import { Database } from "./database.ts";
import { tasks } from "./schema.ts";

const decodeTasks = Schema.decodeUnknownEffect(Schema.Array(TaskSchema));

const taskColumns = {
  done: tasks.done,
  id: tasks.id,
  priority: tasks.priority,
  tag: tasks.tag,
  title: tasks.title,
};

export const listTasks = Effect.fn("db.listTasks")(function* listTasks(
  ownerId: string
) {
  const db = yield* Database;

  const rows = yield* db
    .select(taskColumns)
    .from(tasks)
    .where(eq(tasks.ownerId, ownerId))
    .orderBy(asc(tasks.createdAt), asc(tasks.id));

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
  const db = yield* Database;
  const random = yield* SecureRandom.SecureRandom;

  const task: Task = {
    done: false,
    id: yield* random.uuidV7(),
    priority: input.priority,
    tag: input.tag,
    title: input.title,
  };

  yield* db
    .insert(tasks)
    .values({
      done: task.done,
      id: task.id,
      ownerId,
      priority: task.priority,
      tag: task.tag,
      title: task.title,
    })
    .pipe(Effect.orDie);

  return task;
}, Effect.orDie);

export const toggleTask = Effect.fn("db.toggleTask")(function* toggleTask(
  ownerId: string,
  id: string
) {
  const db = yield* Database;

  const rows = yield* db
    .update(tasks)
    .set({ done: sql`NOT ${tasks.done}`, updatedAt: sql`NOW()` })
    .where(and(eq(tasks.id, id), eq(tasks.ownerId, ownerId)))
    .returning(taskColumns)
    .pipe(Effect.orDie);

  const [task] = yield* decodeTasks(rows).pipe(Effect.orDie);

  if (task === undefined) {
    return yield* new TaskNotFound({ id });
  }

  return task;
});

export const deleteTask = Effect.fn("db.deleteTask")(function* deleteTask(
  ownerId: string,
  id: string
) {
  const db = yield* Database;

  const rows = yield* db
    .delete(tasks)
    .where(and(eq(tasks.id, id), eq(tasks.ownerId, ownerId)))
    .returning({ id: tasks.id })
    .pipe(Effect.orDie);

  return yield* rows.length === 0
    ? Effect.fail(new TaskNotFound({ id }))
    : Effect.void;
});

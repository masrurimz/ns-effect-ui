import { DatabaseError, TaskNotFound, TaskSchema } from "@ns-effect-ui/domain";
import type { Priority, Task } from "@ns-effect-ui/domain";
import { and, asc, eq, sql } from "drizzle-orm";
import { Context, Effect, Layer, Schema } from "effect";
import { SecureRandom } from "effect/crypto";

import { seats } from "../access/schema.ts";
import { Database } from "../database.ts";
import { orgs } from "../orgs/schema.ts";
import { tasks } from "./schema.ts";

const toDatabaseError = (cause: unknown) => new DatabaseError({ cause });

export class TasksRepo extends Context.Service<
  TasksRepo,
  {
    readonly createTask: (
      ownerId: string,
      input: {
        readonly title: string;
        readonly tag: string;
        readonly priority: Priority;
      }
    ) => Effect.Effect<Task, TaskNotFound | DatabaseError>;
    readonly deleteTask: (
      ownerId: string,
      id: string
    ) => Effect.Effect<void, TaskNotFound | DatabaseError>;
    readonly listTasks: (
      ownerId: string
    ) => Effect.Effect<readonly Task[], DatabaseError>;
    readonly toggleTask: (
      ownerId: string,
      id: string
    ) => Effect.Effect<Task, TaskNotFound | DatabaseError>;
  }
>()("db/TasksRepo") {
  static readonly layer = Layer.effect(
    TasksRepo,
    Effect.gen(function* makeTasksRepo() {
      const db = yield* Database;
      const random = yield* SecureRandom.SecureRandom;

      const decodeTasks = Schema.decodeUnknownEffect(Schema.Array(TaskSchema));

      const taskColumns = {
        done: tasks.done,
        id: tasks.id,
        priority: tasks.priority,
        tag: tasks.tag,
        title: tasks.title,
      };

      const listTasks = Effect.fn("db.listTasks")(function* listTasks(
        ownerId: string
      ) {
        const rows = yield* db
          .select(taskColumns)
          .from(tasks)
          .where(eq(tasks.ownerId, ownerId))
          .orderBy(asc(tasks.createdAt), asc(tasks.id))
          .pipe(Effect.mapError(toDatabaseError));

        return yield* decodeTasks(rows).pipe(Effect.mapError(toDatabaseError));
      });

      const createTask = Effect.fn("db.createTask")(function* createTask(
        ownerId: string,
        input: {
          readonly title: string;
          readonly tag: string;
          readonly priority: Priority;
        }
      ) {
        const roots = yield* db
          .select({ id: orgs.id })
          .from(seats)
          .innerJoin(orgs, eq(seats.orgId, orgs.id))
          .where(
            and(
              eq(seats.userId, ownerId),
              eq(seats.roleKey, "chair"),
              sql`${orgs.parentId} IS NULL`
            )
          )
          .pipe(Effect.mapError(toDatabaseError));

        const [root] = roots;

        if (root === undefined) {
          return yield* new DatabaseError({
            cause: new Error("personal org missing"),
          });
        }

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
            orgId: root.id,
            ownerId,
            priority: task.priority,
            tag: task.tag,
            title: task.title,
          })
          .pipe(Effect.mapError(toDatabaseError));

        return task;
      });

      const toggleTask = Effect.fn("db.toggleTask")(function* toggleTask(
        ownerId: string,
        id: string
      ) {
        const rows = yield* db
          .update(tasks)
          .set({ done: sql`NOT ${tasks.done}`, updatedAt: sql`NOW()` })
          .where(and(eq(tasks.id, id), eq(tasks.ownerId, ownerId)))
          .returning(taskColumns)
          .pipe(Effect.mapError(toDatabaseError));

        const [task] = yield* decodeTasks(rows).pipe(
          Effect.mapError(toDatabaseError)
        );

        if (task === undefined) {
          return yield* new TaskNotFound({ id });
        }

        return task;
      });

      const deleteTask = Effect.fn("db.deleteTask")(function* deleteTask(
        ownerId: string,
        id: string
      ) {
        const rows = yield* db
          .delete(tasks)
          .where(and(eq(tasks.id, id), eq(tasks.ownerId, ownerId)))
          .returning({ id: tasks.id })
          .pipe(Effect.mapError(toDatabaseError));

        if (rows.length === 0) {
          return yield* new TaskNotFound({ id });
        }

        return yield* Effect.void;
      });

      return TasksRepo.of({ createTask, deleteTask, listTasks, toggleTask });
    })
  );
}

import { expect, layer } from "@effect/vitest";
import { Effect } from "effect";
import { SecureRandom } from "effect/crypto";

import { Database } from "../src/database.ts";
import { createTask, deleteTask, listTasks, toggleTask } from "../src/tasks.ts";
import { TestPostgres } from "./support/postgres.ts";

layer(TestPostgres.layer, {
  excludeTestServices: true,
  timeout: "120 seconds",
})("tasks queries", (it) => {
  it.effect("creates, lists, toggles and deletes a task for its owner", () =>
    Effect.gen(function* taskLifecycle() {
      const url = yield* (yield* TestPostgres).database;
      yield* Effect.gen(function* queries() {
        const created = yield* createTask("owner-1", {
          priority: "high",
          tag: "Core",
          title: "Write tests",
        });

        expect(yield* listTasks("owner-1")).toEqual([created]);
        expect(yield* listTasks("owner-2")).toEqual([]);
        expect((yield* toggleTask("owner-1", created.id)).done).toBe(true);
        yield* deleteTask("owner-1", created.id);
        expect(yield* listTasks("owner-1")).toEqual([]);
      }).pipe(
        Effect.provide([
          Database.layerFromUrl(url),
          SecureRandom.layerWebCrypto,
        ])
      );
    })
  );

  it.effect(
    "fails with TaskNotFound when another owner toggles or deletes",
    () =>
      Effect.gen(function* foreignOwner() {
        const url = yield* (yield* TestPostgres).database;
        yield* Effect.gen(function* queries() {
          const created = yield* createTask("owner-1", {
            priority: "low",
            tag: "Core",
            title: "Private",
          });

          const toggle = yield* Effect.flip(toggleTask("owner-2", created.id));
          expect(toggle._tag).toBe("TaskNotFound");
          const remove = yield* Effect.flip(deleteTask("owner-2", created.id));
          expect(remove._tag).toBe("TaskNotFound");
        }).pipe(
          Effect.provide([
            Database.layerFromUrl(url),
            SecureRandom.layerWebCrypto,
          ])
        );
      })
  );
});

import { expect, layer } from "@effect/vitest";
import { ConfigProvider, Effect, Layer } from "effect";
import { SecureRandom } from "effect/crypto";

import { Database } from "../src/database.ts";
import { TasksRepo } from "../src/tasks.ts";
import { TestPostgres } from "./support/postgres.ts";

layer(TestPostgres.layer, {
  excludeTestServices: true,
  timeout: "120 seconds",
})("tasks queries", (it) => {
  it.effect("creates, lists, toggles and deletes a task for its owner", () =>
    Effect.gen(function* taskLifecycle() {
      const url = yield* (yield* TestPostgres).database;
      const provider = ConfigProvider.fromEnv({ env: { DATABASE_URL: url } });
      const repoLayer = TasksRepo.layer.pipe(
        Layer.provide(Layer.mergeAll(Database.layer, SecureRandom.layerWebCrypto))
      );
      yield* Effect.gen(function* queries() {
        const repo = yield* TasksRepo;
        const created = yield* repo.createTask("owner-1", {
          priority: "high",
          tag: "Core",
          title: "Write tests",
        });

        expect(yield* repo.listTasks("owner-1")).toEqual([created]);
        expect(yield* repo.listTasks("owner-2")).toEqual([]);
        expect((yield* repo.toggleTask("owner-1", created.id)).done).toBe(true);
        yield* repo.deleteTask("owner-1", created.id);
        expect(yield* repo.listTasks("owner-1")).toEqual([]);
      }).pipe(
        Effect.provide(repoLayer),
        Effect.provideService(ConfigProvider.ConfigProvider, provider)
      );
    })
  );

  it.effect(
    "fails with TaskNotFound when another owner toggles or deletes",
    () =>
      Effect.gen(function* foreignOwner() {
        const url = yield* (yield* TestPostgres).database;
        const provider = ConfigProvider.fromEnv({ env: { DATABASE_URL: url } });
        const repoLayer = TasksRepo.layer.pipe(
          Layer.provide(Layer.mergeAll(Database.layer, SecureRandom.layerWebCrypto))
        );
        yield* Effect.gen(function* queries() {
          const repo = yield* TasksRepo;
          const created = yield* repo.createTask("owner-1", {
            priority: "low",
            tag: "Core",
            title: "Private",
          });

          const toggle = yield* Effect.flip(repo.toggleTask("owner-2", created.id));
          expect(toggle._tag).toBe("TaskNotFound");
          const remove = yield* Effect.flip(repo.deleteTask("owner-2", created.id));
          expect(remove._tag).toBe("TaskNotFound");
        }).pipe(
          Effect.provide(repoLayer),
          Effect.provideService(ConfigProvider.ConfigProvider, provider)
        );
      })
  );
});

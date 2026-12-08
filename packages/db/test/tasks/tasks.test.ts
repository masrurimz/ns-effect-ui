import { expect, layer } from "@effect/vitest";
import { ConfigProvider, Effect, Layer } from "effect";
import { SecureRandom } from "effect/crypto";

import { seats } from "../../src/access/schema.ts";
import { user } from "../../src/auth/schema.ts";
import { Database } from "../../src/database.ts";
import { orgs } from "../../src/orgs/schema.ts";
import { TasksRepo } from "../../src/tasks/tasks.ts";
import { TestPostgres } from "../support/postgres.ts";

const TasksRepoTestLive = TasksRepo.layer.pipe(
  Layer.provide(Layer.mergeAll(Database.layer, SecureRandom.layerWebCrypto))
);

const seedOwner = (userId: string, orgId: string) =>
  Effect.gen(function* seedOwnerRows() {
    const db = yield* Database;

    yield* db
      .insert(user)
      .values({ email: `${userId}@example.com`, id: userId, name: userId });
    yield* db
      .insert(orgs)
      .values({ id: orgId, kind: "personal", name: userId, path: orgId });
    yield* db
      .insert(seats)
      .values({ id: `seat-${orgId}`, orgId, roleKey: "chair", userId });
  });

layer(TestPostgres.layer, {
  excludeTestServices: true,
  timeout: "120 seconds",
})("tasks queries", (it) => {
  it.effect("creates, lists, toggles and deletes a task for its owner", () =>
    Effect.gen(function* taskLifecycle() {
      const url = yield* (yield* TestPostgres).database;
      const provider = ConfigProvider.fromEnv({ env: { DATABASE_URL: url } });

      yield* seedOwner("owner-1", "ownerone").pipe(
        Effect.provide(Database.layer),
        Effect.provideService(ConfigProvider.ConfigProvider, provider)
      );

      yield* Effect.gen(function* queries() {
        const repo = yield* TasksRepo;

        const created = yield* repo.createTask("owner-1", {
          priority: "high",
          tag: "Core",
          title: "Write tests",
        });

        expect(yield* repo.listTasks("owner-2")).toEqual([]);

        const toggled = yield* repo.toggleTask("owner-1", created.id);

        expect(toggled.done).toBe(true);

        const removed = yield* repo.deleteTask("owner-1", created.id);

        expect(removed).toBeUndefined();
        expect(yield* repo.listTasks("owner-1")).toEqual([]);
      }).pipe(
        Effect.provide(TasksRepoTestLive),
        Effect.provideService(ConfigProvider.ConfigProvider, provider)
      );
    })
  );

  it.effect(
    "fails with TaskNotFound when another owner toggles or deletes",
    () =>
      Effect.gen(function* foreignOwner() {
        const url = yield* (yield* TestPostgres).database;

        const provider = ConfigProvider.fromEnv({
          env: { DATABASE_URL: url },
        });

        yield* seedOwner("owner-1", "ownerone").pipe(
          Effect.provide(Database.layer),
          Effect.provideService(ConfigProvider.ConfigProvider, provider)
        );

        yield* Effect.gen(function* queries() {
          const repo = yield* TasksRepo;

          const created = yield* repo.createTask("owner-1", {
            priority: "low",
            tag: "Core",
            title: "Private",
          });

          const toggle = yield* Effect.flip(
            repo.toggleTask("owner-2", created.id)
          );

          expect(toggle._tag).toBe("TaskNotFound");

          const remove = yield* Effect.flip(
            repo.deleteTask("owner-2", created.id)
          );

          expect(remove._tag).toBe("TaskNotFound");
        }).pipe(
          Effect.provide(TasksRepoTestLive),
          Effect.provideService(ConfigProvider.ConfigProvider, provider)
        );
      })
  );
});

import { expect, layer } from "@effect/vitest";
import { Access } from "@ns-effect-ui/contracts";
import {
  AccessRepo,
  Database,
  accessDecisions,
  orgs,
  scopeWhere,
  seats,
  tasks,
  user,
} from "@ns-effect-ui/db";
import { TestPostgres } from "@ns-effect-ui/db/testing";
import { CurrentUser } from "@ns-effect-ui/domain";
import type { ScopeFilter, Subject } from "@ns-effect-ui/domain";
import { and, eq, inArray } from "drizzle-orm";
import { ConfigProvider, DateTime, Effect, Layer } from "effect";
import { SecureRandom } from "effect/crypto";

import { AccessLive } from "../../src/access/access-live.ts";

const subjectOf = (id: string): Subject => ({
  id,
  name: id,
  role: "viewer",
});

const accessAs = (userId: string) =>
  AccessLive.pipe(
    Layer.provide(AccessRepo.layer),
    Layer.provide(SecureRandom.layerWebCrypto),
    Layer.provide(Layer.succeed(CurrentUser, subjectOf(userId)))
  );

const asUser = <A, E, R>(
  userId: string,
  operation: (access: Access["Service"]) => Effect.Effect<A, E, R>
) =>
  Effect.gen(function* runAs() {
    const access = yield* Access;

    return yield* operation(access);
  }).pipe(Effect.provide(accessAs(userId)));

const inTree = <A, E>(self: Effect.Effect<A, E, Database>) =>
  Effect.gen(function* withDatabase() {
    const url = yield* (yield* TestPostgres).database;
    const provider = ConfigProvider.fromEnv({ env: { DATABASE_URL: url } });

    return yield* self.pipe(
      Effect.provide(Database.layer),
      Effect.provideService(ConfigProvider.ConfigProvider, provider)
    );
  });

const task = (id: string, orgId: string, ownerId: string) => ({
  done: false,
  id,
  orgId,
  ownerId,
  priority: "low",
  tag: "core",
  title: id,
});

const since = DateTime.toDateUtc(DateTime.makeUnsafe("2020-01-01T00:00:00Z"));

const seedTree = Effect.gen(function* seedTree() {
  const db = yield* Database;

  yield* db.insert(user).values(
    ["chair", "eastmember", "westmember"].map((id) => ({
      email: `${id}@example.com`,
      id,
      name: id,
    }))
  );

  yield* db.insert(orgs).values([
    { id: "root", kind: "board", name: "Root", parentId: null, path: "root" },
    {
      id: "east",
      kind: "team",
      name: "East",
      parentId: "root",
      path: "root.east",
    },
    {
      id: "west",
      kind: "team",
      name: "West",
      parentId: "root",
      path: "root.west",
    },
  ]);

  yield* db.insert(seats).values([
    {
      id: "seat-chair",
      orgId: "root",
      roleKey: "chair",
      userId: "chair",
      validFrom: since,
    },
    {
      id: "seat-east",
      orgId: "east",
      roleKey: "member",
      userId: "eastmember",
      validFrom: since,
    },
    {
      id: "seat-west",
      orgId: "west",
      roleKey: "member",
      userId: "westmember",
      validFrom: since,
    },
  ]);

  yield* db
    .insert(tasks)
    .values([
      task("task-east-mine", "east", "eastmember"),
      task("task-east-other", "east", "someone"),
      task("task-west", "west", "westmember"),
    ]);
});

const markDone = (id: string) =>
  Effect.gen(function* setTaskDone() {
    const db = yield* Database;

    yield* db.update(tasks).set({ done: true }).where(eq(tasks.id, id));
  });

const toggleMany = (scope: ScopeFilter) =>
  Effect.gen(function* toggleRows() {
    const db = yield* Database;

    const rows = yield* db
      .update(tasks)
      .set({ done: true })
      .where(
        and(scopeWhere(tasks, scope), inArray(tasks.id, [...(scope.ids ?? [])]))
      )
      .returning({ id: tasks.id });

    return rows.map((row) => row.id);
  });

const taskDone = (id: string) =>
  Effect.gen(function* readTaskDone() {
    const db = yield* Database;

    const [row] = yield* db
      .select({ done: tasks.done })
      .from(tasks)
      .where(eq(tasks.id, id));

    return row?.done;
  });

const auditRows = Effect.gen(function* readAuditRows() {
  const db = yield* Database;
  const rows = yield* db.select().from(accessDecisions);

  return rows
    .map((row) => ({
      action: row.action,
      decision: row.decision,
      reasons: row.reasons,
      resourceId: row.resourceId,
      resourceType: row.resourceType,
      subjectId: row.subjectId,
    }))
    .toSorted((a, b) => (a.resourceId ?? "").localeCompare(b.resourceId ?? ""));
});

const visibleTaskIds = (filter: ScopeFilter) =>
  Effect.gen(function* listVisibleTasks() {
    const db = yield* Database;

    const rows = yield* db
      .select({ id: tasks.id })
      .from(tasks)
      .where(scopeWhere(tasks, filter));

    return rows.map((row) => row.id).toSorted();
  });

layer(TestPostgres.layer, {
  excludeTestServices: true,
  timeout: "120 seconds",
})("AccessLive on Postgres", (it) => {
  it.effect("require returns a task that the member's org reads", () =>
    inTree(
      Effect.gen(function* requireAllowed() {
        yield* seedTree;

        const resource = yield* asUser("eastmember", (access) =>
          access.require("task.read", { id: "task-east-mine", type: "Task" })
        );

        expect(resource.id).toBe("task-east-mine");
      })
    )
  );

  it.effect("require fails NotFound for a task the read rule hides", () =>
    inTree(
      Effect.gen(function* requireNotFound() {
        yield* seedTree;

        const error = yield* Effect.flip(
          asUser("eastmember", (access) =>
            access.require("task.read", { id: "task-west", type: "Task" })
          )
        );

        expect(error._tag).toBe("NotFound");
      })
    )
  );

  it.effect(
    "require fails Forbidden when the read is allowed but the delete is not",
    () =>
      inTree(
        Effect.gen(function* requireForbidden() {
          yield* seedTree;

          const error = yield* Effect.flip(
            asUser("eastmember", (access) =>
              access.require("task.delete", {
                id: "task-east-other",
                type: "Task",
              })
            )
          );

          expect(error._tag).toBe("Forbidden");
        })
      )
  );

  it.effect("write changes the row and records the allow with its grant", () =>
    inTree(
      Effect.gen(function* writeAllowed() {
        yield* seedTree;

        yield* asUser("eastmember", (access) =>
          access.write(
            "task.toggle",
            { id: "task-east-mine", type: "Task" },
            undefined,
            () => markDone("task-east-mine")
          )
        );

        expect(yield* taskDone("task-east-mine")).toBe(true);

        expect(yield* auditRows).toEqual([
          {
            action: "task.toggle",
            decision: "allow",
            reasons: ["grant:seat-east:role"],
            resourceId: "task-east-mine",
            resourceType: "Task",
            subjectId: "eastmember",
          },
        ]);
      })
    )
  );

  it.effect("write fails Forbidden, runs no body, and records the denial", () =>
    inTree(
      Effect.gen(function* writeForbidden() {
        yield* seedTree;

        const error = yield* Effect.flip(
          asUser("eastmember", (access) =>
            access.write(
              "task.toggle",
              { id: "task-east-other", type: "Task" },
              undefined,
              () => markDone("task-east-other")
            )
          )
        );

        expect(error._tag).toBe("Forbidden");

        expect(yield* taskDone("task-east-other")).toBe(false);

        expect(yield* auditRows).toEqual([
          {
            action: "task.toggle",
            decision: "deny",
            reasons: ["no_grant"],
            resourceId: "task-east-other",
            resourceType: "Task",
            subjectId: "eastmember",
          },
        ]);
      })
    )
  );

  it.effect(
    "writeMany with one refused row changes no row and records one denial",
    () =>
      inTree(
        Effect.gen(function* writeManyRefused() {
          yield* seedTree;

          const error = yield* Effect.flip(
            asUser("eastmember", (access) =>
              access.writeMany(
                "task.toggle",
                { ids: ["task-east-mine", "task-east-other"] },
                undefined,
                undefined,
                toggleMany
              )
            )
          );

          expect(error._tag).toBe("Forbidden");

          expect(yield* taskDone("task-east-mine")).toBe(false);

          expect(yield* auditRows).toEqual([
            {
              action: "task.toggle",
              decision: "deny",
              reasons: ["bulk:requested:2", "bulk:missing:1"],
              resourceId: null,
              resourceType: "Task",
              subjectId: "eastmember",
            },
          ]);
        })
      )
  );

  it.effect(
    "writeMany records one allow per changed row with the scope grant",
    () =>
      inTree(
        Effect.gen(function* writeManyAllowed() {
          yield* seedTree;

          const changed = yield* asUser("chair", (access) =>
            access.writeMany(
              "task.toggle",
              { ids: ["task-east-mine", "task-west"] },
              undefined,
              undefined,
              toggleMany
            )
          );

          expect([...changed].toSorted()).toEqual([
            "task-east-mine",
            "task-west",
          ]);

          expect(yield* taskDone("task-east-mine")).toBe(true);

          expect(yield* taskDone("task-west")).toBe(true);

          expect(yield* auditRows).toEqual([
            {
              action: "task.toggle",
              decision: "allow",
              reasons: ["grant:seat-chair:role"],
              resourceId: "task-east-mine",
              resourceType: "Task",
              subjectId: "chair",
            },
            {
              action: "task.toggle",
              decision: "allow",
              reasons: ["grant:seat-chair:role"],
              resourceId: "task-west",
              resourceType: "Task",
              subjectId: "chair",
            },
          ]);
        })
      )
  );

  it.effect("filter limits a list to the tasks the member's org reads", () =>
    inTree(
      Effect.gen(function* filterList() {
        yield* seedTree;

        const filter = yield* asUser("eastmember", (access) =>
          access.filter("task.read")
        );

        expect(yield* visibleTaskIds(filter)).toEqual([
          "task-east-mine",
          "task-east-other",
        ]);
      })
    )
  );
});

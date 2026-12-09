import { expect, layer } from "@effect/vitest";
import type { Override, ResourceValue, Seat } from "@ns-effect-ui/domain";
import {
  hierarchy,
  model,
  orgId,
  placement,
  roleName,
  seatId,
  subjectId,
  userSubject,
} from "@ns-effect-ui/domain";
import { and, inArray } from "drizzle-orm";
import { ConfigProvider, DateTime, Effect } from "effect";

import { roleOverrides, seats } from "../../src/access/schema.ts";
import { scopeWhere } from "../../src/access/scope-where.ts";
import { user } from "../../src/auth/schema.ts";
import { Database } from "../../src/database.ts";
import { orgKinds, orgPaths, orgs } from "../../src/orgs/schema.ts";
import { tasks } from "../../src/tasks/schema.ts";
import { TestPostgres } from "../support/postgres.ts";

const runs = 25;

const envInteger = (name: string, fallback: number): number => {
  const raw = process.env[name];

  if (raw === undefined) {
    return fallback;
  }

  const value = Number(raw);

  if (!Number.isInteger(value) || value < 0) {
    throw new Error(`${name} must be a non-negative integer`);
  }

  return value;
};

const randomCampaign = process.env.SCOPE_ORACLE_RANDOM === "1";

const seedBase = randomCampaign
  ? (crypto.getRandomValues(new Uint32Array(1))[0] ?? 0) % 1_000_000_000
  : envInteger("SCOPE_ORACLE_SEED", 0);

const onlyRun =
  process.env.SCOPE_ORACLE_RUN === undefined
    ? undefined
    : envInteger("SCOPE_ORACLE_RUN", 0);

const runList =
  onlyRun === undefined
    ? Array.from({ length: runs }, (_, run) => run)
    : [onlyRun];

const roles = ["chair", "officer", "member"];

const overrideScopes: readonly Override["scope"][] = [
  "self",
  "own_org",
  "subtree",
];

const actions = ["task.read", "task.toggle", "task.delete"] as const;

const now = DateTime.makeUnsafe("2026-12-08T00:00:00Z");

const random = (seed: number) => {
  let state = seed;

  return (bound: number): number => {
    state =
      Math.abs(Math.imul(state, 1_664_525) + 1_013_904_223) % 4_294_967_296;

    return Math.floor(state / 256) % bound;
  };
};

const choose = <T>(items: readonly T[], index: number): T => {
  const item = items[index % items.length];

  if (item === undefined) {
    throw new Error("cannot choose from an empty list");
  }

  return item;
};

interface TreeNode {
  readonly id: string;
  readonly parentId: string | null;
  readonly path: string;
}

interface Tree {
  readonly nodes: readonly TreeNode[];
  readonly users: readonly string[];
  readonly seatRows: readonly {
    readonly id: string;
    readonly node: TreeNode;
    readonly role: string;
    readonly user: string;
  }[];
  readonly overrides: readonly Override[];
  readonly taskRows: readonly {
    readonly done: boolean;
    readonly id: string;
    readonly node: TreeNode;
    readonly owner: string;
  }[];
}

const buildTree = (run: number): Tree => {
  const draw = random(seedBase + run + 1);
  const prefix = `r${run}`;
  const nodes: TreeNode[] = [];

  for (let index = 0; index < 1 + draw(7); index += 1) {
    const parent =
      index === 0 || draw(4) === 0
        ? undefined
        : choose(nodes, draw(nodes.length));

    const id = `${prefix}o${index}`;

    nodes.push({
      id,
      parentId: parent?.id ?? null,
      path: parent === undefined ? id : `${parent.path}.${id}`,
    });
  }

  const users = [0, 1, 2].map((index) => `${prefix}u${index}`);

  const seatRows = [
    ...new Map(
      Array.from({ length: 1 + draw(5) }, (_, index) => {
        const seat = {
          id: `${prefix}s${index}`,
          node: choose(nodes, draw(nodes.length)),
          role: choose(roles, draw(roles.length)),
          user: choose(users, draw(users.length)),
        };

        return [`${seat.user}|${seat.node.id}|${seat.role}`, seat];
      })
    ).values(),
  ];

  const overrideRows = new Map<string, Override>();
  const overrideCount = draw(3);

  for (let index = 0; index < overrideCount; index += 1) {
    const node = choose(nodes, draw(nodes.length));
    const role = choose(roles, draw(roles.length));
    const action = choose(actions, draw(actions.length));
    const scope = choose(overrideScopes, draw(overrideScopes.length));

    overrideRows.set(`${node.id}|${role}|${action}`, {
      action,
      orgId: orgId(node.id),
      role: roleName(role),
      scope,
    });
  }

  const taskRows = Array.from({ length: 1 + draw(6) }, (_, index) => ({
    done: draw(2) === 1,
    id: `${prefix}t${index}`,
    node: choose(nodes, draw(nodes.length)),
    owner: choose(users, draw(users.length)),
  }));

  return {
    nodes,
    overrides: [...overrideRows.values()],
    seatRows,
    taskRows,
    users,
  };
};

const domainSeats = (tree: Tree): readonly Seat[] =>
  tree.seatRows.map((seat) => ({
    id: seatId(seat.id),
    orgId: orgId(seat.node.id),
    placements: [placement("ledger", seat.node.path)],
    role: roleName(seat.role),
    userId: subjectId(seat.user),
    validFrom: DateTime.makeUnsafe("2020-01-01T00:00:00Z"),
  }));

const resourceOf = (task: Tree["taskRows"][number]): ResourceValue => ({
  facts: { done: task.done },
  hierarchy: hierarchy("ledger"),
  id: task.id,
  ownerId: subjectId(task.owner),
  placements: [placement("ledger", task.node.path)],
  type: "Task",
});

const insertTree = (tree: Tree) =>
  Effect.gen(function* insertTreeRows() {
    const db = yield* Database;

    yield* db.insert(user).values(
      tree.users.map((id) => ({
        email: `${id}@example.com`,
        id,
        name: id,
      }))
    );

    yield* db.withTenant(
      "tenant",
      Effect.gen(function* insertTenantTree() {
        yield* db
          .insert(orgKinds)
          .values([{ baseKind: "team", id: "team", tenantId: "tenant" }])
          .onConflictDoNothing();
        yield* db.insert(orgs).values(
          tree.nodes.map((node) => ({
            id: node.id,
            kindId: "team",
            name: node.id,
            tenantId: "tenant",
          }))
        );
        yield* db.insert(orgPaths).values(
          tree.nodes.flatMap((node) => [
            {
              hierarchy: "ledger",
              orgId: node.id,
              path: node.path,
              tenantId: "tenant",
            },
          ])
        );

        yield* db.insert(seats).values(
          tree.seatRows.map((seat) => ({
            id: seat.id,
            orgId: seat.node.id,
            roleKey: seat.role,
            tenantId: "tenant",
            userId: seat.user,
            validFrom: DateTime.toDateUtc(
              DateTime.makeUnsafe("2020-01-01T00:00:00Z")
            ),
          }))
        );

        if (tree.overrides.length > 0) {
          yield* db.insert(roleOverrides).values(
            tree.overrides.map((override) => ({
              action: override.action,
              orgId: override.orgId,
              roleKey: override.role,
              scope: override.scope,
              tenantId: "tenant",
            }))
          );
        }

        yield* db.insert(tasks).values(
          tree.taskRows.map((task) => ({
            done: task.done,
            id: task.id,
            ledgerPath: task.node.path,
            orgId: task.node.id,
            ownerId: task.owner,
            priority: "low",
            tag: "core",
            tenantId: "tenant",
            title: task.id,
          }))
        );
      })
    );
  });

const checkRun = (run: number) =>
  Effect.gen(function* checkOneRun() {
    const tree = buildTree(run);
    const db = yield* Database;

    yield* insertTree(tree);

    const ids = tree.taskRows.map((task) => task.id);

    for (const userId of tree.users) {
      const grants = model.compileGrants(
        domainSeats(tree),
        tree.overrides,
        now,
        userSubject(userId)
      );

      for (const action of actions) {
        const decided = tree.taskRows
          .filter(
            (task) =>
              model.check(grants, [{ action, resource: resourceOf(task) }])[0]
                ?.allowed === true
          )
          .map((task) => task.id)
          .toSorted();

        const filter = model.scopeFilter(grants, action);

        const visible = yield* db.withTenant(
          "tenant",
          db
            .select({ id: tasks.id })
            .from(tasks)
            .where(and(inArray(tasks.id, ids), scopeWhere(tasks, filter)))
        );

        expect(visible.map((row) => row.id).toSorted()).toEqual(decided);
      }
    }
  });

const calibrationRun = (run: number) =>
  Effect.gen(function* checkCalibrationRun() {
    const tree = buildTree(run);

    const db = yield* Database;

    yield* insertTree(tree);

    const ids = tree.taskRows.map((task) => task.id);

    let mismatches = 0;

    for (const userId of tree.users) {
      const grants = model.compileGrants(
        domainSeats(tree),
        tree.overrides,
        now,
        userSubject(userId)
      );

      const decided = tree.taskRows
        .filter(
          (task) =>
            model.check(grants, [
              { action: "task.read", resource: resourceOf(task) },
            ])[0]?.allowed === true
        )
        .map((task) => task.id)
        .toSorted();

      const visible = yield* db.withTenant(
        "tenant",
        db.select({ id: tasks.id }).from(tasks).where(inArray(tasks.id, ids))
      );

      if (
        JSON.stringify(visible.map((row) => row.id).toSorted()) !==
        JSON.stringify(decided)
      ) {
        mismatches += 1;
      }
    }

    return mismatches;
  });

layer(TestPostgres.layer, {
  excludeTestServices: true,
  timeout: "120 seconds",
})("scopeWhere agrees with decide", (it) => {
  it.effect(
    "returns the rows decide allows on random org trees",
    () =>
      Effect.gen(function* checkTrees() {
        const url = yield* (yield* TestPostgres).database;

        const provider = ConfigProvider.fromEnv({
          env: { DATABASE_URL: url },
        });

        if (randomCampaign) {
          yield* Effect.log(`SCOPE_ORACLE_SEED=${seedBase} (random campaign)`);
        }

        yield* Effect.forEach(runList, checkRun, { discard: true }).pipe(
          Effect.provide(Database.layer),
          Effect.provideService(ConfigProvider.ConfigProvider, provider)
        );
      }),
    120_000
  );

  it.effect(
    "rejects an allow-all filter that ignores scope",
    () =>
      Effect.gen(function* calibrateChecker() {
        const url = yield* (yield* TestPostgres).database;

        const provider = ConfigProvider.fromEnv({
          env: { DATABASE_URL: url },
        });

        const counts = yield* Effect.forEach(runList, calibrationRun, {
          discard: false,
        }).pipe(
          Effect.provide(Database.layer),
          Effect.provideService(ConfigProvider.ConfigProvider, provider)
        );

        let mismatches = 0;

        for (const count of counts) {
          mismatches += count;
        }

        expect(mismatches).toBeGreaterThan(0);
      }),
    120_000
  );
});

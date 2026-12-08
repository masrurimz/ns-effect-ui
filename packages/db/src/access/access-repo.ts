import type { Override, ResourceValue, Seat } from "@ns-effect-ui/domain";
import {
  DatabaseError,
  hierarchy,
  orgId,
  placement,
  roleName,
  seatId,
  subjectId,
} from "@ns-effect-ui/domain";
import { eq, inArray } from "drizzle-orm";
import { Context, DateTime, Effect, Layer, Schema } from "effect";

import { Database } from "../database.ts";
import { orgs } from "../orgs/schema.ts";
import { tasks } from "../tasks/schema.ts";
import { roleOverrides, seats } from "./schema.ts";

export interface AccessRef {
  readonly id: string;
  readonly type: string;
  readonly hierarchy?: string | undefined;
}

const toDatabaseError = (cause: unknown) => new DatabaseError({ cause });

const toSeat = (
  row: typeof seats.$inferSelect,
  orgPath: string,
  orgEndsAt: Date | null
): Seat => ({
  id: seatId(row.id),
  orgEndsAt:
    orgEndsAt === null
      ? undefined
      : DateTime.makeUnsafe(orgEndsAt.toISOString()),
  orgId: orgId(row.orgId),
  placements: [placement("ledger", orgPath)],
  role: roleName(row.roleKey),
  userId: subjectId(row.userId),
  validFrom: DateTime.makeUnsafe(row.validFrom.toISOString()),
  validTo:
    row.validTo === null
      ? undefined
      : DateTime.makeUnsafe(row.validTo.toISOString()),
});

const scopeOf = (value: string): Override["scope"] | undefined => {
  if (value === "self" || value === "own_org" || value === "subtree") {
    return value;
  }

  return undefined;
};

const toOverride = (
  row: typeof roleOverrides.$inferSelect
): Override | undefined => {
  const scope = scopeOf(row.scope);

  if (scope === undefined) {
    return undefined;
  }

  return {
    action: row.action,
    orgId: orgId(row.orgId),
    role: roleName(row.roleKey),
    scope,
  };
};

const TaskFactRow = Schema.Struct({
  done: Schema.Boolean,
  id: Schema.String,
  orgPath: Schema.String,
  ownerId: Schema.String,
});

const OrgFactRow = Schema.Struct({
  id: Schema.String,
  path: Schema.String,
});

export interface AccessRepoService {
  readonly loadSeats: (
    userId: string
  ) => Effect.Effect<readonly Seat[], DatabaseError>;
  readonly loadOverrides: (
    seats: readonly Seat[]
  ) => Effect.Effect<readonly Override[], DatabaseError>;
  readonly loadFacts: (
    refs: readonly AccessRef[]
  ) => Effect.Effect<readonly ResourceValue[], DatabaseError>;
  readonly loadFactsLocked: (
    refs: readonly AccessRef[]
  ) => Effect.Effect<readonly ResourceValue[], DatabaseError>;
}

export class AccessRepo extends Context.Service<
  AccessRepo,
  AccessRepoService
>()("db/AccessRepo") {
  static readonly layer = Layer.effect(
    AccessRepo,
    Effect.gen(function* makeAccessRepo() {
      const db = yield* Database;

      const loadSeats = Effect.fn("db.loadSeats")(function* loadSeats(
        userId: string
      ) {
        const rows = yield* db
          .select({
            endsAt: orgs.endsAt,
            path: orgs.path,
            seat: seats,
          })
          .from(seats)
          .innerJoin(orgs, eq(seats.orgId, orgs.id))
          .where(eq(seats.userId, userId))
          .pipe(Effect.mapError(toDatabaseError));

        return rows.map((row) => toSeat(row.seat, row.path, row.endsAt));
      });

      const loadOverrides = Effect.fn("db.loadOverrides")(
        function* loadOverrides(seatList: readonly Seat[]) {
          const orgIds = [...new Set(seatList.map((seat) => seat.orgId))];

          if (orgIds.length === 0) {
            return [];
          }

          const rows = yield* db
            .select()
            .from(roleOverrides)
            .where(inArray(roleOverrides.orgId, orgIds))
            .pipe(Effect.mapError(toDatabaseError));

          const filtered = rows.filter((row) =>
            seatList.some(
              (seat) => seat.orgId === row.orgId && seat.role === row.roleKey
            )
          );

          return filtered.flatMap((row) => {
            const override = toOverride(row);

            return override === undefined ? [] : [override];
          });
        }
      );

      const taskFacts = (ids: readonly string[], lock: boolean) => {
        const query = db
          .select({
            done: tasks.done,
            id: tasks.id,
            orgPath: orgs.path,
            ownerId: tasks.ownerId,
          })
          .from(tasks)
          .innerJoin(orgs, eq(tasks.orgId, orgs.id))
          .where(inArray(tasks.id, ids));

        return lock ? query.for("update") : query;
      };

      const orgFacts = (ids: readonly string[], lock: boolean) => {
        const query = db
          .select({ id: orgs.id, path: orgs.path })
          .from(orgs)
          .where(inArray(orgs.id, ids));

        return lock ? query.for("update") : query;
      };

      const loadFactsWith = Effect.fn("db.loadFacts")(function* loadFacts(
        refs: readonly AccessRef[],
        lock: boolean
      ) {
        const taskIds = refs.flatMap((ref) =>
          ref.type === "Task" ? [ref.id] : []
        );

        const orgIds = refs.flatMap((ref) =>
          ref.type === "Org" ? [ref.id] : []
        );

        const hierarchyByOrgId = new Map(
          refs.flatMap((ref) =>
            ref.type === "Org"
              ? [[ref.id, ref.hierarchy ?? "ledger"] as const]
              : []
          )
        );

        const values: ResourceValue[] = [];

        if (taskIds.length > 0) {
          const rows = yield* taskFacts(taskIds, lock).pipe(
            Effect.mapError(toDatabaseError)
          );

          for (const row of rows) {
            const decoded = yield* Schema.decodeUnknownEffect(TaskFactRow)(
              row
            ).pipe(Effect.mapError(toDatabaseError));

            values.push({
              facts: { done: decoded.done },
              hierarchy: hierarchy("ledger"),
              id: decoded.id,
              ownerId: subjectId(decoded.ownerId),
              placements: [placement("ledger", decoded.orgPath)],
              type: "Task",
            });
          }
        }

        if (orgIds.length > 0) {
          const rows = yield* orgFacts(orgIds, lock).pipe(
            Effect.mapError(toDatabaseError)
          );

          for (const row of rows) {
            const decoded = yield* Schema.decodeUnknownEffect(OrgFactRow)(
              row
            ).pipe(Effect.mapError(toDatabaseError));

            const hierarchyName = hierarchyByOrgId.get(decoded.id) ?? "ledger";

            values.push({
              facts: {},
              hierarchy: hierarchy(hierarchyName),
              id: decoded.id,
              placements: [placement(hierarchyName, decoded.path)],
              type: "Org",
            });
          }
        }

        return values;
      });

      return AccessRepo.of({
        loadFacts: (refs) => loadFactsWith(refs, false),
        loadFactsLocked: (refs) => loadFactsWith(refs, true),
        loadOverrides,
        loadSeats,
      });
    })
  );

  static layerTest(
    facts: {
      readonly seats?: readonly Seat[];
      readonly overrides?: readonly Override[];
      readonly resources?: readonly ResourceValue[];
    } = {}
  ): Layer.Layer<AccessRepo> {
    const match = (refs: readonly AccessRef[]) =>
      (facts.resources ?? []).filter((resource) =>
        refs.some((ref) => ref.id === resource.id && ref.type === resource.type)
      );

    return Layer.succeed(AccessRepo, {
      loadFacts: (refs) => Effect.succeed(match(refs)),
      loadFactsLocked: (refs) => Effect.succeed(match(refs)),
      loadOverrides: () => Effect.succeed(facts.overrides ?? []),
      loadSeats: () => Effect.succeed(facts.seats ?? []),
    });
  }
}

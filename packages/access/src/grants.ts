import { Array, DateTime, Hash, HashSet, Option, Record } from "effect";
import * as Schema from "effect/Schema";

import type { AccessModel, ModelConfig, RoleTable } from "./model.ts";
import {
  OrgIdSchema,
  OrgPathSchema,
  RoleNameSchema,
  ScopeSchema,
  SeatIdSchema,
  SubjectIdSchema,
  compareScopes,
  subjectId,
} from "./scope.ts";
import type { Scope } from "./scope.ts";

export const GrantAnchorSchema = Schema.Struct({
  kind: Schema.Literals(["org"]),
  path: OrgPathSchema,
});

export type GrantAnchor = typeof GrantAnchorSchema.Type;

export const GrantSchema = Schema.Struct({
  action: Schema.String,
  anchor: GrantAnchorSchema,
  scope: ScopeSchema,
  seatId: SeatIdSchema,
  source: Schema.Literals(["role", "override"]),
});

export type Grant = typeof GrantSchema.Type;

export const GrantsSchema = Schema.Struct({
  grants: Schema.Array(GrantSchema),
  subjectId: SubjectIdSchema,
  version: Schema.String,
});

export type Grants = typeof GrantsSchema.Type;

export const CompiledGrantsSchema = Schema.Struct({
  grants: Schema.Array(GrantSchema),
  subjectId: SubjectIdSchema,
  unknownActions: Schema.Array(Schema.String),
  unknownRoles: Schema.Array(Schema.String),
  version: Schema.String,
});

export type CompiledGrants = typeof CompiledGrantsSchema.Type;

export const SeatSchema = Schema.Struct({
  id: SeatIdSchema,
  orgEndsAt: Schema.optional(Schema.DateTimeUtc),
  orgId: OrgIdSchema,
  orgPath: OrgPathSchema,
  role: RoleNameSchema,
  userId: SubjectIdSchema,
  validFrom: Schema.DateTimeUtc,
  validTo: Schema.optional(Schema.DateTimeUtc),
});

export type Seat = typeof SeatSchema.Type;

export const OverrideSchema = Schema.Struct({
  action: Schema.String,
  orgId: OrgIdSchema,
  orgPath: Schema.optional(OrgPathSchema),
  role: RoleNameSchema,
  scope: ScopeSchema,
});

export type Override = typeof OverrideSchema.Type;

const validSeat = (seat: Seat, now: DateTime.Utc): boolean => {
  if (DateTime.isGreaterThan(seat.validFrom, now)) {
    return false;
  }

  if (
    seat.validTo !== undefined &&
    DateTime.isGreaterThanOrEqualTo(now, seat.validTo)
  ) {
    return false;
  }

  if (
    seat.orgEndsAt !== undefined &&
    DateTime.isLessThanOrEqualTo(seat.orgEndsAt, now)
  ) {
    return false;
  }

  return true;
};

const grantsVersion = (owner: string, grants: readonly Grant[]): string =>
  String(
    Hash.string(
      JSON.stringify({
        grants: grants.map((grant) => ({
          action: grant.action,
          path: grant.anchor.path,
          scope: grant.scope,
          seatId: grant.seatId,
          source: grant.source,
        })),
        subjectId: owner,
      })
    )
  );

const actionResource = <C extends ModelConfig>(
  model: AccessModel<C>,
  action: string
): string | undefined =>
  Option.getOrUndefined(
    Option.map(
      Record.get(model.config.actions, action),
      (definition) => definition.on
    )
  );

const resourceHasOwner = <C extends ModelConfig>(
  model: AccessModel<C>,
  action: string
): boolean => {
  const resourceName = actionResource(model, action);

  if (resourceName === undefined) {
    return false;
  }

  return Option.getOrElse(
    Option.map(
      Record.get(model.config.resources, resourceName),
      (resource) => resource.owner === true
    ),
    () => false
  );
};

const isLockedOverride = <C extends ModelConfig>(
  model: AccessModel<C>,
  roles: Readonly<Record<string, Readonly<Partial<Record<string, Scope>>>>>,
  override: Override
): boolean => {
  if (override.role === model.ceiling) {
    return true;
  }

  if (HashSet.has(model.locked, override.action)) {
    return true;
  }

  if (override.scope === "tree") {
    return true;
  }

  if (override.scope === "self" && !resourceHasOwner(model, override.action)) {
    return true;
  }

  const chairScope: Scope = roles[model.ceiling]?.[override.action] ?? "none";

  return compareScopes(override.scope, chairScope) > 0;
};

const collectRoleGrants = <C extends ModelConfig>(
  model: AccessModel<C>,
  seat: Seat,
  row: Readonly<Partial<Record<string, Scope>>>,
  grants: Grant[],
  unknownActions: HashSet.HashSet<string>
): HashSet.HashSet<string> => {
  let unknown = unknownActions;

  for (const action of Record.keys(row)) {
    if (!Record.has(model.actions, action)) {
      unknown = HashSet.add(unknown, action);
    }
  }

  for (const action of Record.keys(model.config.actions)) {
    const scope: Scope = row[action] ?? "none";

    if (scope === "none") {
      continue;
    }

    grants.push({
      action,
      anchor: { kind: "org", path: seat.orgPath },
      scope,
      seatId: seat.id,
      source: "role",
    });
  }

  return unknown;
};

const collectOverrideGrants = <C extends ModelConfig>(
  model: AccessModel<C>,
  roles: Readonly<Record<string, Readonly<Partial<Record<string, Scope>>>>>,
  seats: readonly Seat[],
  overrides: readonly Override[],
  now: DateTime.Utc,
  grants: Grant[],
  unknownActions: HashSet.HashSet<string>
): HashSet.HashSet<string> => {
  let unknown = unknownActions;

  for (const seat of seats) {
    if (!validSeat(seat, now)) {
      continue;
    }

    if (!Record.has(roles, seat.role)) {
      continue;
    }

    for (const override of overrides) {
      if (override.orgId !== seat.orgId) {
        continue;
      }

      if (override.orgPath !== undefined && override.orgPath !== seat.orgPath) {
        continue;
      }

      if (override.role !== seat.role) {
        continue;
      }

      if (!Record.has(model.actions, override.action)) {
        unknown = HashSet.add(unknown, override.action);
        continue;
      }

      if (override.scope === "none") {
        continue;
      }

      if (isLockedOverride(model, roles, override)) {
        continue;
      }

      grants.push({
        action: override.action,
        anchor: { kind: "org", path: seat.orgPath },
        scope: override.scope,
        seatId: seat.id,
        source: "override",
      });
    }
  }

  return unknown;
};

export const compileGrants = <C extends ModelConfig>(
  model: AccessModel<C>,
  roles:
    | RoleTable
    | Readonly<Record<string, Readonly<Partial<Record<string, Scope>>>>>,
  seats: readonly Seat[],
  overrides: readonly Override[],
  now: DateTime.Utc,
  owner?: string
): CompiledGrants => {
  let unknownRoles: HashSet.HashSet<string> = HashSet.empty();

  let unknownActions: HashSet.HashSet<string> = HashSet.empty();

  const resolvedSubjectId =
    owner === undefined
      ? Option.getOrElse(
          Option.map(Array.head(seats), (seat) => seat.userId),
          () => subjectId("unknown")
        )
      : subjectId(owner);

  const grants: Grant[] = [];

  for (const seat of seats) {
    if (!validSeat(seat, now)) {
      continue;
    }

    const row = Option.getOrUndefined(Record.get(roles, seat.role));

    if (row === undefined) {
      unknownRoles = HashSet.add(unknownRoles, seat.role);
      continue;
    }

    unknownActions = collectRoleGrants(
      model,
      seat,
      row,
      grants,
      unknownActions
    );
  }

  unknownActions = collectOverrideGrants(
    model,
    roles,
    seats,
    overrides,
    now,
    grants,
    unknownActions
  );

  return {
    grants,
    subjectId: resolvedSubjectId,
    unknownActions: [...unknownActions],
    unknownRoles: [...unknownRoles],
    version: grantsVersion(resolvedSubjectId, grants),
  };
};

export const stripCompiledGrants = (grants: CompiledGrants): Grants => ({
  grants: grants.grants,
  subjectId: grants.subjectId,
  version: grants.version,
});

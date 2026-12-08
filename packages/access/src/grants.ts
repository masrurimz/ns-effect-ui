import { DateTime } from "effect";

import type { AccessModel, ModelConfig, NormalizedRoleTable } from "./model.ts";
import { compareScopes, path } from "./scope.ts";
import type { OrgPath, Scope } from "./scope.ts";

export interface GrantAnchor {
  readonly kind: "org";
  readonly path: OrgPath;
}

export interface Grant<A extends string = string> {
  readonly action: A;
  readonly scope: Scope;
  readonly anchor: GrantAnchor;
  readonly seatId: string;
  readonly source: "role" | "override";
}

export interface Grants {
  readonly subjectId: string;
  readonly version: string;
  readonly grants: readonly Grant[];
}

export interface CompiledGrants extends Grants {
  readonly unknownRoles: readonly string[];
  readonly unknownActions: readonly string[];
}

export interface Seat {
  readonly id: string;
  readonly userId: string;
  readonly orgId: string;
  readonly orgPath: string;
  readonly role: string;
  readonly validFrom: DateTime.Utc;
  readonly validTo?: DateTime.Utc;
  readonly orgEndsAt?: DateTime.Utc;
}

export interface Override {
  readonly orgId: string;
  readonly orgPath?: string;
  readonly role: string;
  readonly action: string;
  readonly scope: Scope;
}

const lockedActions = new Set(["org.create", "org.role.edit"]);

const isLockedAction = (action: string): boolean =>
  lockedActions.has(action) || action.startsWith("org.seat.");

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

const hash = (value: string): string => {
  let result = 0;

  for (let index = 0; index < value.length; index += 1) {
    result = ((result + (value.codePointAt(index) ?? 0)) * 33) % 4_294_967_296;
  }

  return result.toString(16).padStart(8, "0");
};

const grantsVersion = (subjectId: string, grants: readonly Grant[]): string =>
  hash(
    JSON.stringify({
      grants: grants.map((grant) => ({
        action: grant.action,
        path: grant.anchor.path,
        scope: grant.scope,
        seatId: grant.seatId,
        source: grant.source,
      })),
      subjectId,
    })
  );

const actionResource = <C extends ModelConfig>(
  model: AccessModel<C>,
  action: string
): string | undefined =>
  Object.entries(model.config.actions).find(
    ([entryAction]) => entryAction === action
  )?.[1].on;

const resourceHasOwner = <C extends ModelConfig>(
  model: AccessModel<C>,
  action: string
): boolean => {
  const resourceName = actionResource(model, action);

  if (resourceName === undefined) {
    return false;
  }

  return (
    Object.entries(model.config.resources).find(
      ([entryResource]) => entryResource === resourceName
    )?.[1].owner === true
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

  if (isLockedAction(override.action)) {
    return true;
  }

  if (override.scope === "tree") {
    return true;
  }

  if (override.scope === "self" && !resourceHasOwner(model, override.action)) {
    return true;
  }

  const chairScope = roles[model.ceiling]?.[override.action] ?? "none";

  return compareScopes(override.scope, chairScope) > 0;
};

const collectRoleGrants = <C extends ModelConfig>(
  model: AccessModel<C>,
  seat: Seat,
  row: Readonly<Partial<Record<string, Scope>>>,
  grants: Grant[],
  unknownActions: Set<string>
): void => {
  for (const action of Object.keys(row)) {
    if (!(action in model.actions)) {
      unknownActions.add(action);
    }
  }

  for (const action of Object.keys(model.config.actions)) {
    const scope = row[action] ?? "none";

    if (scope === "none") {
      continue;
    }

    grants.push({
      action,
      anchor: { kind: "org", path: path(seat.orgPath) },
      scope,
      seatId: seat.id,
      source: "role",
    });
  }
};

const collectOverrideGrants = <C extends ModelConfig>(
  model: AccessModel<C>,
  roles: Readonly<Record<string, Readonly<Partial<Record<string, Scope>>>>>,
  seats: readonly Seat[],
  overrides: readonly Override[],
  now: DateTime.Utc,
  grants: Grant[],
  unknownActions: Set<string>
): void => {
  for (const seat of seats) {
    if (!validSeat(seat, now)) {
      continue;
    }

    if (!(seat.role in roles)) {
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

      if (!(override.action in model.actions)) {
        unknownActions.add(override.action);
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
        anchor: { kind: "org", path: path(seat.orgPath) },
        scope: override.scope,
        seatId: seat.id,
        source: "override",
      });
    }
  }
};

export const compileGrants = <C extends ModelConfig>(
  model: AccessModel<C>,
  roles:
    | NormalizedRoleTable<C, string>
    | Readonly<Record<string, Readonly<Partial<Record<string, Scope>>>>>,
  seats: readonly Seat[],
  overrides: readonly Override[],
  now: DateTime.Utc,
  subjectId?: string
): CompiledGrants => {
  const unknownRoles = new Set<string>();
  const unknownActions = new Set<string>();
  const resolvedSubjectId = subjectId ?? seats[0]?.userId ?? "";
  const grants: Grant[] = [];

  for (const seat of seats) {
    if (!validSeat(seat, now)) {
      continue;
    }

    const row = roles[seat.role];

    if (row === undefined) {
      unknownRoles.add(seat.role);
      continue;
    }

    collectRoleGrants(model, seat, row, grants, unknownActions);
  }

  collectOverrideGrants(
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

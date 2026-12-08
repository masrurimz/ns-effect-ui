import { Order } from "effect";
import * as Schema from "effect/Schema";

export const ScopeSchema = Schema.Literals([
  "none",
  "self",
  "own_org",
  "subtree",
  "tree",
]);

export type Scope = typeof ScopeSchema.Type;

const scopeRanks: Record<Scope, number> = {
  none: 0,
  own_org: 2,
  self: 1,
  subtree: 3,
  tree: 4,
};

const scopeRank = (scope: Scope): number => scopeRanks[scope];

export const scopeOrder = Order.mapInput(Order.Number, scopeRank);

export const OrgIdSchema = Schema.String.check(
  Schema.isPattern(/^[a-z0-9]+$/u)
).pipe(Schema.brand("OrgId"));

export type OrgId = typeof OrgIdSchema.Type;

export const OrgPathSchema = Schema.String.check(
  Schema.isPattern(/^[a-z0-9]+(?:\.[a-z0-9]+)*$/u)
).pipe(Schema.brand("OrgPath"));

export type OrgPath = typeof OrgPathSchema.Type;

export const SubjectIdSchema = Schema.String.check(
  Schema.isPattern(/^[A-Za-z0-9][A-Za-z0-9._-]*$/u)
).pipe(Schema.brand("SubjectId"));

export type SubjectId = typeof SubjectIdSchema.Type;

export const SeatIdSchema = Schema.String.check(
  Schema.isPattern(/^[A-Za-z0-9][A-Za-z0-9._-]*$/u)
).pipe(Schema.brand("SeatId"));

export type SeatId = typeof SeatIdSchema.Type;

export const RoleNameSchema = Schema.String.check(
  Schema.isPattern(/^[a-z][a-z0-9_]*$/u)
).pipe(Schema.brand("RoleName"));

export type RoleName = typeof RoleNameSchema.Type;

export const path = (value: string): OrgPath =>
  Schema.decodeUnknownSync(OrgPathSchema)(value);

export const orgId = (value: string): OrgId =>
  Schema.decodeUnknownSync(OrgIdSchema)(value);

export const subjectId = (value: string): SubjectId =>
  Schema.decodeUnknownSync(SubjectIdSchema)(value);

export const seatId = (value: string): SeatId =>
  Schema.decodeUnknownSync(SeatIdSchema)(value);

export const roleName = (value: string): RoleName =>
  Schema.decodeUnknownSync(RoleNameSchema)(value);

export const pathFromIds = (ids: readonly OrgId[]): OrgPath =>
  path(ids.join("."));

export const pathSegments = (value: string): readonly OrgId[] =>
  value.split(".").map((part) => orgId(part));

export const rootOf = (value: string): OrgId => {
  const [root = ""] = pathSegments(value);

  return orgId(root);
};

export const parentPath = (value: string): OrgPath | undefined => {
  const segments = pathSegments(value);

  if (segments.length < 2) {
    return undefined;
  }

  return pathFromIds(segments.slice(0, -1));
};

export const isWithin = (anchor: string, placement: string): boolean =>
  placement === anchor || placement.startsWith(`${anchor}.`);

export const compareScopes = scopeOrder;

export const scopeAtLeast = Order.isGreaterThanOrEqualTo(scopeOrder);

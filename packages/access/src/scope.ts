import * as Schema from "effect/Schema";

export const ScopeSchema = Schema.Literals([
  "none",
  "self",
  "own_org",
  "subtree",
  "tree",
]);

export type Scope = typeof ScopeSchema.Type;

export const scopeOrder: Readonly<Record<Scope, number>> = {
  none: 0,
  own_org: 2,
  self: 1,
  subtree: 3,
  tree: 4,
};

export const OrgIdSchema = Schema.String.check(
  Schema.isPattern(/^[a-z0-9]+$/u)
).pipe(Schema.brand("OrgId"));

export type OrgId = typeof OrgIdSchema.Type;

export const OrgPathSchema = Schema.String.check(
  Schema.isPattern(/^[a-z0-9]+(?:\.[a-z0-9]+)*$/u)
).pipe(Schema.brand("OrgPath"));

export type OrgPath = typeof OrgPathSchema.Type;

export const path = (value: string): OrgPath =>
  Schema.decodeUnknownSync(OrgPathSchema)(value);

export const orgId = (value: string): OrgId =>
  Schema.decodeUnknownSync(OrgIdSchema)(value);

export const pathFromIds = (ids: readonly OrgId[]): OrgPath =>
  path(ids.join("."));

export const pathSegments = (value: string): readonly OrgId[] =>
  value.split(".").map((part) => orgId(part));

export const rootOf = (value: string): OrgId =>
  orgId(value.split(".")[0] ?? "");

export const parentPath = (value: string): OrgPath | undefined => {
  const segments = pathSegments(value);

  if (segments.length < 2) {
    return undefined;
  }

  return pathFromIds(segments.slice(0, -1));
};

export const isWithin = (anchor: string, placement: string): boolean =>
  placement === anchor || placement.startsWith(`${anchor}.`);

export const compareScopes = (left: Scope, right: Scope): number =>
  scopeOrder[left] - scopeOrder[right];

export const scopeAtLeast = (left: Scope, right: Scope): boolean =>
  compareScopes(left, right) >= 0;

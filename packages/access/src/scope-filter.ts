import type { Grant, Grants } from "./grants.ts";
import type { Forbid, ActionName, ModelConfig } from "./model.ts";
import { isWithin, rootOf } from "./scope.ts";

export interface ScopeFilter<
  C extends ModelConfig = ModelConfig,
  A extends ActionName<C> = ActionName<C>,
> {
  readonly subjectId: string;
  readonly action: A;
  readonly grants: readonly Grant[];
  readonly forbids: readonly Forbid[];
  readonly ids?: readonly string[];
}

const coversGrant = (outer: Grant, inner: Grant): boolean => {
  if (outer.scope === "none") {
    return false;
  }

  if (outer.scope === "tree") {
    return rootOf(outer.anchor.path) === rootOf(inner.anchor.path);
  }

  if (outer.scope === "subtree") {
    return isWithin(outer.anchor.path, inner.anchor.path);
  }

  if (outer.scope === "own_org") {
    return (
      (inner.scope === "self" || inner.scope === "own_org") &&
      outer.anchor.path === inner.anchor.path
    );
  }

  return inner.scope === "self" && outer.anchor.path === inner.anchor.path;
};

const dropCoveredGrants = (grants: readonly Grant[]): readonly Grant[] =>
  grants.filter(
    (grant, index) =>
      !grants.some(
        (other, otherIndex) =>
          otherIndex !== index &&
          coversGrant(other, grant) &&
          (!coversGrant(grant, other) || otherIndex < index)
      )
  );

export const filterGrants = <C extends ModelConfig, A extends ActionName<C>>(
  model: {
    readonly forbids: readonly Forbid[];
  },
  grants: Grants,
  action: A,
  ids?: readonly string[]
): ScopeFilter<C, A> => {
  const matching = grants.grants.filter((grant) => grant.action === action);

  const filter = {
    action,
    forbids: model.forbids.filter((forbid) => forbid.actions.includes(action)),
    grants: dropCoveredGrants(matching),
    subjectId: grants.subjectId,
  };

  return ids === undefined ? filter : { ...filter, ids };
};

import { expectTypeOf, it } from "@effect/vitest";
import {
  Access,
  AuthZenConfigurationSchema,
  AuthZenEvaluationSchema,
  AuthZenEvaluationsRequestSchema,
  compileGrants,
  DeniedSchema,
  formatTrace,
  isWithin,
  orgId,
  path,
  roleName,
  scopeAtLeast,
  ScopeSchema,
  seatId,
  subjectId,
} from "@ns-effect-ui/access";
import type {
  CompiledGrants,
  Decision,
  NoContextAction,
  ResourceValue,
  ScopeForAction,
  Seat,
  WriteAction,
} from "@ns-effect-ui/access";
import { DateTime } from "effect";
import * as Schema from "effect/Schema";
import { describe, expect } from "vitest";

const model = Access.model(
  {
    actions: {
      "org.create": { kind: "create", on: "Org" },
      "org.read": { kind: "read", on: "Org" },
      "org.seat.assign_member": {
        context: Schema.Struct({ targetUserId: Schema.String }),
        kind: "write",
        on: "Org",
      },
      "task.create": { kind: "create", on: "Org" },
      "task.delete": { kind: "write", on: "Task" },
      "task.read": { kind: "read", on: "Task" },
      "task.toggle": { kind: "write", on: "Task" },
    },
    ceiling: "chair",
    locked: ["org.create", "org.seat.assign_member"],
    resources: {
      Org: { read: "org.read" },
      Task: { facts: ["done"], owner: true, read: "task.read" },
    },
  },
  (policy) => ({
    forbids: [
      policy
        .forbid("org.seat.assign_member")
        .named("no-self-seat")
        .when(policy.context("targetUserId").eq(policy.subject("id"))),
    ],
    roles: {
      chair: {
        "org.read": "tree",
        "org.seat.assign_member": "subtree",
        "task.create": "subtree",
        "task.delete": "subtree",
        "task.read": "subtree",
        "task.toggle": "subtree",
      },
      member: {
        "org.read": "tree",
        "task.create": "own_org",
        "task.delete": "self",
        "task.read": "own_org",
        "task.toggle": "self",
      },
    },
  })
);

type Config = typeof model.config;

const { roles } = model;

const now = DateTime.makeUnsafe("2026-12-08T00:00:00Z");

const validFrom = DateTime.makeUnsafe("2026-01-01T00:00:00Z");

const seat = (
  id: string,
  role: string,
  orgPath: string,
  userId = "u1",
  extra: { validTo?: DateTime.Utc; orgEndsAt?: DateTime.Utc } = {}
): Seat => ({
  id: seatId(id),
  orgId: orgId(orgPath.split(".")[0] ?? orgPath),
  orgPath: path(orgPath),
  role: roleName(role),
  userId: subjectId(userId),
  validFrom,
  ...extra,
});

const task = (
  id: string,
  placements: readonly string[],
  ownerId?: string,
  facts?: ResourceValue["facts"]
): ResourceValue => {
  const base: ResourceValue = {
    facts,
    id,
    placements: placements.map((placement) => path(placement)),
    type: "Task",
  };

  return ownerId === undefined
    ? base
    : { ...base, ownerId: subjectId(ownerId) };
};

const org = (id: string, placements: readonly string[]): ResourceValue => ({
  id,
  placements: placements.map((placement) => path(placement)),
  type: "Org",
});

type Action =
  | "org.read"
  | "task.read"
  | "task.toggle"
  | "task.delete"
  | "org.create";

const decide = (
  grants: CompiledGrants,
  action: Action,
  resource: ResourceValue
): Decision => {
  const [decision, ...rest] = model.check(grants, [{ action, resource }]);

  expect(decision).toBeDefined();
  expect(rest).toHaveLength(0);

  return (
    decision ??
    DeniedSchema.make({
      allowed: false,
      decision: false,
      reasons: ["no_grant"],
    })
  );
};

describe("decide", () => {
  it("denies by default", () => {
    const grants = model.compileGrants([seat("s1", "member", "a")], [], now);
    const decision = decide(grants, "task.toggle", task("t1", ["a"], "u2"));
    expect(decision.allowed).toBe(false);
    expect(decision.reasons).toContain("no_grant");
  });

  it("allows via grant and explains it", () => {
    const grants = model.compileGrants([seat("s1", "member", "a")], [], now);

    const decision = model.decide(grants, {
      action: "task.read",
      resource: task("t1", ["a"], "u2"),
      subject: { id: grants.subjectId },
    });

    expect(decision.allowed).toBe(true);
    expect(decision.reasons.join(" ")).toContain("grant:s1:role");
    expect(formatTrace(decision)).toContain("allow");
  });

  it("forbid wins over a grant", () => {
    const grants = model.compileGrants([seat("s1", "chair", "a")], [], now);

    const decision = model.decide(grants, {
      action: "org.seat.assign_member",
      context: { targetUserId: "u1" },
      resource: org("a", ["a"]),
      subject: { id: grants.subjectId },
    });

    expect(decision.allowed).toBe(false);
    expect(decision.reasons).toContain("forbid:no-self-seat");
    expect(formatTrace(decision)).toContain("deny");
  });

  it("missing context denies but a valid context allows", () => {
    const grants = model.compileGrants([seat("s1", "chair", "a")], [], now);

    const allowed = model.decide(grants, {
      action: "org.seat.assign_member",
      context: { targetUserId: "u2" },
      resource: org("a", ["a"]),
      subject: { id: grants.subjectId },
    });

    expect(allowed.allowed).toBe(true);

    const [missing] = model.check(grants, [
      { action: "org.seat.assign_member", resource: org("a", ["a"]) },
    ]);

    expect(missing?.allowed).toBe(false);
    expect(missing?.reasons).toContain("missing_context");
  });

  it("denies when subject does not match the grants", () => {
    const grants = model.compileGrants([seat("s1", "member", "a")], [], now);

    const decision = model.decide(grants, {
      action: "task.read",
      resource: task("t1", ["a"], "u2"),
      subject: { id: subjectId("other") },
    });

    expect(decision.allowed).toBe(false);
  });

  it("a.b does not cover a.bc", () => {
    const grants = model.compileGrants([seat("s1", "chair", "a.b")], [], now);
    expect(
      decide(grants, "task.read", task("t1", ["a.bc"], "u2")).allowed
    ).toBe(false);
    expect(decide(grants, "task.read", task("t2", ["a.b"], "u2")).allowed).toBe(
      true
    );
    expect(
      decide(grants, "task.read", task("t3", ["a.b.c"], "u2")).allowed
    ).toBe(true);
  });

  it("cross-root isolation", () => {
    const grants = model.compileGrants([seat("s1", "chair", "a")], [], now);
    expect(decide(grants, "org.read", org("b", ["b"])).allowed).toBe(false);
    expect(decide(grants, "org.read", org("a", ["a"])).allowed).toBe(true);
  });

  it("ended org seats grant nothing", () => {
    const grants = model.compileGrants(
      [
        seat("s1", "chair", "a", "u1", {
          orgEndsAt: DateTime.makeUnsafe("2026-06-01T00:00:00Z"),
        }),
      ],
      [],
      now
    );

    expect(grants.grants).toEqual([]);
    expect(decide(grants, "task.read", task("t1", ["a"], "u2")).allowed).toBe(
      false
    );
  });

  it("ended seats grant nothing", () => {
    const grants = model.compileGrants(
      [
        seat("s1", "chair", "a", "u1", {
          validTo: DateTime.makeUnsafe("2026-06-01T00:00:00Z"),
        }),
      ],
      [],
      now
    );

    expect(grants.grants).toEqual([]);
  });
});

describe("compileGrants", () => {
  it("overrides never narrow", () => {
    const grants = model.compileGrants(
      [seat("s1", "member", "a")],
      [
        {
          action: "task.read",
          orgId: orgId("a"),
          role: roleName("member"),
          scope: "self",
        },
      ],
      now
    );

    expect(decide(grants, "task.read", task("t1", ["a"], "u2")).allowed).toBe(
      true
    );
  });

  it("lock-breaking overrides change nothing", () => {
    const grants = model.compileGrants(
      [seat("s1", "member", "a")],
      [
        {
          action: "org.create",
          orgId: orgId("a"),
          role: roleName("member"),
          scope: "subtree",
        },
        {
          action: "task.toggle",
          orgId: orgId("a"),
          role: roleName("member"),
          scope: "tree",
        },
        {
          action: "org.read",
          orgId: orgId("a"),
          role: roleName("member"),
          scope: "self",
        },
      ],
      now
    );

    expect(
      grants.grants.find((g) => g.action === "org.create")
    ).toBeUndefined();
    expect(
      grants.grants.find(
        (g) => g.action === "task.toggle" && g.scope === "tree"
      )
    ).toBeUndefined();
    expect(
      grants.grants.find((g) => g.action === "org.read" && g.scope === "self")
    ).toBeUndefined();
  });

  it("no override exceeds the chair scope", () => {
    const grants = model.compileGrants(
      [seat("s1", "member", "a")],
      [
        {
          action: "task.toggle",
          orgId: orgId("a"),
          role: roleName("member"),
          scope: "tree",
        },
        {
          action: "task.toggle",
          orgId: orgId("a"),
          role: roleName("member"),
          scope: "subtree",
        },
      ],
      now
    );

    const overrides = grants.grants.filter(
      (g) => g.action === "task.toggle" && g.source === "override"
    );

    expect(overrides).toHaveLength(1);
    expect(overrides[0]?.scope).toBe("subtree");
  });

  it("unknown roles and actions grant nothing and are reported", () => {
    const grants = model.compileGrants(
      [seat("s1", "ghost", "a"), seat("s2", "member", "a")],
      [
        {
          action: "task.nope",
          orgId: orgId("a"),
          role: roleName("member"),
          scope: "own_org",
        },
      ],
      now
    );

    expect(grants.unknownRoles).toContain("ghost");
    expect(grants.unknownActions).toContain("task.nope");
    expect(grants.grants.every((g) => g.seatId !== "s1")).toBe(true);
  });

  it("an override on the chair role is dropped", () => {
    const grants = model.compileGrants(
      [seat("s1", "chair", "a")],
      [
        {
          action: "task.toggle",
          orgId: orgId("a"),
          role: roleName("chair"),
          scope: "own_org",
        },
      ],
      now
    );

    expect(grants.grants.filter((g) => g.source === "override")).toHaveLength(
      0
    );
  });

  it.prop(
    "overrides never change an allow into a deny",
    [Schema.Literals(["org.create", "task.toggle", "task.read", "org.read"])],
    (values) => {
      const [action] = values;

      const grants = model.compileGrants(
        [seat("s1", "member", "a")],
        [
          {
            action,
            orgId: orgId("a"),
            role: roleName("member"),
            scope: "self",
          },
        ],
        now
      );

      return decide(grants, "task.read", task("t1", ["a"], "u2")).allowed;
    }
  );
});

describe("authorization properties", () => {
  it.prop(
    "an override never narrows a grant",
    [ScopeSchema, Schema.Literals(["a", "a.child", "other"])],
    ([scope, placement]) => {
      const seats = [seat("s1", "member", "a")];
      const baseline = model.compileGrants(seats, [], now);

      const overridden = model.compileGrants(
        seats,
        [
          {
            action: "task.read",
            orgId: orgId("a"),
            role: roleName("member"),
            scope,
          },
        ],
        now
      );

      const resource = task("t1", [placement], "u2");

      if (model.can(baseline, "task.read", resource)) {
        expect(model.can(overridden, "task.read", resource)).toBe(true);
      }
    }
  );

  it.prop(
    "a locked action is never widened by an override",
    [ScopeSchema],
    ([scope]) => {
      const seats = [seat("s1", "member", "a")];
      const baseline = model.compileGrants(seats, [], now);

      const overridden = model.compileGrants(
        seats,
        [
          {
            action: "org.create",
            orgId: orgId("a"),
            role: roleName("member"),
            scope,
          },
        ],
        now
      );

      expect(model.can(overridden, "org.create", org("a", ["a"]))).toBe(
        model.can(baseline, "org.create", org("a", ["a"]))
      );
    }
  );

  it.prop(
    "a subtree grant never matches outside its org path",
    [Schema.Literals(["a.bc", "a.c", "b", "b.a"])],
    ([placement]) => {
      const grants = model.compileGrants([seat("s1", "chair", "a.b")], [], now);
      expect(model.can(grants, "task.read", task("t1", [placement]))).toBe(
        false
      );
    }
  );

  it.prop(
    "a forbid always beats a permit",
    [Schema.Literals(["a", "a.child"])],
    ([placement]) => {
      const grants = model.compileGrants([seat("s1", "chair", "a")], [], now);
      const resource = org("a", [placement]);

      const permitted = model.decide(grants, {
        action: "org.seat.assign_member",
        context: { targetUserId: "u2" },
        resource,
        subject: { id: grants.subjectId },
      });

      const forbidden = model.decide(grants, {
        action: "org.seat.assign_member",
        context: { targetUserId: grants.subjectId },
        resource,
        subject: { id: grants.subjectId },
      });

      expect(permitted.allowed).toBe(true);
      expect(forbidden.allowed).toBe(false);
      expect(forbidden.reasons).toContain("forbid:no-self-seat");
    }
  );
});

describe("scope", () => {
  it.prop(
    "scope order containment",
    [
      Schema.Literals(["none", "self", "own_org", "subtree", "tree"]),
      Schema.Literals(["none", "self", "own_org", "subtree", "tree"]),
    ],
    (values) => {
      const [left, right] = values;

      return scopeAtLeast(left, right) || scopeAtLeast(right, left);
    }
  );

  it("path prefix uses the dot boundary", () => {
    expect(isWithin("a.b", "a.bc")).toBe(false);
    expect(isWithin("a.b", "a.b.c")).toBe(true);
    expect(isWithin("a.b", "a.b")).toBe(true);
  });
});

describe("second pass", () => {
  it("distinguishes Forbidden from NotFound inputs", () => {
    const grants = model.compileGrants([seat("s1", "member", "a")], [], now);

    const denied = model.decide(grants, {
      action: "task.toggle",
      resource: task("t1", ["a"], "u2"),
      subject: { id: grants.subjectId },
    });

    expect(denied.allowed).toBe(false);

    const read = model.secondPass(grants, {
      action: "task.toggle",
      resource: task("t1", ["a"], "u2"),
      subject: { id: grants.subjectId },
    });

    expect(read.allowed).toBe(true);

    const hidden = model.secondPass(grants, {
      action: "task.toggle",
      resource: task("t2", ["b"], "u2"),
      subject: { id: grants.subjectId },
    });

    expect(hidden.allowed).toBe(false);
  });

  it("can answers the client without a server call", () => {
    const grants = model.compileGrants([seat("s1", "member", "a")], [], now);
    expect(model.can(grants, "task.read", task("t1", ["a"], "u2"))).toBe(true);
    expect(model.can(grants, "task.toggle", task("t1", ["a"], "u2"))).toBe(
      false
    );
  });
});

describe("scope filter", () => {
  it("returns grants for the action and forbids for the action", () => {
    const grants = model.compileGrants([seat("s1", "chair", "a")], [], now);
    const filter = model.scopeFilter(grants, "task.read");
    expect(filter.subjectId).toBe("u1");
    expect(filter.grants.every((g) => g.action === "task.read")).toBe(true);
    expect(filter.forbids.map((f) => f.name)).not.toContain("no-self-seat");
  });

  it("drops grants covered by a wider grant", () => {
    const grants = model.compileGrants(
      [seat("s1", "member", "a"), seat("s2", "chair", "a")],
      [],
      now
    );

    const filter = model.scopeFilter(grants, "task.read");
    expect(filter.grants).toHaveLength(1);
    expect(filter.grants[0]?.scope).toBe("subtree");
  });
});

describe("AuthZEN schemas", () => {
  const evaluation = {
    action: { name: "task.read" },
    resource: { id: "t1", type: "Task" },
    subject: { id: "u1" },
  };

  it("round-trips the evaluation example", () => {
    const decoded = Schema.decodeUnknownSync(AuthZenEvaluationSchema)(
      evaluation
    );

    expect(Schema.encodeSync(AuthZenEvaluationSchema)(decoded)).toEqual(
      evaluation
    );
  });

  it("round-trips the evaluations batch with semantics", () => {
    const batch = {
      evaluations: [evaluation],
      options: { evaluations_semantic: "all" as const },
    };

    const decoded = Schema.decodeUnknownSync(AuthZenEvaluationsRequestSchema)(
      batch
    );

    expect(Schema.encodeSync(AuthZenEvaluationsRequestSchema)(decoded)).toEqual(
      batch
    );
  });

  it("round-trips the well-known configuration", () => {
    const configuration = {
      authorization_api: {
        endpoint: "https://api.example.com/access/v1",
        evaluation_endpoint: "https://api.example.com/access/v1/evaluation",
        evaluations_endpoint: "https://api.example.com/access/v1/evaluations",
      },
    };

    const decoded = Schema.decodeUnknownSync(AuthZenConfigurationSchema)(
      configuration
    );

    expect(Schema.encodeSync(AuthZenConfigurationSchema)(decoded)).toEqual(
      configuration
    );
  });
});

describe("type-level rules", () => {
  it("self is not a scope for resources without an owner", () => {
    expectTypeOf<ScopeForAction<Config, "org.read">>().toEqualTypeOf<
      Exclude<"none" | "self" | "own_org" | "subtree" | "tree", "self">
    >();
  });

  it("owner resources accept self", () => {
    expectTypeOf<ScopeForAction<Config, "task.toggle">>().toEqualTypeOf<
      "none" | "self" | "own_org" | "subtree" | "tree"
    >();
  });

  it("write actions are write kind without context", () => {
    expectTypeOf<WriteAction<Config>>().toEqualTypeOf<
      "task.delete" | "task.toggle"
    >();
  });

  it("no-context actions exclude context actions", () => {
    expectTypeOf<NoContextAction<Config>>().toEqualTypeOf<
      | "org.create"
      | "org.read"
      | "task.create"
      | "task.delete"
      | "task.read"
      | "task.toggle"
    >();
  });

  it("decision values carry a boolean", () => {
    const grants = model.compileGrants([seat("s1", "member", "a")], [], now);

    const decision: Decision = model.decide(grants, {
      action: "task.read",
      resource: task("t1", ["a"], "u2"),
      subject: { id: grants.subjectId },
    });

    expectTypeOf(decision.allowed).toEqualTypeOf<boolean>();
  });
});

describe("compileGrants helper", () => {
  it("exposes the standalone compiler", () => {
    const grants = compileGrants(
      model,
      roles,
      [seat("s1", "member", "a")],
      [],
      now
    );

    expect(grants.grants.length).toBeGreaterThan(0);
  });
});

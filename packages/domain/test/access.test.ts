import { describe, expect, it } from "@effect/vitest";
import {
  forbids,
  model,
  orgId,
  path,
  roleName,
  roles,
  seatId,
  subjectId,
} from "@ns-effect-ui/domain";
import type { Seat } from "@ns-effect-ui/domain";
import { DateTime, Effect } from "effect";

const now = DateTime.makeUnsafe("2026-12-08T00:00:00Z");

const validFrom = DateTime.makeUnsafe("2026-01-01T00:00:00Z");

const seat = (
  id: string,
  role: string,
  orgPath: string,
  userId = "u1"
): Seat => ({
  id: seatId(id),
  orgId: orgId(orgPath.split(".")[0] ?? orgPath),
  orgPath: path(orgPath),
  role: roleName(role),
  userId: subjectId(userId),
  validFrom,
});

describe("worked example", () => {
  it("chair of A deletes a task in A.B owned by someone else", () => {
    const grants = model.compileGrants(
      [seat("chair-a", "chair", "a"), seat("member-ab", "member", "a.b")],
      [],
      now
    );

    const decision = model.decide(grants, {
      action: "task.delete",
      resource: {
        id: "t1",
        ownerId: subjectId("u2"),
        placements: [path("a.b")],
        type: "Task",
      },
      subject: { id: subjectId("u1") },
    });

    expect(decision.allowed).toBe(true);
    expect(decision.reasons.join(" ")).toContain("grant:chair-a:role");
  });

  it("member alone cannot delete a task they do not own, but can read it", () => {
    const grants = model.compileGrants(
      [seat("member-ab", "member", "a.b")],
      [],
      now
    );

    const resource = {
      id: "t1",
      ownerId: subjectId("u2"),
      placements: [path("a.b")],
      type: "Task",
    } as const;

    const decision = model.decide(grants, {
      action: "task.delete",
      resource,
      subject: { id: subjectId("u1") },
    });

    expect(decision.allowed).toBe(false);

    const read = model.secondPass(grants, {
      action: "task.delete",
      resource,
      subject: { id: subjectId("u1") },
    });

    expect(read.allowed).toBe(true);
  });
});

describe("no-self-seat forbid", () => {
  it("the domain model carries the named forbid", () => {
    expect(forbids.map((forbid) => forbid.name)).toContain("no-self-seat");
  });

  it("a chair cannot assign themselves", () => {
    const grants = model.compileGrants(
      [seat("chair-a", "chair", "a")],
      [],
      now
    );

    const decision = model.decide(grants, {
      action: "org.seat.assign_member",
      context: { targetUserId: "u1" },
      resource: { id: "a", placements: [path("a")], type: "Org" },
      subject: { id: subjectId("u1") },
    });

    expect(decision.allowed).toBe(false);
    expect(decision.reasons).toContain("forbid:no-self-seat");
  });

  it("a chair can assign someone else", () => {
    const grants = model.compileGrants(
      [seat("chair-a", "chair", "a")],
      [],
      now
    );

    const decision = model.decide(grants, {
      action: "org.seat.assign_member",
      context: { targetUserId: "u2" },
      resource: { id: "a", placements: [path("a")], type: "Org" },
      subject: { id: subjectId("u1") },
    });

    expect(decision.allowed).toBe(true);
  });

  it("missing context denies", () => {
    const grants = model.compileGrants(
      [seat("chair-a", "chair", "a")],
      [],
      now
    );

    const [decision] = model.check(grants, [
      {
        action: "org.seat.assign_member",
        resource: { id: "a", placements: [path("a")], type: "Org" },
      },
    ]);

    expect(decision?.allowed).toBe(false);
    expect(decision?.reasons).toContain("missing_context");
  });
});

describe("role table", () => {
  it("normalizes every action for every role", () => {
    expect(roles.member?.["org.create"]).toBe("none");
    expect(roles.member?.["task.toggle"]).toBe("self");
    expect(roles.chair?.["task.delete"]).toBe("subtree");
  });
});

describe("client can", () => {
  it("answers without a server call", () => {
    const grants = model.compileGrants(
      [seat("member-ab", "member", "a.b")],
      [],
      now
    );

    expect(
      model.can(grants, "task.read", {
        id: "t1",
        ownerId: subjectId("u2"),
        placements: [path("a.b")],
        type: "Task",
      })
    ).toBe(true);
    expect(
      model.can(grants, "task.toggle", {
        id: "t1",
        ownerId: subjectId("u2"),
        placements: [path("a.b")],
        type: "Task",
      })
    ).toBe(false);
    expect(
      model.can(grants, "task.toggle", {
        id: "t1",
        ownerId: subjectId("u1"),
        placements: [path("a.b")],
        type: "Task",
      })
    ).toBe(true);
  });
});

describe("effect integration", () => {
  it.effect("decides inside an Effect", () =>
    Effect.gen(function* program() {
      const grants = model.compileGrants(
        [seat("member-ab", "member", "a.b")],
        [],
        now
      );

      const allowed = yield* Effect.sync(() =>
        model.can(grants, "task.read", {
          id: "t1",
          ownerId: subjectId("u2"),
          placements: [path("a.b")],
          type: "Task",
        })
      );

      expect(allowed).toBe(true);
    })
  );
});

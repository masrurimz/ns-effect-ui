import { Access } from "@ns-effect-ui/access";
import * as Schema from "effect/Schema";

const UserId = Schema.String;

export const model = Access.model(
  {
    actions: {
      "org.create": { kind: "create", on: "Org" },
      "org.read": { kind: "read", on: "Org" },
      "org.role.edit": { kind: "write", on: "Org" },
      "org.seat.assign_chair": { kind: "write", on: "Org" },
      "org.seat.assign_member": {
        context: Schema.Struct({ targetUserId: UserId }),
        kind: "write",
        on: "Org",
      },
      "org.seat.assign_officer": { kind: "write", on: "Org" },
      "org.seat.remove": {
        context: Schema.Struct({ targetUserId: UserId }),
        kind: "write",
        on: "Org",
      },
      "task.create": { kind: "create", on: "Org" },
      "task.delete": { kind: "write", on: "Task" },
      "task.read": { kind: "read", on: "Task" },
      "task.toggle": { kind: "write", on: "Task" },
    },
    ceiling: "chair",
    locked: [
      "org.create",
      "org.role.edit",
      "org.seat.assign_chair",
      "org.seat.assign_member",
      "org.seat.assign_officer",
      "org.seat.remove",
    ],
    resources: {
      Org: { read: "org.read" },
      Task: { facts: ["done"], owner: true, read: "task.read" },
    },
  },
  (policy) => ({
    forbids: [
      policy
        .forbid(
          "org.seat.assign_member",
          "org.seat.assign_officer",
          "org.seat.assign_chair",
          "org.seat.remove"
        )
        .named("no-self-seat")
        .when(policy.context("targetUserId").eq(policy.subject("id"))),
    ],
    roles: {
      chair: {
        "org.create": "subtree",
        "org.read": "tree",
        "org.role.edit": "own_org",
        "org.seat.assign_chair": "subtree",
        "org.seat.assign_member": "subtree",
        "org.seat.assign_officer": "subtree",
        "org.seat.remove": "subtree",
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
      officer: {
        "org.read": "tree",
        "org.seat.assign_member": "own_org",
        "task.create": "own_org",
        "task.delete": "self",
        "task.read": "subtree",
        "task.toggle": "own_org",
      },
    },
  })
);

export const { forbids, roles } = model;

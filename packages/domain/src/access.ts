import { Context } from "effect";
import * as Schema from "effect/Schema";

export const RoleSchema = Schema.Literals(["viewer", "editor", "admin"]);

export type Role = typeof RoleSchema.Type;

export const SubjectSchema = Schema.Struct({
  id: Schema.String,
  name: Schema.String,
  role: RoleSchema,
});

export type Subject = typeof SubjectSchema.Type;

export class CurrentUser extends Context.Service<CurrentUser, Subject>()(
  "domain/CurrentUser"
) {}

export const ActionSchema = Schema.Literals([
  "task.read",
  "task.create",
  "task.toggle",
  "task.delete",
]);

export type Action = typeof ActionSchema.Type;

export const can = (subject: Subject, action: Action): boolean => {
  if (subject.role === "admin") {
    return true;
  }

  if (subject.role === "editor") {
    return action !== "task.delete";
  }

  return action === "task.read";
};

import * as Schema from "effect/Schema";

export class TaskNotFound extends Schema.TaggedError<
  TaskNotFound,
  { readonly brand: unique symbol }
>()("TaskNotFound", { id: Schema.String }, { httpApiStatus: 404 }) {}

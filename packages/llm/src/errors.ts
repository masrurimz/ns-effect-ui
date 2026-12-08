import { Schema } from "effect";

export class LlmError extends Schema.TaggedError<
  LlmError,
  { readonly brand: unique symbol }
>()("LlmError", {
  cause: Schema.Defect(),
}) {}

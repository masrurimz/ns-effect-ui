import { Schema } from "effect";

export class LlmDecodeError extends Schema.TaggedError<
  LlmDecodeError,
  { readonly brand: unique symbol }
>()("LlmDecodeError", {
  cause: Schema.Defect(),
}) {}

import { Schema } from "effect";

export class LlmNetworkError extends Schema.TaggedError<
  LlmNetworkError,
  { readonly brand: unique symbol }
>()("LlmNetworkError", {
  cause: Schema.Defect(),
}) {}

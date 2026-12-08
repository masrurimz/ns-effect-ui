import { Schema } from "effect";

export class LlmHttpError extends Schema.TaggedError<
  LlmHttpError,
  { readonly brand: unique symbol }
>()("LlmHttpError", {
  status: Schema.Number,
}) {}

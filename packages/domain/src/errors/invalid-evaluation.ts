import * as Schema from "effect/Schema";

export class InvalidEvaluation extends Schema.TaggedError<
  InvalidEvaluation,
  { readonly brand: unique symbol }
>()(
  "InvalidEvaluation",
  {
    message: Schema.String,
  },
  { httpApiStatus: 400 }
) {}

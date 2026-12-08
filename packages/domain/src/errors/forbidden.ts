import * as Schema from "effect/Schema";

export class Forbidden extends Schema.TaggedError<
  Forbidden,
  { readonly brand: unique symbol }
>()(
  "Forbidden",
  {
    decisionId: Schema.String,
    message: Schema.String,
    rules: Schema.Array(Schema.String),
  },
  { httpApiStatus: 403 }
) {}

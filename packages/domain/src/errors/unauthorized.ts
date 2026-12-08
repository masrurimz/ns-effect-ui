import * as Schema from "effect/Schema";

export class Unauthorized extends Schema.TaggedError<
  Unauthorized,
  { readonly brand: unique symbol }
>()("Unauthorized", { message: Schema.String }, { httpApiStatus: 401 }) {}

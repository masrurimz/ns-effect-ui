import * as Schema from "effect/Schema";

export class AuthFailure extends Schema.TaggedError<
  AuthFailure,
  { readonly brand: unique symbol }
>()("AuthFailure", { reason: Schema.String }) {}

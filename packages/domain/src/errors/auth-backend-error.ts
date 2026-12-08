import * as Schema from "effect/Schema";

export class AuthBackendError extends Schema.TaggedError<
  AuthBackendError,
  { readonly brand: unique symbol }
>()("AuthBackendError", { cause: Schema.Defect() }, { httpApiStatus: 500 }) {}

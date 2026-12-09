import { Schema } from "effect";

export class TenantSelectionRequired extends Schema.TaggedError<
  TenantSelectionRequired,
  { readonly brand: unique symbol }
>()("TenantSelectionRequired", {}, { httpApiStatus: 400 }) {}

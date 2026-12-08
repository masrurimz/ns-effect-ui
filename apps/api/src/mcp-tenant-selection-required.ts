import { Schema } from "effect";
import { McpSchema } from "effect/ai";

export class McpTenantSelectionRequired extends Schema.Error<
  McpTenantSelectionRequired,
  { readonly brand: unique symbol }
>("McpTenantSelectionRequired")({
  ...McpSchema.McpErrorBase.fields,
  _tag: Schema.tag("McpTenantSelectionRequired"),
  code: Schema.tag(-32_018),
}) {}

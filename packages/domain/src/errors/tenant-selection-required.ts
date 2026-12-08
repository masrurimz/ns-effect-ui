import { Schema } from "effect";

export class TenantSelectionRequired extends Schema.TaggedError<TenantSelectionRequired>()(
  "TenantSelectionRequired",
  {},
  { httpApiStatus: 400 }
) {}

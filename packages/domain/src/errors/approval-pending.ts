import * as Schema from "effect/Schema";

export class ApprovalPending extends Schema.TaggedError<
  ApprovalPending,
  { readonly brand: unique symbol }
>()(
  "ApprovalPending",
  {
    approvalId: Schema.String,
    message: Schema.String,
  },
  { httpApiStatus: 202 }
) {}

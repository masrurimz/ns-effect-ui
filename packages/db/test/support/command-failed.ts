import { Schema } from "effect";

export class CommandFailed extends Schema.TaggedError<
  CommandFailed,
  { readonly brand: unique symbol }
>()("CommandFailed", {
  command: Schema.String,
  exitCode: Schema.Finite,
  stderr: Schema.String,
}) {}

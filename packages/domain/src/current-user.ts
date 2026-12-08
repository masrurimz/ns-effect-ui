import { Context } from "effect";

export class CurrentUser extends Context.Service<
  CurrentUser,
  { readonly id: string }
>()("domain/CurrentUser") {}

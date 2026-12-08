import { Context } from "effect";

export class CurrentUser extends Context.Service<
  CurrentUser,
  {
    readonly id: string;
    readonly principalType?: "User" | "Agent" | undefined;
    readonly agentId?: string | undefined;
    readonly delegatingUserId?: string | undefined;
  }
>()("domain/CurrentUser") {}

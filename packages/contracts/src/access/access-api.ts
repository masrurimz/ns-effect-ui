import { GrantsSchema, TenantSelectionRequired } from "@ns-effect-ui/domain";
import { HttpApiEndpoint, HttpApiGroup } from "effect/http-api";

import { CurrentUserHttp } from "../current-user/current-user.ts";

export const AccessGroup = HttpApiGroup.make("access")
  .add(
    HttpApiEndpoint.get("grants", "/access/grants", {
      error: [TenantSelectionRequired],
      success: GrantsSchema,
    })
  )
  .middleware(CurrentUserHttp);

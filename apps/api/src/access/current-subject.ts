import { AccessRepo, Database } from "@ns-effect-ui/db";
import { CurrentUser, userSubject } from "@ns-effect-ui/domain";
import type { AccessSubject } from "@ns-effect-ui/domain";
import { Context, Effect } from "effect";

import { selectTenant } from "./tenant-selection.ts";

export interface CurrentSubjectService {
  readonly subject: AccessSubject;
  readonly tenantId: string;
}

export class CurrentSubject extends Context.Service<
  CurrentSubject,
  CurrentSubjectService
>()("api/CurrentSubject") {}

export const currentSubject = (requestedTenant?: string) =>
  Effect.gen(function* resolveCurrentSubject() {
    const current = yield* CurrentUser;
    const repo = yield* AccessRepo;
    const members = yield* repo.loadTenantMembers(current.id);
    const tenantId = yield* selectTenant(members, requestedTenant);

    const db = yield* Database;

    const subject = yield* db.withTenant(
      tenantId,
      Effect.gen(function* loadSubject() {
        const [loaded] = yield* repo.loadSubjects([current.id]);

        return loaded ?? userSubject(current.id);
      })
    );

    return CurrentSubject.of({ subject, tenantId });
  });

export const withCurrentSubject = <A, E, R>(
  effect: Effect.Effect<A, E, R>,
  requestedTenant?: string
) =>
  Effect.gen(function* provideCurrentSubject() {
    const resolved = yield* currentSubject(requestedTenant);

    return yield* Effect.provideService(effect, CurrentSubject, resolved);
  });

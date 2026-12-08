import type {
  AccessSubject,
  Delegation,
  Override,
  Placement,
  ResourceValue,
  Seat,
} from "@ns-effect-ui/domain";
import {
  DatabaseError,
  agentSubject,
  hierarchy,
  orgId,
  path,
  placement,
  roleName,
  seatId,
  subjectId,
  userSubject,
} from "@ns-effect-ui/domain";
import { and, asc, desc, eq, gt, inArray, isNull, sql } from "drizzle-orm";
import { Context, DateTime, Effect, Layer, Option, Schema } from "effect";

import { user } from "../auth/schema.ts";
import { currentTenantId, Database } from "../database.ts";
import { invites, orgPaths, orgs } from "../orgs/schema.ts";
import { tasks } from "../tasks/schema.ts";
import {
  accessDecisions,
  agentCredentials,
  agentDelegations,
  agents,
  approvals,
  roleOverrides,
  seats,
} from "./schema.ts";

export interface AccessRef {
  readonly id: string;
  readonly type: string;
  readonly hierarchy?: string | undefined;
}

export type ApprovalRow = typeof approvals.$inferSelect;

export interface TenantMember {
  readonly tenantId: string;
  readonly orgId: string | null;
  readonly roleKey: string | null;
}

export interface AgentRecord {
  readonly id: string;
  readonly tenantId: string;
  readonly ownerUserId: string;
  readonly name: string;
  readonly createdAt: Date;
  readonly disabledAt: Date | null;
}

export interface AgentCredentialRecord {
  readonly id: string;
  readonly tenantId: string;
  readonly agentId: string;
  readonly tokenHash: string;
  readonly createdAt: Date;
  readonly disabledAt: Date | null;
}

export interface DelegationRecord extends Delegation {
  readonly id: string;
  readonly delegatingUserId: string;
}

export interface DelegationInput {
  readonly id: string;
  readonly tenantId: string;
  readonly agentId: string;
  readonly delegatingUserId: string;
  readonly allowedActions: readonly string[];
  readonly anchors: readonly Delegation["anchors"][number][];
  readonly expiresAt: Date;
}

const toDatabaseError = (cause: unknown) => new DatabaseError({ cause });

const toSeat = (
  row: typeof seats.$inferSelect,
  placements: readonly Placement[],
  orgEndsAt: Date | null
): Seat => ({
  id: seatId(row.id),
  orgEndsAt:
    orgEndsAt === null
      ? undefined
      : DateTime.makeUnsafe(orgEndsAt.toISOString()),
  orgId: orgId(row.orgId),
  placements,
  role: roleName(row.roleKey),
  userId: subjectId(row.userId),
  validFrom: DateTime.makeUnsafe(row.validFrom.toISOString()),
  validTo:
    row.validTo === null
      ? undefined
      : DateTime.makeUnsafe(row.validTo.toISOString()),
});

const scopeOf = (value: string): Override["scope"] | undefined => {
  if (
    value === "self" ||
    value === "own_org" ||
    value === "subtree" ||
    value === "tree"
  ) {
    return value;
  }

  return undefined;
};

const toOverride = (
  row: typeof roleOverrides.$inferSelect
): Override | undefined => {
  const scope = scopeOf(row.scope);

  if (scope === undefined) {
    return undefined;
  }

  return {
    action: row.action,
    orgId: orgId(row.orgId),
    role: roleName(row.roleKey),
    scope,
  };
};

const TaskFactRow = Schema.Struct({
  done: Schema.Boolean,
  id: Schema.String,
  ledgerPath: Schema.String,
  ownerId: Schema.String,
});

const OrgFactRow = Schema.Struct({
  endsAt: Schema.NullOr(Schema.Date),
  id: Schema.String,
});

const TenantMemberRow = Schema.Struct({
  org_id: Schema.NullOr(Schema.String),
  role_key: Schema.NullOr(Schema.String),
  tenant_id: Schema.String,
});

const InviteLookupRow = Schema.Struct({
  email: Schema.String,
  expires_at: Schema.Date,
  id: Schema.String,
  inviter_user_id: Schema.String,
  org_id: Schema.String,
  revoked_at: Schema.NullOr(Schema.Date),
  role_key: Schema.String,
  tenant_id: Schema.String,
  used_at: Schema.NullOr(Schema.Date),
});

export interface InviteLookup {
  readonly id: string;
  readonly tenantId: string;
  readonly orgId: string;
  readonly roleKey: string;
  readonly inviterUserId: string;
  readonly email: string;
  readonly expiresAt: Date;
  readonly usedAt: Date | null;
  readonly revokedAt: Date | null;
}

export interface InviteRow {
  readonly id: string;
  readonly tenantId: string;
  readonly targetOrgId: string;
  readonly roleKey: string;
  readonly invitedBy: string;
  readonly email: string;
  readonly expiresAt: Date;
  readonly usedAt: Date | null;
  readonly revokedAt: Date | null;
}

export interface AccessRepoService {
  readonly loadSeats: (
    userId: string,
    lock?: boolean
  ) => Effect.Effect<readonly Seat[], DatabaseError>;
  readonly loadOverrides: (
    seats: readonly Seat[],
    lock?: boolean
  ) => Effect.Effect<readonly Override[], DatabaseError>;
  readonly loadFacts: (
    refs: readonly AccessRef[]
  ) => Effect.Effect<readonly ResourceValue[], DatabaseError>;
  readonly loadFactsLocked: (
    refs: readonly AccessRef[]
  ) => Effect.Effect<readonly ResourceValue[], DatabaseError>;
  readonly loadDelegations: (
    agentId: string
  ) => Effect.Effect<readonly Delegation[], DatabaseError>;
  readonly createAgent: (input: {
    readonly id: string;
    readonly tenantId: string;
    readonly ownerUserId: string;
    readonly name: string;
  }) => Effect.Effect<AgentRecord, DatabaseError>;
  readonly loadAgent: (
    agentId: string
  ) => Effect.Effect<Option.Option<AgentRecord>, DatabaseError>;
  readonly revokeAgent: (input: {
    readonly agentId: string;
    readonly ownerUserId: string;
    readonly tenantId: string;
  }) => Effect.Effect<boolean, DatabaseError>;
  readonly createAgentCredential: (input: {
    readonly id: string;
    readonly tenantId: string;
    readonly agentId: string;
    readonly tokenHash: string;
  }) => Effect.Effect<AgentCredentialRecord, DatabaseError>;
  readonly loadAgentCredentialByTokenHash: (
    tokenHash: string
  ) => Effect.Effect<Option.Option<AgentCredentialRecord>, DatabaseError>;
  readonly loadAgentCredentialById: (
    credentialId: string
  ) => Effect.Effect<Option.Option<AgentCredentialRecord>, DatabaseError>;
  readonly revokeAgentCredential: (input: {
    readonly credentialId: string;
    readonly ownerUserId: string;
    readonly tenantId: string;
  }) => Effect.Effect<boolean, DatabaseError>;
  readonly createDelegation: (
    input: DelegationInput
  ) => Effect.Effect<DelegationRecord, DatabaseError>;
  readonly loadDelegationById: (
    delegationId: string,
    agentId?: string
  ) => Effect.Effect<Option.Option<DelegationRecord>, DatabaseError>;
  readonly revokeDelegation: (input: {
    readonly delegationId: string;
    readonly delegatingUserId: string;
    readonly tenantId: string;
  }) => Effect.Effect<boolean, DatabaseError>;
  readonly createApproval: (input: {
    readonly id: string;
    readonly tenantId: string;
    readonly agentId: string;
    readonly delegationId: string;
    readonly action: string;
    readonly resourceType: string;
    readonly resourceId: string;
    readonly digest: string;
    readonly expiresAt: Date;
  }) => Effect.Effect<ApprovalRow, DatabaseError>;
  readonly loadApproval: (
    approvalId: string
  ) => Effect.Effect<Option.Option<ApprovalRow>, DatabaseError>;
  readonly loadActiveDelegationRecord: (
    agentId: string
  ) => Effect.Effect<Option.Option<DelegationRecord>, DatabaseError>;
  readonly setApprovalApprover: (input: {
    readonly approvalId: string;
    readonly approverId: string;
  }) => Effect.Effect<boolean, DatabaseError>;
  readonly consumeApproval: (input: {
    readonly approvalId: string;
  }) => Effect.Effect<boolean, DatabaseError>;
  readonly loadOrgIdByPath: (
    hierarchy: string,
    path: string
  ) => Effect.Effect<Option.Option<string>, DatabaseError>;
  readonly searchDelegations: (
    delegatingUserId: string
  ) => Effect.Effect<readonly Delegation[], DatabaseError>;
  readonly loadSubjects: (
    ids: readonly string[]
  ) => Effect.Effect<readonly AccessSubject[], DatabaseError>;
  readonly loadTenantMembers: (
    userId: string
  ) => Effect.Effect<readonly TenantMember[], DatabaseError>;
  readonly recordDecision: (input: {
    readonly id: string;
    readonly actorId: string;
    readonly actChain: readonly string[];
    readonly action: string;
    readonly subjectId: string;
    readonly resourceType: string;
    readonly resourceId: string | null;
    readonly decision: "allow" | "deny";
    readonly reasons: readonly string[];
    readonly before: unknown;
    readonly after: unknown;
    readonly approvalId: string | undefined;
  }) => Effect.Effect<void, DatabaseError>;
  readonly lookupInvite: (
    tokenHash: string
  ) => Effect.Effect<Option.Option<InviteLookup>, DatabaseError>;
  readonly lockInviteForAccept: (
    id: string
  ) => Effect.Effect<InviteRow | null, DatabaseError>;
  readonly insertSeat: (input: {
    readonly id: string;
    readonly orgId: string;
    readonly roleKey: string;
    readonly tenantId: string;
    readonly userId: string;
  }) => Effect.Effect<readonly { id: string }[], DatabaseError>;
  readonly markInviteUsed: (id: string) => Effect.Effect<void, DatabaseError>;
}

export class AccessRepo extends Context.Service<
  AccessRepo,
  AccessRepoService
>()("db/AccessRepo") {
  static readonly layer = Layer.effect(
    AccessRepo,
    Effect.gen(function* makeAccessRepo() {
      const db = yield* Database;

      const loadSeats = Effect.fn("db.loadSeats")(function* loadSeats(
        userId: string,
        lock = false
      ) {
        const query = db
          .select({
            endsAt: orgs.endsAt,
            hierarchy: orgPaths.hierarchy,
            path: orgPaths.path,
            seat: seats,
          })
          .from(seats)
          .innerJoin(
            orgs,
            and(eq(seats.tenantId, orgs.tenantId), eq(seats.orgId, orgs.id))
          )
          .innerJoin(
            orgPaths,
            and(
              eq(seats.tenantId, orgPaths.tenantId),
              eq(seats.orgId, orgPaths.orgId)
            )
          )
          .where(eq(seats.userId, userId))
          .orderBy(asc(orgPaths.hierarchy), asc(orgPaths.path));

        const rows =
          lock === true
            ? yield* query.for("share").pipe(Effect.mapError(toDatabaseError))
            : yield* query.pipe(Effect.mapError(toDatabaseError));

        const grouped = new Map<
          string,
          {
            readonly endsAt: Date | null;
            readonly placements: Placement[];
            readonly row: typeof seats.$inferSelect;
          }
        >();

        for (const row of rows) {
          const current = grouped.get(row.seat.id);

          if (current === undefined) {
            grouped.set(row.seat.id, {
              endsAt: row.endsAt,
              placements: [placement(row.hierarchy, row.path)],
              row: row.seat,
            });
          } else {
            current.placements.push(placement(row.hierarchy, row.path));
          }
        }

        return [...grouped.values()].map(({ endsAt, placements, row }) =>
          toSeat(row, placements, endsAt)
        );
      });

      const loadOverrides = Effect.fn("db.loadOverrides")(
        function* loadOverrides(seatList: readonly Seat[], lock = false) {
          const orgIds = [...new Set(seatList.map((seat) => seat.orgId))];

          if (orgIds.length === 0) {
            return [];
          }

          const query = db
            .select()
            .from(roleOverrides)
            .where(inArray(roleOverrides.orgId, orgIds));

          const rows =
            lock === true
              ? yield* query.for("share").pipe(Effect.mapError(toDatabaseError))
              : yield* query.pipe(Effect.mapError(toDatabaseError));

          const filtered = rows.filter((row) =>
            seatList.some(
              (seat) => seat.orgId === row.orgId && seat.role === row.roleKey
            )
          );

          return filtered.flatMap((row) => {
            const override = toOverride(row);

            return override === undefined ? [] : [override];
          });
        }
      );

      const taskFacts = (ids: readonly string[], lock: boolean) => {
        const query = db
          .select({
            done: tasks.done,
            id: tasks.id,
            ledgerPath: tasks.ledgerPath,
            ownerId: tasks.ownerId,
          })
          .from(tasks)
          .where(inArray(tasks.id, ids));

        return lock ? query.for("update") : query;
      };

      const orgFactsWithLock = (ids: readonly string[], lock: boolean) => {
        const query = db
          .select({ endsAt: orgs.endsAt, id: orgs.id })
          .from(orgs)
          .where(inArray(orgs.id, ids));

        return lock ? query.for("update") : query;
      };

      const loadFactsWith = Effect.fn("db.loadFacts")(function* loadFacts(
        refs: readonly AccessRef[],
        lock: boolean
      ) {
        const taskIds = refs.flatMap((ref) =>
          ref.type === "Task" ? [ref.id] : []
        );

        const orgIds = refs.flatMap((ref) =>
          ref.type === "Org" ? [ref.id] : []
        );

        const hierarchyByOrgId = new Map(
          refs.flatMap((ref) =>
            ref.type === "Org"
              ? [[ref.id, ref.hierarchy ?? "ledger"] as const]
              : []
          )
        );

        const values: ResourceValue[] = [];

        if (taskIds.length > 0) {
          const rows = yield* taskFacts(taskIds, lock).pipe(
            Effect.mapError(toDatabaseError)
          );

          for (const row of rows) {
            const decoded = yield* Schema.decodeUnknownEffect(TaskFactRow)(
              row
            ).pipe(Effect.mapError(toDatabaseError));

            values.push({
              facts: { done: decoded.done },
              hierarchy: hierarchy("ledger"),
              id: decoded.id,
              ownerId: subjectId(decoded.ownerId),
              placements: [placement("ledger", decoded.ledgerPath)],
              type: "Task",
            });
          }
        }

        if (orgIds.length > 0) {
          const rows = yield* orgFactsWithLock(orgIds, lock).pipe(
            Effect.mapError(toDatabaseError)
          );

          const pathRows = yield* db
            .select()
            .from(orgPaths)
            .where(inArray(orgPaths.orgId, orgIds))
            .pipe(Effect.mapError(toDatabaseError));

          const pathsByOrg = new Map<
            string,
            { hierarchy: string; path: string }[]
          >();

          for (const p of pathRows) {
            const list = pathsByOrg.get(p.orgId) ?? [];
            list.push({ hierarchy: p.hierarchy, path: p.path });
            pathsByOrg.set(p.orgId, list);
          }

          for (const row of rows) {
            const decoded = yield* Schema.decodeUnknownEffect(OrgFactRow)(
              row
            ).pipe(Effect.mapError(toDatabaseError));

            const hierarchyName = hierarchyByOrgId.get(decoded.id) ?? "ledger";

            const placements = (pathsByOrg.get(decoded.id) ?? []).map((p) =>
              placement(p.hierarchy, p.path)
            );

            values.push({
              facts: {},
              hierarchy: hierarchy(hierarchyName),
              id: decoded.id,
              placements,
              type: "Org",
            });
          }
        }

        return values;
      });

      const loadTenantMembers = Effect.fn("db.loadTenantMembers")(
        function* loadTenantMembers(userId: string) {
          const rows = yield* db
            .execute(sql`SELECT * FROM tenant_members_by_user(${userId})`)
            .pipe(Effect.mapError(toDatabaseError));

          const decoded = yield* Schema.decodeUnknownEffect(
            Schema.Array(TenantMemberRow)
          )(rows.rows).pipe(Effect.mapError(toDatabaseError));

          return decoded.map((row) => ({
            orgId: row.org_id,
            roleKey: row.role_key,
            tenantId: row.tenant_id,
          }));
        }
      );

      const DelegationRow = Schema.Struct({
        allowedActions: Schema.Array(Schema.String),
        anchors: Schema.Array(
          Schema.Struct({ hierarchy: Schema.String, path: Schema.String })
        ),
        expiresAt: Schema.Date,
        revokedAt: Schema.NullOr(Schema.Date),
      });

      const toDelegation = (
        row: typeof agentDelegations.$inferSelect
      ): Effect.Effect<Delegation, DatabaseError> =>
        Effect.gen(function* toDelegationEffect() {
          const decoded = yield* Schema.decodeUnknownEffect(DelegationRow)({
            allowedActions: row.allowedActions,
            anchors: row.anchors,
            expiresAt: row.expiresAt,
            revokedAt: row.revokedAt,
          }).pipe(Effect.mapError(toDatabaseError));

          return {
            allowedActions: decoded.allowedActions,
            anchors: decoded.anchors.map((anchor) => ({
              hierarchy: hierarchy(anchor.hierarchy),
              path: path(anchor.path),
            })),
            expiresAt: DateTime.makeUnsafe(decoded.expiresAt.toISOString()),
            revokedAt:
              decoded.revokedAt === null
                ? undefined
                : DateTime.makeUnsafe(decoded.revokedAt.toISOString()),
          };
        });

      const toDelegationRecord = (
        row: typeof agentDelegations.$inferSelect
      ): Effect.Effect<DelegationRecord, DatabaseError> =>
        Effect.gen(function* toDelegationRecordEffect() {
          return {
            ...(yield* toDelegation(row)),
            delegatingUserId: row.delegatingUserId,
            id: row.id,
          };
        });

      const loadDelegations = Effect.fn("db.loadDelegations")(
        function* loadDelegations(agentId: string) {
          const rows = yield* db
            .select({ delegation: agentDelegations })
            .from(agentDelegations)
            .innerJoin(
              agents,
              and(
                eq(agents.tenantId, agentDelegations.tenantId),
                eq(agents.id, agentDelegations.agentId),
                eq(agents.ownerUserId, agentDelegations.delegatingUserId)
              )
            )
            .where(
              and(
                eq(agentDelegations.agentId, agentId),
                isNull(agentDelegations.revokedAt),
                gt(agentDelegations.expiresAt, sql`now()`)
              )
            )
            .orderBy(desc(agentDelegations.createdAt))
            .pipe(Effect.mapError(toDatabaseError));

          return yield* Effect.all(
            rows.map(({ delegation }) => toDelegation(delegation))
          );
        }
      );

      const searchDelegations = Effect.fn("db.searchDelegations")(
        function* searchDelegations(delegatingUserId: string) {
          const rows = yield* db
            .select({ delegation: agentDelegations })
            .from(agentDelegations)
            .innerJoin(
              agents,
              and(
                eq(agents.tenantId, agentDelegations.tenantId),
                eq(agents.id, agentDelegations.agentId),
                eq(agents.ownerUserId, agentDelegations.delegatingUserId)
              )
            )
            .where(
              and(
                eq(agentDelegations.delegatingUserId, delegatingUserId),
                eq(agents.ownerUserId, delegatingUserId),
                isNull(agentDelegations.revokedAt),
                gt(agentDelegations.expiresAt, sql`now()`)
              )
            )
            .orderBy(desc(agentDelegations.createdAt))
            .pipe(Effect.mapError(toDatabaseError));

          return yield* Effect.all(
            rows.map(({ delegation }) => toDelegation(delegation))
          );
        }
      );

      const createAgent = Effect.fn("db.createAgent")(
        function* createAgent(input: {
          readonly id: string;
          readonly tenantId: string;
          readonly ownerUserId: string;
          readonly name: string;
        }) {
          const [row] = yield* db
            .insert(agents)
            .values({
              id: input.id,
              name: input.name,
              ownerUserId: input.ownerUserId,
              tenantId: input.tenantId,
            })
            .returning()
            .pipe(Effect.mapError(toDatabaseError));

          if (row === undefined) {
            return yield* new DatabaseError({
              cause: new Error("agent creation returned no row"),
            });
          }

          return row;
        }
      );

      const loadAgent = Effect.fn("db.loadAgent")(function* loadAgent(
        agentId: string
      ) {
        const [row] = yield* db
          .select()
          .from(agents)
          .where(eq(agents.id, agentId))
          .limit(1)
          .pipe(Effect.mapError(toDatabaseError));

        return row === undefined ? Option.none() : Option.some(row);
      });

      const revokeAgent = Effect.fn("db.revokeAgent")(
        function* revokeAgent(input: {
          readonly agentId: string;
          readonly ownerUserId: string;
          readonly tenantId: string;
        }) {
          const now = DateTime.toDateUtc(yield* DateTime.now);

          const rows = yield* db
            .update(agents)
            .set({ disabledAt: now })
            .where(
              and(
                eq(agents.id, input.agentId),
                eq(agents.tenantId, input.tenantId),
                eq(agents.ownerUserId, input.ownerUserId),
                isNull(agents.disabledAt)
              )
            )
            .returning({ id: agents.id })
            .pipe(Effect.mapError(toDatabaseError));

          if (rows.length === 0) {
            return false;
          }

          yield* db
            .update(agentCredentials)
            .set({ disabledAt: now })
            .where(
              and(
                eq(agentCredentials.agentId, input.agentId),
                eq(agentCredentials.tenantId, input.tenantId),
                isNull(agentCredentials.disabledAt)
              )
            )
            .pipe(Effect.mapError(toDatabaseError));

          return true;
        }
      );

      const createAgentCredential = Effect.fn("db.createAgentCredential")(
        function* createAgentCredential(input: {
          readonly id: string;
          readonly tenantId: string;
          readonly agentId: string;
          readonly tokenHash: string;
        }) {
          const [row] = yield* db
            .insert(agentCredentials)
            .values({
              agentId: input.agentId,
              id: input.id,
              tenantId: input.tenantId,
              tokenHash: input.tokenHash,
            })
            .returning()
            .pipe(Effect.mapError(toDatabaseError));

          if (row === undefined) {
            return yield* new DatabaseError({
              cause: new Error("agent credential creation returned no row"),
            });
          }

          return row;
        }
      );

      const loadAgentCredentialByTokenHash = Effect.fn(
        "db.loadAgentCredentialByTokenHash"
      )(function* loadAgentCredentialByTokenHash(tokenHash: string) {
        const [row] = yield* db
          .select()
          .from(agentCredentials)
          .where(eq(agentCredentials.tokenHash, tokenHash))
          .limit(1)
          .pipe(Effect.mapError(toDatabaseError));

        return row === undefined ? Option.none() : Option.some(row);
      });

      const loadAgentCredentialById = Effect.fn("db.loadAgentCredentialById")(
        function* loadAgentCredentialById(credentialId: string) {
          const [row] = yield* db
            .select()
            .from(agentCredentials)
            .where(eq(agentCredentials.id, credentialId))
            .limit(1)
            .pipe(Effect.mapError(toDatabaseError));

          return row === undefined ? Option.none() : Option.some(row);
        }
      );

      const revokeAgentCredential = Effect.fn("db.revokeAgentCredential")(
        function* revokeAgentCredential(input: {
          readonly credentialId: string;
          readonly ownerUserId: string;
          readonly tenantId: string;
        }) {
          const rows = yield* db
            .execute(
              sql`UPDATE agent_credentials ac SET disabled_at = now() FROM agents a WHERE ac.id = ${input.credentialId} AND ac.tenant_id = ${input.tenantId} AND a.tenant_id = ac.tenant_id AND a.id = ac.agent_id AND a.owner_user_id = ${input.ownerUserId} AND ac.disabled_at IS NULL RETURNING ac.id`
            )
            .pipe(Effect.mapError(toDatabaseError));

          return rows.rows.length === 1;
        }
      );

      const createDelegation = Effect.fn("db.createDelegation")(
        function* createDelegation(input: DelegationInput) {
          const [row] = yield* db
            .insert(agentDelegations)
            .values({
              agentId: input.agentId,
              allowedActions: [...input.allowedActions],
              anchors: input.anchors.map((anchor) => ({
                hierarchy: anchor.hierarchy,
                path: anchor.path,
              })),
              delegatingUserId: input.delegatingUserId,
              expiresAt: input.expiresAt,
              id: input.id,
              tenantId: input.tenantId,
            })
            .returning()
            .pipe(Effect.mapError(toDatabaseError));

          if (row === undefined) {
            return yield* new DatabaseError({
              cause: new Error("delegation creation returned no row"),
            });
          }

          return yield* toDelegationRecord(row);
        }
      );

      const loadDelegationById = Effect.fn("db.loadDelegationById")(
        function* loadDelegationById(delegationId: string, agentId?: string) {
          const [row] = yield* db
            .select()
            .from(agentDelegations)
            .where(
              agentId === undefined
                ? eq(agentDelegations.id, delegationId)
                : and(
                    eq(agentDelegations.id, delegationId),
                    eq(agentDelegations.agentId, agentId)
                  )
            )
            .limit(1)
            .pipe(Effect.mapError(toDatabaseError));

          return row === undefined
            ? Option.none()
            : Option.some(yield* toDelegationRecord(row));
        }
      );

      const loadOrgIdByPath = Effect.fn("db.loadOrgIdByPath")(
        function* loadOrgIdByPath(hierarchyName: string, orgPath: string) {
          const [row] = yield* db
            .select({ orgId: orgPaths.orgId })
            .from(orgPaths)
            .where(
              and(
                eq(orgPaths.hierarchy, hierarchyName),
                eq(orgPaths.path, orgPath)
              )
            )
            .limit(1)
            .pipe(Effect.mapError(toDatabaseError));

          return row === undefined ? Option.none() : Option.some(row.orgId);
        }
      );

      const revokeDelegation = Effect.fn("db.revokeDelegation")(
        function* revokeDelegation(input: {
          readonly delegationId: string;
          readonly delegatingUserId: string;
          readonly tenantId: string;
        }) {
          const rows = yield* db
            .update(agentDelegations)
            .set({ revokedAt: DateTime.toDateUtc(yield* DateTime.now) })
            .where(
              and(
                eq(agentDelegations.id, input.delegationId),
                eq(agentDelegations.tenantId, input.tenantId),
                eq(agentDelegations.delegatingUserId, input.delegatingUserId),
                isNull(agentDelegations.revokedAt)
              )
            )
            .returning({ id: agentDelegations.id })
            .pipe(Effect.mapError(toDatabaseError));

          return rows.length === 1;
        }
      );

      const loadActiveDelegationRecord = Effect.fn(
        "db.loadActiveDelegationRecord"
      )(function* loadActiveDelegationRecord(agentId: string) {
        const rows = yield* db
          .select({ delegation: agentDelegations })
          .from(agentDelegations)
          .innerJoin(
            agents,
            and(
              eq(agents.tenantId, agentDelegations.tenantId),
              eq(agents.id, agentDelegations.agentId),
              eq(agents.ownerUserId, agentDelegations.delegatingUserId)
            )
          )
          .where(
            and(
              eq(agentDelegations.agentId, agentId),
              isNull(agentDelegations.revokedAt),
              gt(agentDelegations.expiresAt, sql`now()`)
            )
          )
          .orderBy(desc(agentDelegations.createdAt))
          .limit(1)
          .pipe(Effect.mapError(toDatabaseError));

        const [row] = rows;

        return row === undefined
          ? Option.none()
          : Option.some(yield* toDelegationRecord(row.delegation));
      });

      const createApproval = Effect.fn("db.createApproval")(
        function* createApproval(input: {
          readonly id: string;
          readonly tenantId: string;
          readonly agentId: string;
          readonly delegationId: string;
          readonly action: string;
          readonly resourceType: string;
          readonly resourceId: string;
          readonly digest: string;
          readonly expiresAt: Date;
        }) {
          const [row] = yield* db
            .insert(approvals)
            .values({
              action: input.action,
              agentId: input.agentId,
              delegationId: input.delegationId,
              digest: input.digest,
              expiresAt: input.expiresAt,
              id: input.id,
              resourceId: input.resourceId,
              resourceType: input.resourceType,
              tenantId: input.tenantId,
            })
            .returning()
            .pipe(Effect.mapError(toDatabaseError));

          if (row === undefined) {
            return yield* new DatabaseError({
              cause: new Error("approval creation returned no row"),
            });
          }

          return row;
        }
      );

      const loadApproval = Effect.fn("db.loadApproval")(function* loadApproval(
        approvalId: string
      ) {
        const [row] = yield* db
          .select()
          .from(approvals)
          .where(eq(approvals.id, approvalId))
          .limit(1)
          .pipe(Effect.mapError(toDatabaseError));

        return row === undefined ? Option.none() : Option.some(row);
      });

      const setApprovalApprover = Effect.fn("db.setApprovalApprover")(
        function* setApprovalApprover(input: {
          readonly approvalId: string;
          readonly approverId: string;
        }) {
          const rows = yield* db
            .update(approvals)
            .set({ approverId: input.approverId })
            .where(
              and(
                eq(approvals.id, input.approvalId),
                eq(approvals.status, "pending"),
                isNull(approvals.approverId)
              )
            )
            .returning({ id: approvals.id })
            .pipe(Effect.mapError(toDatabaseError));

          return rows.length === 1;
        }
      );

      const consumeApproval = Effect.fn("db.consumeApproval")(
        function* consumeApproval(input: { readonly approvalId: string }) {
          const rows = yield* db
            .update(approvals)
            .set({
              consumedAt: DateTime.toDateUtc(yield* DateTime.now),
              status: "consumed",
            })
            .where(
              and(
                eq(approvals.id, input.approvalId),
                eq(approvals.status, "pending")
              )
            )
            .returning({ id: approvals.id })
            .pipe(Effect.mapError(toDatabaseError));

          return rows.length === 1;
        }
      );

      const loadSubjects = Effect.fn("db.loadSubjects")(function* loadSubjects(
        ids: readonly string[]
      ) {
        if (ids.length === 0) {
          return [];
        }

        const uniqueIds = [...new Set(ids)];

        const userRows = yield* db
          .select({ id: user.id })
          .from(user)
          .where(inArray(user.id, uniqueIds))
          .pipe(Effect.mapError(toDatabaseError));

        const userIds = new Set(userRows.map((row) => row.id));

        const agentRows = yield* db
          .select({ id: agents.id, ownerUserId: agents.ownerUserId })
          .from(agents)
          .where(inArray(agents.id, uniqueIds))
          .pipe(Effect.mapError(toDatabaseError));

        const ownerByAgent = new Map(
          agentRows.map((row) => [row.id, row.ownerUserId])
        );

        return uniqueIds.flatMap((id) => {
          const ownerUserId = ownerByAgent.get(id);

          if (ownerUserId !== undefined) {
            return [agentSubject(id, ownerUserId)];
          }

          return userIds.has(id) ? [userSubject(id)] : [];
        });
      });

      const recordDecision = Effect.fn("db.recordDecision")(
        function* recordDecision(input: {
          readonly id: string;
          readonly actorId: string;
          readonly actChain: readonly string[];
          readonly action: string;
          readonly subjectId: string;
          readonly resourceType: string;
          readonly resourceId: string | null;
          readonly decision: "allow" | "deny";
          readonly reasons: readonly string[];
          readonly before: unknown;
          readonly after: unknown;
          readonly approvalId: string | undefined;
        }) {
          const tenantId = yield* currentTenantId(db).pipe(
            Effect.mapError(toDatabaseError)
          );

          if (tenantId === null || tenantId === undefined || tenantId === "") {
            return yield* new DatabaseError({
              cause: new Error("tenant context missing"),
            });
          }

          yield* db
            .insert(accessDecisions)
            .values({
              actChain: [...input.actChain],
              action: input.action,
              actorId: input.actorId,
              after: input.after ?? null,
              approvalId: input.approvalId ?? null,
              before: input.before ?? null,
              decision: input.decision,
              id: input.id,
              reasons: [...input.reasons],
              resourceId: input.resourceId,
              resourceType: input.resourceType,
              subjectId: input.subjectId,
              tenantId,
            })
            .pipe(Effect.mapError(toDatabaseError));

          return yield* Effect.void;
        }
      );

      const lookupInvite = Effect.fn("db.lookupInvite")(function* lookupInvite(
        tokenHash: string
      ) {
        const rows = yield* db
          .execute(sql`SELECT * FROM invite_by_token(${tokenHash})`)
          .pipe(Effect.mapError(toDatabaseError));

        const [first] = rows.rows;

        if (first === undefined) {
          return Option.none();
        }

        const decoded = yield* Schema.decodeUnknownEffect(InviteLookupRow)(
          first
        ).pipe(Effect.mapError(toDatabaseError));

        return Option.some({
          email: decoded.email,
          expiresAt: decoded.expires_at,
          id: decoded.id,
          inviterUserId: decoded.inviter_user_id,
          orgId: decoded.org_id,
          revokedAt: decoded.revoked_at,
          roleKey: decoded.role_key,
          tenantId: decoded.tenant_id,
          usedAt: decoded.used_at,
        });
      });

      const lockInviteForAccept = Effect.fn("db.lockInviteForAccept")(
        function* lockInviteForAccept(id: string) {
          const rows = yield* db
            .select()
            .from(invites)
            .where(eq(invites.id, id))
            .for("update")
            .pipe(Effect.mapError(toDatabaseError));

          const [row] = rows;

          if (row === undefined) {
            return null;
          }

          return {
            email: row.email,
            expiresAt: row.expiresAt,
            id: row.id,
            invitedBy: row.invitedBy,
            revokedAt: row.revokedAt,
            roleKey: row.roleKey,
            targetOrgId: row.targetOrgId,
            tenantId: row.tenantId,
            usedAt: row.usedAt,
          };
        }
      );

      const insertSeat = Effect.fn("db.insertSeat")(
        function* insertSeat(input: {
          readonly id: string;
          readonly orgId: string;
          readonly roleKey: string;
          readonly tenantId: string;
          readonly userId: string;
        }) {
          return yield* db
            .insert(seats)
            .values({
              id: input.id,
              orgId: input.orgId,
              roleKey: input.roleKey,
              tenantId: input.tenantId,
              userId: input.userId,
            })
            .returning({ id: seats.id })
            .pipe(Effect.mapError(toDatabaseError));
        }
      );

      const markInviteUsed = Effect.fn("db.markInviteUsed")(
        function* markInviteUsed(id: string) {
          yield* db
            .update(invites)
            .set({ usedAt: DateTime.toDateUtc(yield* DateTime.now) })
            .where(eq(invites.id, id))
            .pipe(Effect.mapError(toDatabaseError));
        }
      );

      return AccessRepo.of({
        consumeApproval,
        createAgent,
        createAgentCredential,
        createApproval,
        createDelegation,
        insertSeat,
        loadActiveDelegationRecord,
        loadAgent,
        loadAgentCredentialById,
        loadAgentCredentialByTokenHash,
        loadApproval,
        loadDelegationById,
        loadDelegations,
        loadFacts: (refs) => loadFactsWith(refs, false),
        loadFactsLocked: (refs) => loadFactsWith(refs, true),
        loadOrgIdByPath,
        loadOverrides,
        loadSeats,
        loadSubjects,
        loadTenantMembers,
        lockInviteForAccept,
        lookupInvite,
        markInviteUsed,
        recordDecision,
        revokeAgent,
        revokeAgentCredential,
        revokeDelegation,
        searchDelegations,
        setApprovalApprover,
      });
    })
  );

  static layerTest(
    facts: {
      readonly seats?: readonly Seat[];
      readonly overrides?: readonly Override[];
      readonly resources?: readonly ResourceValue[];
    } = {}
  ): Layer.Layer<AccessRepo> {
    const match = (refs: readonly AccessRef[]) =>
      (facts.resources ?? []).filter((resource) =>
        refs.some((ref) => ref.id === resource.id && ref.type === resource.type)
      );

    return Layer.succeed(AccessRepo, {
      consumeApproval: () => Effect.succeed(false),
      createAgent: () =>
        Effect.die(new Error("repository not available in test layer")),
      createAgentCredential: () =>
        Effect.die(new Error("repository not available in test layer")),
      createApproval: () =>
        Effect.die(new Error("repository not available in test layer")),
      createDelegation: () =>
        Effect.die(new Error("repository not available in test layer")),
      insertSeat: () => Effect.succeed([]),
      loadActiveDelegationRecord: () => Effect.succeed(Option.none()),
      loadAgent: () => Effect.succeed(Option.none()),
      loadAgentCredentialById: () => Effect.succeed(Option.none()),
      loadAgentCredentialByTokenHash: () => Effect.succeed(Option.none()),
      loadApproval: () => Effect.succeed(Option.none()),
      loadDelegationById: () => Effect.succeed(Option.none()),
      loadDelegations: () => Effect.succeed([]),
      loadFacts: (refs) => Effect.succeed(match(refs)),
      loadFactsLocked: (refs) => Effect.succeed(match(refs)),
      loadOrgIdByPath: () => Effect.succeed(Option.none()),
      loadOverrides: () => Effect.succeed(facts.overrides ?? []),
      loadSeats: () => Effect.succeed(facts.seats ?? []),
      loadSubjects: () => Effect.succeed([]),
      loadTenantMembers: () => Effect.succeed([]),
      lockInviteForAccept: () => Effect.succeed(null),
      lookupInvite: () => Effect.succeed(Option.none()),
      markInviteUsed: () => Effect.void,
      recordDecision: () => Effect.void,
      revokeAgent: () => Effect.succeed(false),
      revokeAgentCredential: () => Effect.succeed(false),
      revokeDelegation: () => Effect.succeed(false),
      searchDelegations: () => Effect.succeed([]),
      setApprovalApprover: () => Effect.succeed(false),
    });
  }
}

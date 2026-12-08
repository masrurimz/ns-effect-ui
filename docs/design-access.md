# Authorization design for ns-effect-ui

Status: ratified 2026-12-08 with the recommended answer to every decision D1 to D10. Implementation follows the work units below.

## Problem

Today one function decides access: `can(subject, action)` in `packages/domain/src/access.ts`. It reads one global role per user (`viewer`, `editor`, `admin`). Better Auth's `admin` plugin stores that role in `user.role`.

Three things go wrong:

- The role is global. The function cannot express "the chair of org A may edit tasks in A and in the orgs below A".
- A new user is a `viewer` and can only read. The only way to create an admin is to edit the database by hand.
- The client cannot ask "may I delete this row" without a server call.

The AKH (Alkhidmah) platform needs more than this, and the template must be able to grow into it.

## Requirements

Functional:

1. An org tree. A user holds a seat in an org, and the seat carries a role.
2. A policy table of role × action → scope. The scopes, from narrowest to widest, are `none`, `self`, `own_org`, `subtree`, and `tree`.
3. Per-org overrides that can only widen access, up to a ceiling. Some roles and actions are locked and cannot be widened.
4. The same decision on the server, in the browser, and on the phone.
5. List queries return only the rows that the subject may read. The filter runs in SQL.
6. Every denial from `require`, `write`, or `writeMany`, and every allowed write, is recorded with its reasons.

Constraints you set:

- Effect first. Policies and checks are typed TypeScript and Effect code.
- Based on a standard, or inspired by one.
- Developer experience first. A typo in an action name fails the compile.

Non-functional:

- A decision is synchronous and pure. It does no IO.
- One query loads a subject's seats and overrides per request.
- No WebAssembly. The iOS runtime may not run it, and the Cedar WASM package is 12.9 MB.
- Postgres runs every list filter. The API never loads rows and then filters them in memory.
- A write to one row costs one transaction with one locked read. A write to N rows with one action costs two statements, not N.

## Standards used

| Standard | What the design takes | What the design leaves out |
| --- | --- | --- |
| [OpenID AuthZEN Authorization API 1.0](https://openid.net/specs/authorization-api-1_0-final.html) (Final, 11 Jan 2026) | The vocabulary: `subject`, `action`, `resource`, `context`, `decision`. The HTTP endpoints `POST /access/v1/evaluation` and `POST /access/v1/evaluations`. The metadata document at `/.well-known/authzen-configuration`. | The three search endpoints, until a caller needs them. |
| NIST SP 800-162 and XACML roles (AuthZEN cites both) | Four roles. The enforcement point (PEP) is the handler. The decision point (PDP) is `decide`. The information point (PIP) is the fact loader. The administration point (PAP) is the override table. | The XACML policy language. |
| [Cedar](https://www.cedarpolicy.com) evaluation rules | Deny by default. A `forbid` always beats a `permit`. Resources sit in a hierarchy. Every decision names the rules that decided it. | The Cedar language and its WASM engine. |

The design uses the AuthZEN words everywhere. It says `subject`, never `principal` or `actor`.

## What changed from my earlier proposals

Seven points changed after I worked through the AKH requirements again and measured the queries.

1. **Permits are data, not functions.** A function cannot become a SQL filter, cannot go to the client, and cannot be stored as an override. AKH's Permix bug came from exactly this: functions were serialized to `false`.
2. **The client decides locally from its own grants.** I proposed a server batch call before. Local decisions give the view a synchronous `can()` and work offline.
3. **All valid seats apply at once.** I proposed one active seat before. Each grant is anchored to its seat's org, so seats cannot leak access into each other. The server then stores no "active org" in the session.
4. **The org path is a `text` column, not `ltree`.** One prefix rule then runs unchanged in SQL and in TypeScript. AKH already had a bug where two places used different containment rules. I measured both forms and found no difference in speed (see Performance).
5. **A grant's anchor is a tagged union.** Today its only kind is `org`. A later direct share adds the kind `resource`. The grant shape then stays the same. `decide` gains one coverage rule, and `scopeWhere` gains one SQL form.
6. **A resource has a list of placements.** Today the list has one entry, its org. A later share or a second tree adds entries.
7. **A write is checked once, inside its transaction.** The earlier draft checked before the transaction and again inside it. `access.write` now locks the row, decides, runs the write, and records the audit row in one transaction. `access.writeMany` runs a bulk write as one guarded statement.

A fresh reviewer read the first version of this document and found six holes. The second version closed them. The largest two were an override that could reach above its own org, and a `forbid` that stopped working when the caller left out a context value. The third version added points 5 to 7 and the coverage and performance sections. A second review of it found four unsafe rules and eight unclear ones. This text includes those fixes and has not been reviewed again.

### What the code takes from gatehouse-effect

I read `src/gatehouse.ts` (675 lines, commit `275a6c1`). The design reuses five of its ideas and rejects three.

| gatehouse-effect | In this design |
| --- | --- |
| `policyFactory` infers every type from `Schema` values | `Access.model` does the same for resources, actions, and context |
| A check returns tagged data with a tree of results (`CombinedResult`) | `decide` returns the rules that decided, and `formatTrace` prints them for logs |
| A denial is a `Schema.TaggedError` in the error channel (`AccessDenied`) | `Forbidden` and `NotFound` |
| Policies have names and combine with `and`, `or`, and `not` | Forbids have names, and their conditions combine with the same three operators |
| `Effect.fn` gives each policy a span | `require`, `write`, `writeMany`, `filter`, and `check` each open a span |

Rejected:

- **Predicates are functions that can return an Effect.** A function cannot become a SQL filter or go to the client. A list of N rows then runs N checks, and each check can do its own IO.
- **The first grant wins.** `checkPermissions` returns at the first policy that grants. A policy with `intent: 'deny'` therefore cannot stop a grant from another policy. In this design a `forbid` always wins.
- **One resource per call.** It has no list filter and no batch call.

## Coverage of access models

| Model | Covered? | How, or what is missing |
| --- | --- | --- |
| RBAC (roles) | Yes | The role × action → scope table. A seat carries the role. |
| Many orgs, any depth, teams | Yes | `orgs` is a forest. A team is an org node with a different `kind`. A user can hold many seats. |
| ABAC (attributes) | Partly | Attributes work in `forbid` conditions and in the `self` scope. A condition can read only the resource columns that the model lists as facts. A permit cannot depend on an attribute. "Officers may read tasks tagged finance" becomes a broad permit plus a `forbid`. |
| ReBAC (relations) | Partly | Three relations are built in: a user holds a seat in an org, an org is under an org, a user owns a resource. An app cannot add its own relation yet. |
| Matrix or agile orgs | Partly | A person in a squad and a chapter is two seats, and that works. Three cases do not work yet: access through people, one resource in two places, and moving an org. Points 5 and 6 above keep the grant shape and the fact shape open for them. Each case still needs a new SQL form in `scopeWhere`. See "What to revisit as it grows". |

This engine fits a product where most access comes from a seat in an org tree. A product where most access comes from sharing single resources, such as a document editor, needs a relationship-graph system behind the same `Access` service. I did not research those systems in this session.

## Product/UX

Four people use this system: the feature author, the org admin, the end user, and an outside caller such as an MCP client.

### First draft

```text
author   adds an action -> writes permit(action).when(fn) per rule -> calls Access.require in the handler
admin    picks an active seat in an org switcher -> edits role overrides in a screen
user     each screen asks the server which controls to show (AuthZEN batch)
caller   uses /access/v1/evaluation, /evaluations, and /search/*
```

### Simplified

```diff
- author writes permit(action).when(fn) per rule
+ author fills one cell in the role table (role x action -> scope)
+ author writes forbid(...) only for an exception
- admin picks an active seat, and the server stores it in the session
+ all valid seats apply, and the org switcher only filters the screen
- admin edits overrides in a screen (v1)
+ overrides are rows, written by seed data and one API endpoint (v1)
- each screen asks the server which controls to show
+ the app loads its own grants once, then calls can() locally
- /access/v1/search/* (v1)
- an endpoint that moves an org (v1)
```

### What the author writes

This code is a sketch of the proposed API.

```ts
// packages/domain/src/access.ts
export const model = Access.model(
  {
    resources: {
      Org: { read: "org.read" },
      Task: { read: "task.read", owner: true, facts: ["done"] },
    },
    actions: {
      "task.read": { on: "Task", kind: "read" },
      "task.create": { on: "Org", kind: "create" },
      "task.toggle": { on: "Task", kind: "write" },
      "task.delete": { on: "Task", kind: "write" },
      "org.read": { on: "Org", kind: "read" },
      "org.create": { on: "Org", kind: "create" },
      "org.role.edit": { on: "Org", kind: "write" },
      "org.seat.assign_member": {
        on: "Org",
        kind: "write",
        context: Schema.Struct({ targetUserId: UserId }),
      },
      // assign_officer, assign_chair, and org.seat.remove have the same shape
    },
    ceiling: "chair",
    // overrides can never widen these
    locked: ["org.create", "org.role.edit", "org.seat.assign_member" /* ... */],
  },
  (policy) => ({
    roles: {
      chair: { "task.read": "subtree", "task.delete": "subtree" /* ... */ },
      officer: { "task.read": "subtree", "task.delete": "self" /* ... */ },
      member: { "task.read": "own_org", "task.delete": "self" /* ... */ },
    },
    forbids: [
      policy
        .forbid(
          "org.seat.assign_member",
          "org.seat.assign_officer",
          "org.seat.assign_chair",
          "org.seat.remove"
        )
        .named("no-self-seat")
        .when(policy.context("targetUserId").eq(policy.subject("id"))),
    ],
  })
);

export const { roles, forbids } = model;

// apps/api write handler
const toggle = (id: TaskId) =>
  access.write("task.toggle", { type: "Task", id }, undefined, (task) =>
    toggleTask(task)
  );

// apps/api bulk handler
const toggleMany = (ids: ReadonlyArray<TaskId>) =>
  access.writeMany("task.toggle", { ids }, (scope) => toggleTasks(scope));

// apps/api list handler
const list = Effect.fn("tasks.list")(function* () {
  return yield* listTasks(yield* access.filter("task.read"));
});

// shared-app view, synchronous
model.can(grants, "task.delete", task) ? deleteButton(task) : null;
```

The compiler enforces eight rules:

- Action names, role names, and scopes must exist in the model.
- A role that omits an action gets `none` for it.
- `self` is allowed only for an action on a resource type that has an owner. `self` on an `Org` action does not compile.
- An action that declares `context` must receive that context in `write` and in `can`. `filter` and `writeMany` accept only actions that declare no context.
- `require` accepts only `read` actions. `write` accepts `write` and `create` actions. `writeMany` accepts `write` actions.
- A `read` action cannot declare context.
- A forbid condition on a resource column that the model does not list under `facts` does not compile.
- `toggleTask` takes the value that `access.write` passes to it, and `toggleTasks` takes the scope that `access.writeMany` passes to it. A handler that skips the check does not compile.

### Policy table to ratify

This table is the template's example. AKH keeps its own table.

| Action | Resource | chair | officer | member |
| --- | --- | --- | --- | --- |
| `task.read` | Task | subtree | subtree | own_org |
| `task.create` | the Org that will hold the task | subtree | own_org | own_org |
| `task.toggle` | Task | subtree | own_org | self |
| `task.delete` | Task | subtree | self | self |
| `org.read` | Org | tree | tree | tree |
| `org.create` | the parent Org | subtree | none | none |
| `org.role.edit` | Org | own_org | none | none |
| `org.seat.assign_chair` | Org | subtree | none | none |
| `org.seat.assign_officer` | Org | subtree | none | none |
| `org.seat.assign_member` | Org | subtree | own_org | none |
| `org.seat.remove` | Org | subtree | none | none |

Three points about this table:

- Each role has its own assign action. The table then states who may hand out which role, and no role can hand out a role above the ones its row allows. No extra rank rule is needed.
- `chair` is the ceiling role. Its scope in every row is at least as wide as every other role's scope. A test checks this.
- A chair of org A can make a second chair of A, and either chair can remove the other. Say so if AKH's rule that the chair is fixed should apply here too.

Locks:

- No override applies to the `chair` role.
- No override applies to `org.create`, `org.role.edit`, or any `org.seat.*` action.
- No override has the scope `tree`.
- An override cannot give a role a wider scope than the `chair` row gives for the same action. The chair of an org therefore cannot hand out more than the chair holds.
- Nobody can assign or remove their own seat. The `no-self-seat` forbid enforces this rule.

## Structure

### First draft

```text
packages/access/         model, permit and forbid builders, evaluate, Pdp service
                        Pdp.layerCedar (WASM), Pdp.layerAuthZen(url)
packages/domain/        access.ts keeps can() for the client
packages/auth/          Better Auth with admin plugin (roles) and organization plugin
apps/api/               fact loader, middleware, AuthZEN endpoints, policy combinators
```

### Simplified

```diff
- Pdp.layerCedar (WASM) and Pdp.layerAuthZen(url)
+ one decide() function. A remote decision point can come later behind the same service.
- gatehouse-effect, Permix, or cedar-wasm as a dependency
+ no new dependency. The engine is about 300 to 500 lines of our code.
- permit(...).when(fn) and policy combinators (and, or, not) for permits
+ permits come only from the role table. Conditions exist only on forbid.
- a role-rank rule for seat assignment
+ one assign action per role, as rows in the role table
- packages/domain/src/access.ts with can() and the Role type
+ deleted. packages/domain/src/access.ts holds the model, the role table, and the forbids.
- Better Auth admin plugin and organization plugin
+ Better Auth handles identity and sessions only. Orgs and seats are our tables.
```

### Packages after the change

| Package | Holds | Depends on |
| --- | --- | --- |
| `packages/access` (new) | `Access.model`, scopes, the condition builders, `compileGrants`, `decide`, `can`, `formatTrace`, the `Access` service tag, `Access.layerTest`, the `Forbidden` and `NotFound` errors, the AuthZEN request and response schemas | `effect` |
| `packages/domain` | The app's model, role table, and forbids | `access` |
| `packages/db` | The `orgs`, `seats`, `role_overrides`, and `access_decisions` tables. `AccessRepo`, which loads seats and resource facts. `scopeWhere`, which turns a filter into a Drizzle `where`. | `access`, `domain` |
| `packages/auth` | Better Auth with the `bearer` plugin only | `db` |
| `apps/api` | `AccessLive`, built from `AccessRepo` and `CurrentUser`. One middleware that builds `CurrentSubject` and records denials. Handlers that call `access.require`, `access.write`, `access.writeMany`, and `access.filter`. The AuthZEN endpoints. | all packages above |
| `packages/shared-app` | A query for the user's grants. Views that call `can`. | `access`, `domain`, `contracts` |

`packages/access` has no IO and no database import. The browser and the phone run the same file as the server.

The model, the role table, and the forbids are code in `packages/domain`, and the client bundle includes them. Treat them as public. Only seats and overrides are private data.

### The `Access` service

| Method | Returns | Use |
| --- | --- | --- |
| `require(action, ref)` | `Effect<Authorized<Action, Resource>, Forbidden \| NotFound>` | Check one resource before a read |
| `write(action, ref, context, body)` | `Effect<A, Forbidden \| NotFound \| E>` | Check and change one resource in one transaction. The `context` argument exists only for an action that declares context. |
| `writeMany(action, refs, body)` | `Effect<ReadonlyArray<Id>, Forbidden \| E>` | Change many rows of one type with one guarded statement |
| `filter(action)` | `Effect<ScopeFilter>` | Limit a list query to the rows the subject may read |
| `check(items)` | `Effect<ReadonlyArray<Decision>>` | Answer questions and grant nothing. Each item has its own action, ref, and context. The AuthZEN endpoints use it. |
| `grants` | `Effect<Grants>` | Send the subject's own grants to the client |

- `Access.layerTest` takes fixed grants and fixed resource facts. It runs `decide` on them, and it runs each body without a transaction and without an audit row. Tests of the domain logic then need no database.
- `Forbidden` carries a decision id and the names of the rules that decided, such as `no_grant` or `forbid:no-self-seat`. A reason never holds data about another user.
- `require` and `write` hide resources the subject cannot see. When the decision is deny, they run `decide` a second time with the resource type's `read` action and the same facts. If that answer is also deny, the error is `NotFound`. Otherwise the error is `Forbidden`. The second call does no IO. For `task.create` and `org.create` the resource is an Org, so the `read` action is `org.read`.
- Grants are a snapshot. The server compiles them once, at the start of the request. A seat that is removed, or that expires, while a request runs can still allow that one request. The next request sees the change.
- The service keeps a list of denials for the request. `require`, `write`, and `writeMany` add to the list when they fail with `Forbidden`, and when they return `NotFound` for a resource that exists. The middleware in `apps/api` writes the list to `access_decisions` after the handler and all its transactions end. A denial is therefore recorded even when the handler catches the error. Allowed reads and the answers of `check` are not recorded.

## Data/Flow

### First draft

```mermaid
flowchart TD
  R[Request] --> A[Better Auth: session and active org]
  A --> M[Middleware loads active seat]
  M --> F[Load facts: resource org path, copied onto every resource row]
  F --> D[evaluate permit and forbid functions]
  D --> S[Service]
  D --> L[Audit every decision]
  UI[Client] --> B[AuthZEN batch per screen]
```

### Simplified

```diff
- session stores an active org
+ the request loads all valid seats of the subject, once
- org path copied onto every resource row
+ a resource row stores org_id. The path lives only in orgs.
- evaluate permit and forbid functions
+ decide() reads grants and forbids as data
- audit every decision
+ audit every denial and every allowed write
- client asks AuthZEN batch per screen
+ client loads GET /api/access/grants once and calls can()
- user.role, user.banned, ban_reason, ban_expires, session.impersonated_by
+ dropped with the admin plugin
- org path can change (move)
+ org path is fixed after creation (v1)
```

### Request flow

```mermaid
flowchart TD
  R[Request over HTTP, RPC, or MCP] --> A[Better Auth resolves the session to a user id]
  A --> G[AccessLive loads seats and overrides, then compiles Grants]
  G --> Q{Read one, write one, list, or write many?}
  Q -->|read one| F[Load the resource's placements and owner]
  Q -->|write one| T[Begin a transaction and load the same facts with a row lock]
  F --> D[decide]
  T --> D
  D -->|allow| S[The handler body receives the Authorized resource]
  D -->|deny| V[decide again with the read action]
  V -->|deny| N[NotFound]
  V -->|allow| X[Forbidden]
  D --> L[write records an allowed write, and the middleware records a denial]
  Q -->|list| W[filter returns ScopeFilter, and scopeWhere adds it to the list query]
  Q -->|write many| B[writeMany runs one guarded statement and compares the row count]
```

### Tables

| Table | Columns | Notes |
| --- | --- | --- |
| `orgs` | `id`, `parent_id`, `path`, `kind`, `name`, `ends_at` | `path` is the ids from the root joined with dots, such as `r1.e4.u7`. The column is `text` with the `"C"` collation. `kind` is a label such as `board`, `committee`, or `team`. The engine does not read it. |
| `seats` | `id`, `user_id`, `org_id`, `role_key`, `valid_from`, `valid_to` | One user can hold many seats. |
| `role_overrides` | `org_id`, `role_key`, `action`, `scope` | Applies to seats in that org only. Child orgs do not inherit it. |
| `access_decisions` | `id`, `at`, `subject_id`, `action`, `resource_type`, `resource_id`, `decision`, `reasons` | `reasons` is JSON. A bulk denial writes one row with a null `resource_id`. Its `reasons` hold the number of ids requested and the number that did not come back. |
| `tasks` | adds `org_id`, not null | `owner_id` stays. |

Rules for these tables:

- An org id uses only the characters `a-z` and `0-9`. A `Schema` brand and a database `CHECK` enforce the rule. The dot is then the only separator in a path.
- `path` does not change after creation. Version 1 has no endpoint that moves an org. A move puts an org under new chairs, so a later move endpoint needs its own action that checks both the org and its new parent. The path lives only in `orgs`, so a move rewrites org rows and no resource rows.
- A seat is valid when the current time is inside `valid_from` and `valid_to`, and the seat's org has no `ends_at` in the past. A seat that is not valid grants nothing. `ends_at` covers the seats of that org only. A child org keeps its own `ends_at`.
- The resources of an ended committee stay in place. Seats in the orgs above the committee still reach those resources through `subtree`. Version 1 does not make an ended org read-only.
- New root orgs come only from sign-up and from seed data. No action creates a root org.
- The user who creates a child org gets no seat in it. The creator's `subtree` grant already covers the child.
- Each root org is isolated. No seat reaches a resource under another root, and version 1 has no operator role that spans roots.

### Decision rules

A grant is `{ action, scope, anchor, seatId, source }`. The `anchor` is a tagged union. Its only kind today is `{ kind: "org", path }`, which holds the path of the seat's org. `Grants` is `{ subjectId, version, grants }`.

`compileGrants` builds the grants in three steps:

1. For each valid seat, take the role's row from the role table.
2. For each `role_overrides` row of that seat's org and role, add one more grant. An override never replaces a grant. An override that is narrower than the role's row has no effect.
3. Drop every override that breaks a lock: an override on the `chair` role, an override on a locked action, an override with the scope `tree`, an override with `self` on a resource type that has no owner, and an override that is wider than the `chair` row for the same action.

`decide` then applies the Cedar rules:

1. If the action declares context and a value is missing, the answer is deny.
2. If a `forbid` matches, the answer is deny.
3. Otherwise, if a grant for the action covers the resource, the answer is allow.
4. Otherwise the answer is deny.

A grant covers a resource by its scope. A resource has a list of placements, and each placement is an org path. Today the list has one entry, the path of the resource's org. A grant covers the resource when it covers one placement. `P` is a placement and `A` is the anchor's path.

| Scope | Covers the resource when | SQL form in `scopeWhere` |
| --- | --- | --- |
| `none` | never | `false` |
| `self` | `P` equals `A`, and the subject owns the resource | `org_id = $anchorOrg AND owner_id = $subject` |
| `own_org` | `P` equals `A` | `org_id = $anchorOrg` |
| `subtree` | `P` equals `A`, or `P` starts with `A` followed by a dot | `org_id IN (SELECT id FROM orgs WHERE path = $A OR (path > $A \|\| '.' AND path < $A \|\| '/'))` |
| `tree` | `P` and `A` have the same root | the `subtree` form with the root of `A` |

Each scope in the order `none`, `self`, `own_org`, `subtree`, `tree` covers everything the scope before it covers.

The range in the `subtree` form is the prefix rule. `/` is the character after `.` in byte order, and `path` uses the `"C"` collation. The range therefore holds exactly the paths that start with `A.`, and a plain B-tree index on `path` serves it.

Worked example. A user is chair of A and member of A.B. Someone else owns a task in A.B.

- `task.delete`: the chair grant is `subtree` with anchor A, and A.B is inside A. The answer is allow, and the audit row names the chair seat.
- If the user held only the member seat, the grant would be `self`. The user does not own the task, so the answer is deny. The member can read the task, so the error is `Forbidden`.

Three properties follow from the rules, not from a convention:

- **An override can only widen.** Overrides add grants, and a grant can only allow.
- **A lock cannot be bypassed.** Step 3 of `compileGrants` drops the override before `decide` runs.
- **An override cannot reach above its org.** Step 3 drops an override with the scope `tree`. Every override is therefore capped at `subtree` of the seat's own org.

A role key or an action in the database that the model does not know grants nothing, and the server logs it.

### List queries

`access.filter("task.read")` returns a `ScopeFilter`. A `ScopeFilter` is data: the subject id, the matching grants, and the forbids for that action. `scopeWhere` in `packages/db` first drops every grant that a wider grant of the same subject already covers. It then joins the SQL form of each remaining grant with `OR`, and excludes the rows that a forbid matches.

Forbid conditions use a closed set of operators: `eq`, `neq`, `in`, `and`, `or`, and `not`. They compare resource columns, subject fields, and context values. A list filter has no context, so `filter` accepts only actions without context, and the compiler rejects the others. Every condition that can reach `scopeWhere` therefore has a SQL form.

A condition can read only the resource columns that the model lists as `facts` for that resource type. The fact loader loads those columns, `scopeWhere` maps them to table columns, and resource responses carry them to the client.

Lists page by key on `(created_at, id)`. A list does not return a total count, because a count reads every row in scope.

### Writes and bulk operations

**One row.** `access.write` runs four steps in one transaction:

1. `write` loads the facts with one query. For a `write` action the query locks the resource row: `SELECT t.owner_id, o.path FROM tasks t JOIN orgs o ON o.id = t.org_id WHERE t.id = $1 FOR UPDATE OF t`. A `create` action reads its parent org without a lock. The foreign key on `org_id` stops a create into a deleted org.
2. `write` calls `decide` with the grants of the request.
3. On allow, `write` runs `body` with the `Authorized` resource, inserts the audit row, and commits.
4. On deny, `write` rolls back, adds the denial to the list of the request, and fails with `Forbidden` or `NotFound`.

The lock covers the resource facts. The owner and the org of the row cannot change between the check and the write. The lock does not cover the grants, which are the snapshot of the request.

A `write` inside another transaction becomes a savepoint. The denial is still recorded, because the list lives outside every transaction.

**Many rows, one action, no context.** `access.writeMany(action, { type, ids }, body)` runs four steps in one transaction:

1. `writeMany` removes duplicate ids and builds a `ScopeFilter` that is limited to those ids.
2. `body` runs one statement with that filter and returns the ids it changed:

   ```sql
   UPDATE tasks SET done = true
   WHERE id = ANY($ids) AND <scopeWhere>
   RETURNING id
   ```

3. When every id came back, `writeMany` inserts one audit row per id with one statement, and commits.
4. When an id did not come back, `writeMany` rolls back and fails with `Forbidden`. The error carries the number of ids that did not come back. It does not say which ids, or whether a row was refused or does not exist. An id that does not exist is counted and recorded like a refused id.

The statement checks the resource facts and changes the row in one step, so it needs no lock step. The grants are the snapshot of the request, as for `write`. The audit rows of a bulk write name every grant in the filter. They do not name the one grant that allowed each row.

**Many rows with context per row.** The handler calls `access.write` once per row inside one transaction. This path sends several statements per row. Version 1 has no shortcut for it.

**Bulk create.** The handler calls `access.write` once on the parent org and inserts all rows in the body. The audit row records one `task.create` on the parent org. It does not record how many rows the body created.

### Performance

I measured the SQL forms on Postgres 17.10 with `pgbench` in prepared mode. The data set has 11,051 orgs in four levels and 1,000,000 tasks, about 90 per org. `pgbench` reports the mean latency of a run. Each number below is the median of 5 runs of 2 seconds, with one client, and the runs of all forms interleaved. Every list form returned the same 50 ids for one fixed subtree, and every write run inserted one audit row per changed row. No run reported an error.

| Operation | Form | Median (ms) | Range (ms) |
| --- | --- | --- | --- |
| Page of 50, own org, 91 rows in scope | `org_id = $1` | 0.03 | 0.03 to 0.04 |
| Page of 50, subtree of 11 orgs, 1,000 rows in scope | text range | 0.40 | 0.40 to 0.51 |
| Page of 50, subtree of 221 orgs, 20,000 rows in scope | text range (this design) | 4.1 | 4.0 to 5.7 |
| same | `LIKE` prefix | 4.1 | 4.0 to 4.8 |
| same | `ltree` with a GiST index | 4.0 | 3.9 to 4.2 |
| same | org ids passed as an array, two round trips | 2.2 | 2.2 to 2.5 |
| same | path copied onto each task row | 1.0 | 0.9 to 1.5 |
| Page of 50, five subtree grants, about 100,000 rows in scope | one clause per grant (this design) | 0.68 | 0.64 to 0.92 |
| same | one merged subquery | 1.3 | 1.3 to 1.6 |
| Page of 50, whole tree, 1,000,000 rows in scope | text range | 0.26 | 0.25 to 0.30 |
| Write one row with its audit row | transaction with one locked read, 5 statements (this design) | 0.124 | 0.123 to 0.158 |
| same | check, then a transaction with a second check, 6 statements (earlier draft) | 0.166 | 0.157 to 0.189 |
| same | one guarded statement | 0.085 | 0.081 to 0.121 |
| Write 1,000 rows with 1,000 audit rows | one statement that changes the rows and inserts the audit rows | 11.7 | 10.3 to 14.4 |
| Load facts for one row | one query | 0.042 | 0.041 to 0.048 |
| Load facts for 1,000 rows | one query | 3.7 | 3.6 to 4.7 |

What the numbers show:

- **The `text` path costs nothing measurable.** The range form, `LIKE`, and `ltree` differ by less than their run-to-run spread.
- **The slowest list I measured is the 20,000-row subtree.** Postgres reads every row in scope from the `(org_id, created_at, id)` index and sorts them to find the first 50. `EXPLAIN ANALYZE` shows 20,001 index rows read. The time therefore grows with the rows in scope. The whole tree takes 0.26 ms. I infer that the planner walks the `created_at` index there and stops after 50 matches, but I did not capture that plan. I did not measure scopes between 20,000 and 100,000 rows, so the worst case is unknown.
- **Two faster forms exist for that case.** Passing the org ids as an array takes 2.2 ms. Copying the path onto each task row takes 1.0 ms, but a later org move must then rewrite every resource row. The design keeps the 4.1 ms form and holds both in reserve.
- **One clause per grant is faster than one merged subquery.** I expected the opposite.
- **A bulk write as one statement is about 7 times faster than 1,000 single statements.** The single statements cost 85 ms, which is 1,000 × 0.085 ms and not a run. `writeMany` sends the audit rows as a second statement in the same transaction. I did not measure that form.
- **Loading facts for 1,000 rows in one query is about 11 times faster** than 1,000 single loads, which cost 42 ms (1,000 × 0.042 ms, also arithmetic).
- **The three single-write forms differ by less than 0.1 ms on a local socket.** They send 5, 6, and 1 statements. Over a network the form of this design costs 4 more round trips than the guarded statement. I did not measure over a network. The design keeps the locked read, because a guarded statement cannot tell `NotFound` from `Forbidden` and cannot check an action that has context.

Limits of this measurement:

- One client. No run tested concurrent writers or lock waits.
- The data directory was in memory, and Postgres ran with its default settings. No run touched a disk or a network.
- The host had a load average of 3 to 5 on 16 cores during the runs.
- One data shape. A tree with far more rows per org will give other plans.
- The bulk runs changed rows that earlier runs had changed, and the audit table grew during the runs.
- Not measured: `decide` in TypeScript, the query that loads grants, and the growth of `access_decisions`.

Indexes the design needs: a unique B-tree on `orgs(path)`, `(org_id, created_at DESC, id)` and `(created_at DESC, id)` on each listed resource table, and `seats(user_id)`.

The scripts are in `~/pstack-scratch/ns-effect-ui/accessbench`. Unit 2 moves them into `docs/research/access-bench/` and runs them against the real tables.

### Client

1. After sign-in, the app calls `GET /api/access/grants`. The response is the user's `Grants`.
2. Resource responses carry `orgPath`, `ownerId`, and the columns that the model lists as facts.
3. Views call `can(grants, action, resource, context)`. `can` runs the same `decide` as the server, with the forbids from `packages/domain`.
4. Every API response carries an `x-access-version` header. The version is a hash of the compiled grants, and the server computes it on every request. The app loads the grants again when the header differs from the version it holds. A new seat, a removed seat, or an expired seat then shows on the next request.

The server checks every request again. The client's answer only shows or hides controls.

### AuthZEN endpoints

- `POST /access/v1/evaluation` and `POST /access/v1/evaluations` follow the specification. Both call `access.check`. The response is `{ "decision": true }` with an optional `context` that holds the rule names. `check` answers a ref that does not exist with `decision: false` and the rule name `no_grant`, the same answer as for a hidden resource.
- `GET /.well-known/authzen-configuration` lists the two endpoints.
- The `subject` in a request must be the caller. Another subject returns 403.
- The server decodes `context` with the action's schema. A request with missing context returns 400.
- The server loads the resource's org, owner, and fact columns itself. It ignores `properties` sent by the caller for those facts, because a caller could lie about them.

### Better Auth

- Remove the `admin` plugin. Keep `bearer`. Better Auth then holds users, sessions, and accounts only, the same split that AKH uses.
- Sign-up creates a personal root org and a `chair` seat for the new user, in the same transaction. A new user can then use the app without a database edit.
- Seed data creates one example tree with a board, a committee, and a team. The tests and the demo use it. No environment variable creates a privileged user.

### Migration of existing data

One migration moves a database that has users and tasks today:

1. Create a personal root org and a `chair` seat for every existing user.
2. Set `tasks.org_id` to the personal org of the task's owner, then make the column not null.
3. A user whose `user.role` is `admin` gets no extra seat. After the migration that user reaches only their own root, like every other user.
4. Drop `user.role`, the ban columns, and `session.impersonated_by`.

## Tests

Property tests over random org trees, seats, and overrides:

- With no grant, every decision is deny.
- A matching `forbid` denies, whatever the grants are.
- A missing context value denies.
- Adding overrides never turns an allow into a deny.
- An override that breaks a lock changes no decision.
- No override lets a role do what a `chair` seat in the same org cannot do.
- `subtree` never covers a path outside the anchor. `a.b` does not cover `a.bc`.
- For every action without context, the rows that `scopeWhere` returns from Postgres equal the rows that `decide` allows.
- For every action without context, a bulk statement changes exactly the rows that `decide` allows.

Example tests:

- Each transport (HTTP, RPC, MCP) returns the same denial for the same request.
- The AuthZEN endpoints accept the request examples from the specification.
- A view hides a control when `can` is false, and the server refuses the same action.
- A seat in an ended committee grants nothing.
- A bulk write that includes one refused row changes no row.
- Two overlapping writes to one task are decided one after the other, and the second is decided on the facts that the first left.
- A denial inside a nested transaction is still recorded, also when the outer code catches the error.
- A bulk write with a duplicate id is not refused for the duplicate.
- No seat reaches a resource under another root.

Two gaps from the transaction work also close here: two transactions that are forced to overlap, and a nested transaction that rolls back to its savepoint.

## Work units after you ratify

| # | Unit | Check |
| --- | --- | --- |
| 1 | `packages/access`: model, scopes, conditions, `compileGrants`, `decide`, AuthZEN schemas | Property tests, no database |
| 2 | `packages/db` and `packages/auth`: tables, migration, `scopeWhere`, the bulk statement, sign-up hook, remove the `admin` plugin. `apps/api`: `AccessLive`. Move the benchmark scripts into the repo. | Postgres tests, including the SQL and `decide` equality property. The benchmark runs against the real tables. |
| 3 | `apps/api`: middleware that records denials, handlers on `require`, `write`, `writeMany`, and `filter`, `GET /api/access/grants`, the `x-access-version` header, AuthZEN endpoints on `check`, MCP. Delete `can()`. | API, RPC, and MCP tests |
| 4 | `packages/shared-app`: grants query, `can` in views, org shown on tasks | Play tests and a browser run at 390px and 1280px |

Units 1 to 4 ship as one deliverable. Each unit ends with `bun run check`.

## Trade-offs

| Decision | Gain | Cost |
| --- | --- | --- |
| Our engine, not Cedar's | Typed policies, no WASM, runs on iOS, small bundle | We own 300 to 500 lines. We lose Cedar's formal analysis tools. |
| Permits only from the role table | One place to read who can do what. Overrides and SQL filters stay simple. | A rule such as "a member may toggle only open tasks" must be a `forbid`. |
| One assign action per role | Seat assignment needs no rank rule | A model with six roles has six assign rows |
| Grants on the client | Synchronous `can()` in views, offline use | Grants can be stale until the next response. The server check covers the gap. |
| All seats apply | No session state, no switch-org endpoint | A user cannot "act as only one seat". The audit row of a single write names the seat that allowed the action. |
| `text` path | Same prefix rule in SQL and TypeScript. No Postgres extension. | None measured. `ltree` and `LIKE` were not faster. |
| Path only in `orgs`, not copied onto resource rows | An org move rewrites no resource rows | A page of a mid-size subtree took 4.1 ms. A copied path took 1.0 ms. |
| A write is checked once, inside its transaction | One locked read. The resource facts cannot change between the check and the write. | The row stays locked while the handler body runs. A slow body blocks other writers of that row. |
| Grants are a snapshot per request | One grants query per request, and no lock on seat rows | A seat removed during a request can still allow that request. To close the gap, every write must load the subject's seats again inside its transaction with `FOR SHARE`. |
| A bulk write is one guarded statement plus one audit statement | 11.7 ms for 1,000 rows in the measured form | It cannot say which rows were refused and which were missing. It works only for actions without context. Its audit rows name all grants in the filter. |
| Each root org is isolated | A personal org or a tenant cannot leak into another | Version 1 has no operator who sees across roots. The `admin` users of today lose that reach. |
| One hierarchy (orgs) | Small model | AKH's region codes need a second hierarchy. See the next section. |

Alternatives I rejected:

| Option | Reason |
| --- | --- |
| `cedar-wasm` | A separate policy language as strings, 12.9 MB, and WebAssembly may not run on iOS (not tested) |
| gatehouse-effect as a dependency | Pins `effect` 4.2.0 as a direct dependency and is not on npm. Its predicates are functions, and its first grant wins. The design reuses five of its ideas (see above). |
| Permix | Its rules are functions, and `dehydrate` sends scoped rules to the client as `false` (seen on AKH) |
| Better Auth `organization` and `admin` plugins | AKH chose to keep them out. Their roles are flat and have no scope over a tree. |
| OPA, OpenFGA | Each needs its own server process. I did not research them in this session. |

## What to revisit as it grows

- **Access through people.** A chapter lead reads work that chapter members own, wherever the work sits. This is one new scope with its own SQL form.
- **Sharing one resource** with another org or one person. A share adds a placement or a grant with the anchor kind `resource`. It needs its own design, because a share must cap what the receiver can do.
- **A second hierarchy.** AKH scopes some actions by region code. A resource then gets a placement per hierarchy. The path helper already works for any dotted code.
- **An override editor screen** for org admins.
- **An endpoint that moves an org**, with its own action.
- **The AuthZEN search endpoints.** `scopeWhere` already answers "which resources".
- **A Cedar text export**, if a customer asks for formal proof. Grants and forbids are data, so an exporter is possible.
- **A remote decision point** behind the same `Access` service, if several services must share one policy.

## Decisions I need from you

| # | Question | My recommendation |
| --- | --- | --- |
| D1 | Is the policy table correct for the template, including "a chair can add or remove another chair of the same org"? | Ratify it as written, or mark the cells to change |
| D2 | Does `self` mean "my resource in my seat's org"? | Yes. Each scope then contains the one before it. |
| D3 | Do all valid seats apply at once? | Yes |
| D4 | Does sign-up create a personal root org with a `chair` seat, isolated from every other root? The `admin` users of today then lose their reach into other users' tasks. | Yes for the template. AKH would turn sign-up orgs off and seed one tree. |
| D5 | Does a hidden resource return 404, not 403? | Yes |
| D6 | Does the audit table record these and nothing else: every denial from `require`, `write`, and `writeMany`, and every allowed write? Allowed reads and the answers of `check` are not recorded. | Yes |
| D7 | Is the override ceiling "never wider than the chair's scope for that action"? | Yes |
| D8 | Are the names `packages/access`, `Access`, and `subject` acceptable? | Yes |
| D9 | Does a bulk write with one refused row change no row? | Yes. The other choice is to change the allowed rows and report the count of skipped rows. |
| D10 | Are grants a snapshot per request? A seat removed during a request can then still allow that one request. | Yes. The other choice locks the subject's seat rows in every write. |

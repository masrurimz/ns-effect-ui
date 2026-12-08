import { FilterSchema, PrioritySchema } from "@ns-effect-ui/domain";
import * as Match from "effect/Match";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import * as Redacted from "effect/Redacted";
import * as Schema from "effect/Schema";
import { Head, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { AuthModeSchema, SignInPageNoDeps } from "../pages/sign-in/index.ts";
import { TasksPageNoDeps } from "../pages/tasks/index.ts";
import { AuthFailureReasonSchema, SessionQuery } from "../shared/auth/index.ts";
import { TriggerHaptic } from "../shared/device/index.ts";

export const PulseModelSchema = Schema.Struct({
  authError: Schema.String,
  authMode: AuthModeSchema,
  compactMode: Schema.Boolean,
  composerOpen: Schema.Boolean,
  draftPriority: PrioritySchema,
  draftTag: Schema.String,
  draftTitle: Schema.String,
  email: Schema.String,
  filter: FilterSchema,
  hapticsEnabled: Schema.Boolean,
  password: Schema.Redacted(Schema.String),
  syncCycle: Schema.Finite,
  taskError: Schema.String,
});

export type PulseModel = typeof PulseModelSchema.Type;

export const PulseMessageSchema = UiSchema.TaggedEnum({
  Authenticated: {},
  ClickedAuthenticate: {},
  ClickedOpenComposer: {},
  ClickedSyncFeed: {},
  CreatedTask: {},
  DeletedTask: { id: Schema.String },
  DeletedTaskSucceeded: {},
  FailedAuthentication: { reason: AuthFailureReasonSchema },
  FailedTask: { reason: Schema.String },
  RequestedCloseComposer: {},
  SelectedAuthMode: { mode: AuthModeSchema },
  SelectedDraftPriority: { priority: PrioritySchema },
  SelectedFilter: { filter: FilterSchema },
  SubmittedComposer: {},
  ToggledCompactMode: { checked: Schema.Boolean },
  ToggledHaptics: { checked: Schema.Boolean },
  ToggledTask: { id: Schema.String },
  UpdatedDraftTag: { value: Schema.String },
  UpdatedDraftTitle: { value: Schema.String },
  UpdatedEmail: { value: Schema.String },
  UpdatedPassword: { value: Schema.Redacted(Schema.String) },
  UpdatedTask: {},
});

export type PulseMessage = typeof PulseMessageSchema.Type;

export const PulseApp = Html.component({
  message: PulseMessageSchema,
  model: PulseModelSchema,
  name: "PulseApp",
  queries: {
    session: {
      args: () => ({ cycle: 0 }),
      query: SessionQuery,
    },
  },
}).make({
  head: () => [Head.title("Effect Pulse")],
  init: () => ({
    authError: "",
    authMode: "sign-in" as const,
    compactMode: false,
    composerOpen: false,
    draftPriority: "normal" as const,
    draftTag: "Feature",
    draftTitle: "",
    email: "",
    filter: "all" as const,
    hapticsEnabled: true,
    password: Redacted.make(""),
    syncCycle: 1,
    taskError: "",
  }),

  update: {
    Authenticated: ($) =>
      $.evolve({ authError: "", password: Redacted.make("") }).run(
        TriggerHaptic.make({
          enabled: $.model.hapticsEnabled,
          style: "success",
        })
      ),

    ClickedAuthenticate: ($) => $.model,

    ClickedOpenComposer: ($) =>
      $.evolve({
        composerOpen: true,
        draftPriority: "normal" as const,
        draftTag: "Feature",
        draftTitle: "",
      }).run(
        TriggerHaptic.make({ enabled: $.model.hapticsEnabled, style: "tap" })
      ),

    ClickedSyncFeed: ($) =>
      $.evolve({ syncCycle: (c) => c + 1 }).run(
        TriggerHaptic.make({ enabled: $.model.hapticsEnabled, style: "tap" })
      ),

    CreatedTask: ($) =>
      $.evolve({ composerOpen: false, draftTitle: "", taskError: "" }).run(
        TriggerHaptic.make({
          enabled: $.model.hapticsEnabled,
          style: "success",
        })
      ),

    DeletedTask: ($) => $.model,

    DeletedTaskSucceeded: ($) =>
      $.evolve({ taskError: "" }).run(
        TriggerHaptic.make({ enabled: $.model.hapticsEnabled, style: "thud" })
      ),

    FailedAuthentication: ($, { reason }) =>
      $.evolve({
        authError: Match.value(reason).pipe(
          Match.tag(
            "DecodeFailed",
            () => "The server returned an unexpected response."
          ),
          Match.tag("Forbidden", (failure) =>
            failure.rules.length > 0
              ? `Not allowed: ${failure.rules.join(", ")}`
              : "You are not allowed to sign in."
          ),
          Match.tag(
            "Network",
            () => "Cannot reach the server. Check your connection."
          ),
          Match.tag("RateLimited", (failure) => failure.message),
          Match.tag("Unauthorized", (failure) => failure.message),
          Match.exhaustive
        ),
      }).run(
        TriggerHaptic.make({
          enabled: $.model.hapticsEnabled,
          style: "warning",
        })
      ),

    FailedTask: ($, { reason }) =>
      $.evolve({ taskError: reason }).run(
        TriggerHaptic.make({
          enabled: $.model.hapticsEnabled,
          style: "warning",
        })
      ),

    RequestedCloseComposer: ($) =>
      $.evolve({ composerOpen: false }).run(
        TriggerHaptic.make({ enabled: $.model.hapticsEnabled, style: "tick" })
      ),

    SelectedAuthMode: ($, { mode }) =>
      $.evolve({ authError: "", authMode: mode }).run(
        TriggerHaptic.make({ enabled: $.model.hapticsEnabled, style: "tick" })
      ),

    SelectedDraftPriority: ($, { priority }) =>
      $.evolve({ draftPriority: priority }).run(
        TriggerHaptic.make({ enabled: $.model.hapticsEnabled, style: "tick" })
      ),

    SelectedFilter: ($, { filter }) =>
      $.evolve({ filter }).run(
        TriggerHaptic.make({ enabled: $.model.hapticsEnabled, style: "tick" })
      ),

    SubmittedComposer: ($) => $.model,

    ToggledCompactMode: ($, { checked }) =>
      $.evolve({ compactMode: checked }).run(
        TriggerHaptic.make({ enabled: $.model.hapticsEnabled, style: "tick" })
      ),

    ToggledHaptics: ($, { checked }) =>
      $.evolve({ hapticsEnabled: checked }).run(
        TriggerHaptic.make({ enabled: checked, style: "tick" })
      ),

    ToggledTask: ($) => $.model,

    UpdatedDraftTag: ($, { value }) => $.evolve({ draftTag: value }),

    UpdatedDraftTitle: ($, { value }) => $.evolve({ draftTitle: value }),

    UpdatedEmail: ($, { value }) => $.evolve({ email: value }),

    UpdatedPassword: ($, { value }) => $.evolve({ password: value }),

    UpdatedTask: ($) =>
      $.evolve({ taskError: "" }).run(
        TriggerHaptic.make({
          enabled: $.model.hapticsEnabled,
          style: "success",
        })
      ),
  },

  view: (h, model) => {
    const signedIn = AsyncResult.isSuccess(h.queries.session)
      ? h.queries.session.value
      : false;

    if (!signedIn) {
      return SignInPageNoDeps(h, {
        key: "sign-in",
        onEmit: {
          Authenticated: () => PulseMessageSchema.Authenticated(),
          AuthenticationFailed: ({ reason }) =>
            PulseMessageSchema.FailedAuthentication({ reason }),
          EmailUpdated: ({ value }) =>
            PulseMessageSchema.UpdatedEmail({ value }),
          PasswordUpdated: ({ value }) =>
            PulseMessageSchema.UpdatedPassword({ value }),
          SelectedAuthMode: ({ mode }) =>
            PulseMessageSchema.SelectedAuthMode({ mode }),
        },
        props: {
          authError: model.authError,
          authMode: model.authMode,
          email: model.email,
          password: model.password,
        },
      });
    }

    return TasksPageNoDeps(h, {
      key: "tasks",
      onEmit: {
        ClickedOpenComposer: () => PulseMessageSchema.ClickedOpenComposer(),
        ClickedSyncFeed: () => PulseMessageSchema.ClickedSyncFeed(),
        CreatedTask: () => PulseMessageSchema.CreatedTask(),
        DeletedTaskSucceeded: () => PulseMessageSchema.DeletedTaskSucceeded(),
        FailedTask: ({ reason }) => PulseMessageSchema.FailedTask({ reason }),
        RequestedCloseComposer: () =>
          PulseMessageSchema.RequestedCloseComposer(),
        SelectedDraftPriority: ({ priority }) =>
          PulseMessageSchema.SelectedDraftPriority({ priority }),
        SelectedFilter: ({ filter }) =>
          PulseMessageSchema.SelectedFilter({ filter }),
        ToggledCompactMode: ({ checked }) =>
          PulseMessageSchema.ToggledCompactMode({ checked }),
        ToggledHaptics: ({ checked }) =>
          PulseMessageSchema.ToggledHaptics({ checked }),
        UpdatedDraftTag: ({ value }) =>
          PulseMessageSchema.UpdatedDraftTag({ value }),
        UpdatedDraftTitle: ({ value }) =>
          PulseMessageSchema.UpdatedDraftTitle({ value }),
        UpdatedTask: () => PulseMessageSchema.UpdatedTask(),
      },
      props: {
        compactMode: model.compactMode,
        composerOpen: model.composerOpen,
        draftPriority: model.draftPriority,
        draftTag: model.draftTag,
        draftTitle: model.draftTitle,
        filter: model.filter,
        hapticsEnabled: model.hapticsEnabled,
        syncCycle: model.syncCycle,
        taskError: model.taskError,
      },
    });
  },
});

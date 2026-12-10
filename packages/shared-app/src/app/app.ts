import { FilterSchema, PrioritySchema } from "@ns-effect-ui/domain";
import * as DateTime from "effect/DateTime";
import * as Match from "effect/Match";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import * as Redacted from "effect/Redacted";
import * as Schema from "effect/Schema";
import { Head, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { ChartsPage } from "../pages/charts/index.ts";
import { AuthModeSchema, SignInPageNoDeps } from "../pages/sign-in/index.ts";
import { TasksPageNoDeps } from "../pages/tasks/index.ts";
import { AuthFailureReasonSchema, SessionQuery } from "../shared/auth/index.ts";
import { TriggerHaptic } from "../shared/device/index.ts";
import { APP_TITLE } from "../shared/ui/index.ts";

export const AppModelSchema = Schema.Struct({
  authError: Schema.String,
  authMode: AuthModeSchema,
  compactMode: Schema.Boolean,
  composerOpen: Schema.Boolean,
  draftDueDate: Schema.NullOr(Schema.DateTimeUtc),
  draftPriority: PrioritySchema,
  draftTag: Schema.String,
  draftTitle: Schema.String,
  dueDateOpen: Schema.Boolean,
  dueMonth: Schema.DateTimeUtc,
  dueToday: Schema.DateTimeUtc,
  email: Schema.String,
  filter: FilterSchema,
  hapticsEnabled: Schema.Boolean,
  password: Schema.Redacted(Schema.String),
  screen: Schema.Literals(["tasks", "charts"]),
  priorityOpen: Schema.Boolean,
  syncCycle: Schema.Finite,
  taskError: Schema.String,
});

export type AppModel = typeof AppModelSchema.Type;

export const AppMessageSchema = UiSchema.TaggedEnum({
  Authenticated: {},
  ClickedAuthenticate: {},
  ClickedOpenCharts: {},
  ClickedOpenComposer: {},
  ClickedSyncFeed: {},
  CreatedTask: {},
  DeletedTask: { id: Schema.String },
  DeletedTaskSucceeded: {},
  FailedAuthentication: { reason: AuthFailureReasonSchema },
  FailedTask: { reason: Schema.String },
  RequestedCloseCharts: {},
  RequestedCloseComposer: {},
  RequestedCloseDueDate: {},
  RequestedClosePriority: {},
  RequestedDueMonth: { month: Schema.DateTimeUtc },
  RequestedOpenDueDate: {},
  RequestedOpenPriority: {},
  SelectedAuthMode: { mode: AuthModeSchema },
  SelectedDraftDueDate: { date: Schema.NullOr(Schema.DateTimeUtc) },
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

export type AppMessage = typeof AppMessageSchema.Type;

export const App = Html.component({
  message: AppMessageSchema,
  model: AppModelSchema,
  name: "App",
  queries: {
    session: {
      args: () => ({ cycle: 0 }),
      query: SessionQuery,
    },
  },
}).make({
  head: () => [Head.title(APP_TITLE)],
  init: () => {
    const today = DateTime.removeTime(DateTime.nowUnsafe());

    return {
      authError: "",
      authMode: "sign-in" as const,
      compactMode: false,
      composerOpen: false,
      draftDueDate: null,
      draftPriority: "normal" as const,
      draftTag: "Feature",
      draftTitle: "",
      dueDateOpen: false,
      dueMonth: today,
      dueToday: today,
      email: "",
      filter: "all" as const,
      hapticsEnabled: true,
      password: Redacted.make(""),
      priorityOpen: false,
      screen: "tasks" as const,
      syncCycle: 1,
      taskError: "",
    };
  },

  update: {
    Authenticated: ($) =>
      $.evolve({ authError: "", password: Redacted.make("") }).run(
        TriggerHaptic.make({
          enabled: $.model.hapticsEnabled,
          style: "success",
        })
      ),

    ClickedAuthenticate: ($) => $.model,
    ClickedOpenCharts: ($) => $.evolve({ screen: "charts" as const }),

    ClickedOpenComposer: ($) =>
      $.evolve({
        composerOpen: true,
        draftDueDate: null,
        draftPriority: "normal" as const,
        draftTag: "Feature",
        draftTitle: "",
        dueDateOpen: false,
        dueMonth: $.model.dueToday,
        priorityOpen: false,
      }).run(
        TriggerHaptic.make({ enabled: $.model.hapticsEnabled, style: "tap" })
      ),

    ClickedSyncFeed: ($) =>
      $.evolve({ syncCycle: (c) => c + 1 }).run(
        TriggerHaptic.make({ enabled: $.model.hapticsEnabled, style: "tap" })
      ),

    CreatedTask: ($) =>
      $.evolve({
        composerOpen: false,
        draftDueDate: null,
        draftTitle: "",
        dueDateOpen: false,
        priorityOpen: false,
        taskError: "",
      }).run(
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

    RequestedCloseCharts: ($) => $.evolve({ screen: "tasks" as const }),

    RequestedCloseComposer: ($) =>
      $.evolve({ composerOpen: false }).run(
        TriggerHaptic.make({ enabled: $.model.hapticsEnabled, style: "tick" })
      ),

    RequestedCloseDueDate: ($) => $.evolve({ dueDateOpen: false }),

    RequestedClosePriority: ($) => $.evolve({ priorityOpen: false }),

    RequestedDueMonth: ($, { month }) => $.evolve({ dueMonth: month }),

    RequestedOpenDueDate: ($) => $.evolve({ dueDateOpen: true }),

    RequestedOpenPriority: ($) => $.evolve({ priorityOpen: true }),

    SelectedAuthMode: ($, { mode }) =>
      $.evolve({ authError: "", authMode: mode }).run(
        TriggerHaptic.make({ enabled: $.model.hapticsEnabled, style: "tick" })
      ),

    SelectedDraftDueDate: ($, { date }) =>
      $.evolve({ draftDueDate: date, dueDateOpen: false }).run(
        TriggerHaptic.make({ enabled: $.model.hapticsEnabled, style: "tick" })
      ),

    SelectedDraftPriority: ($, { priority }) =>
      $.evolve({ draftPriority: priority, priorityOpen: false }).run(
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
          Authenticated: () => AppMessageSchema.Authenticated(),
          AuthenticationFailed: ({ reason }) =>
            AppMessageSchema.FailedAuthentication({ reason }),
          EmailUpdated: ({ value }) => AppMessageSchema.UpdatedEmail({ value }),
          PasswordUpdated: ({ value }) =>
            AppMessageSchema.UpdatedPassword({ value }),
          SelectedAuthMode: ({ mode }) =>
            AppMessageSchema.SelectedAuthMode({ mode }),
        },
        props: {
          authError: model.authError,
          authMode: model.authMode,
          email: model.email,
          password: model.password,
        },
      });
    }

    if (model.screen === "charts") {
      return ChartsPage(h, {
        key: "charts",
        onEmit: {
          RequestedClose: () => AppMessageSchema.RequestedCloseCharts(),
        },
      });
    }

    return TasksPageNoDeps(h, {
      key: "tasks",
      onEmit: {
        ClickedOpenCharts: () => AppMessageSchema.ClickedOpenCharts(),
        ClickedOpenComposer: () => AppMessageSchema.ClickedOpenComposer(),
        ClickedSyncFeed: () => AppMessageSchema.ClickedSyncFeed(),
        CreatedTask: () => AppMessageSchema.CreatedTask(),
        DeletedTaskSucceeded: () => AppMessageSchema.DeletedTaskSucceeded(),
        FailedTask: ({ reason }) => AppMessageSchema.FailedTask({ reason }),
        RequestedCloseComposer: () => AppMessageSchema.RequestedCloseComposer(),
        RequestedCloseDueDate: () => AppMessageSchema.RequestedCloseDueDate(),
        RequestedClosePriority: () => AppMessageSchema.RequestedClosePriority(),
        RequestedDueMonth: ({ month }) =>
          AppMessageSchema.RequestedDueMonth({ month }),
        RequestedOpenDueDate: () => AppMessageSchema.RequestedOpenDueDate(),
        RequestedOpenPriority: () => AppMessageSchema.RequestedOpenPriority(),
        SelectedDraftDueDate: ({ date }) =>
          AppMessageSchema.SelectedDraftDueDate({ date }),
        SelectedDraftPriority: ({ priority }) =>
          AppMessageSchema.SelectedDraftPriority({ priority }),
        SelectedFilter: ({ filter }) =>
          AppMessageSchema.SelectedFilter({ filter }),
        ToggledCompactMode: ({ checked }) =>
          AppMessageSchema.ToggledCompactMode({ checked }),
        ToggledHaptics: ({ checked }) =>
          AppMessageSchema.ToggledHaptics({ checked }),
        UpdatedDraftTag: ({ value }) =>
          AppMessageSchema.UpdatedDraftTag({ value }),
        UpdatedDraftTitle: ({ value }) =>
          AppMessageSchema.UpdatedDraftTitle({ value }),
        UpdatedTask: () => AppMessageSchema.UpdatedTask(),
      },
      props: {
        compactMode: model.compactMode,
        composerOpen: model.composerOpen,
        draftDueDate: model.draftDueDate,
        draftPriority: model.draftPriority,
        draftTag: model.draftTag,
        draftTitle: model.draftTitle,
        dueDateOpen: model.dueDateOpen,
        dueMonth: model.dueMonth,
        dueToday: model.dueToday,
        filter: model.filter,
        hapticsEnabled: model.hapticsEnabled,
        priorityOpen: model.priorityOpen,
        syncCycle: model.syncCycle,
        taskError: model.taskError,
      },
    });
  },
});

import type { Filter, Priority } from "@ns-effect-ui/domain";
import { FilterSchema, PrioritySchema } from "@ns-effect-ui/domain";
import * as Match from "effect/Match";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import * as Redacted from "effect/Redacted";
import * as Schema from "effect/Schema";
import { Command, Head, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { Switch } from "effect/ui/kit";

import { AuthFailureReasonSchema } from "../api/auth-failure.ts";
import { Authenticate, AuthModeSchema } from "../domain/authenticate.ts";
import { CreateTaskCommand } from "../domain/create-task.ts";
import { DeleteTaskCommand } from "../domain/delete-task.ts";
import { TriggerHaptic } from "../domain/haptic.ts";
import { SessionQuery } from "../domain/session.ts";
import { FetchPulseSnapshot } from "../domain/snapshot.ts";
import { TasksQuery } from "../domain/tasks-query.ts";
import { ToggleTaskCommand } from "../domain/toggle-task.ts";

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

const priorityLabel: Record<Priority, string> = {
  high: "High",
  low: "Low",
  normal: "Normal",
};

const priorityBadgeClass: Record<Priority, string> = {
  high: "ep-priority-high",
  low: "ep-priority-low",
  normal: "ep-priority-normal",
};

const filterLabels: readonly (readonly [Filter, string])[] = [
  ["all", "All"],
  ["active", "Active"],
  ["done", "Done"],
];

const priorities: readonly Priority[] = ["high", "normal", "low"];

export const PulseApp = Html.component({
  message: PulseMessageSchema,
  model: PulseModelSchema,
  name: "PulseApp",
  queries: {
    session: {
      args: () => ({ cycle: 0 }),
      query: SessionQuery,
    },
    snapshot: {
      args: ({ model }) => ({ cycle: model.syncCycle }),
      query: FetchPulseSnapshot,
    },
    tasks: {
      args: () => ({}),
      query: TasksQuery,
    },
  },
}).make({
  head: ({ queries }) => {
    if (AsyncResult.isSuccess(queries.tasks)) {
      const remaining = queries.tasks.value.filter((t) => !t.done).length;

      return [
        Head.title(
          remaining > 0 ? `Effect Pulse (${remaining})` : "Effect Pulse"
        ),
      ];
    }

    return [Head.title("Effect Pulse")];
  },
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

    ClickedAuthenticate: ($) =>
      $.run(
        Authenticate.make({
          email: $.model.email,
          mode: $.model.authMode,
          password: $.model.password,
        }).pipe(
          Command.match({
            onFailure: (error) =>
              PulseMessageSchema.FailedAuthentication({ reason: error.reason }),
            onSuccess: () => PulseMessageSchema.Authenticated(),
          })
        )
      ),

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

    DeletedTask: ($, { id }) =>
      $.run(
        DeleteTaskCommand.make({ id }).pipe(
          Command.match({
            onFailure: () =>
              PulseMessageSchema.FailedTask({
                reason: "The task could not be deleted.",
              }),
            onSuccess: () => PulseMessageSchema.DeletedTaskSucceeded(),
          })
        )
      ),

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

    SubmittedComposer: ($) => {
      const title = $.model.draftTitle.trim();

      if (!title) {
        return $.run(
          TriggerHaptic.make({
            enabled: $.model.hapticsEnabled,
            style: "warning",
          })
        );
      }

      const tag = $.model.draftTag.trim() || "General";

      return $.run(
        CreateTaskCommand.make({
          priority: $.model.draftPriority,
          tag,
          title,
        }).pipe(
          Command.match({
            onFailure: () =>
              PulseMessageSchema.FailedTask({
                reason: "The task could not be created.",
              }),
            onSuccess: () => PulseMessageSchema.CreatedTask(),
          })
        )
      );
    },

    ToggledCompactMode: ($, { checked }) =>
      $.evolve({ compactMode: checked }).run(
        TriggerHaptic.make({ enabled: $.model.hapticsEnabled, style: "tick" })
      ),

    ToggledHaptics: ($, { checked }) =>
      $.evolve({ hapticsEnabled: checked }).run(
        TriggerHaptic.make({ enabled: checked, style: "tick" })
      ),

    ToggledTask: ($, { id }) =>
      $.run(
        ToggleTaskCommand.make({ id }).pipe(
          Command.match({
            onFailure: () =>
              PulseMessageSchema.FailedTask({
                reason: "The task could not be updated.",
              }),
            onSuccess: () => PulseMessageSchema.UpdatedTask(),
          })
        )
      ),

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

    const signedOut = !signedIn;

    const tasks = AsyncResult.isSuccess(h.queries.tasks)
      ? h.queries.tasks.value
      : [];

    const total = tasks.length;
    const completed = tasks.filter((t) => t.done).length;
    const rate = total === 0 ? 0 : Math.round((completed / total) * 100);

    const visibleTasks = tasks.filter((t) => {
      if (model.filter === "active") {
        return !t.done;
      }

      if (model.filter === "done") {
        return t.done;
      }

      return true;
    });

    const snapshot = AsyncResult.isSuccess(h.queries.snapshot)
      ? h.queries.snapshot.value
      : undefined;

    const syncing = AsyncResult.isWaiting(h.queries.snapshot);
    const tasksLoading = AsyncResult.isWaiting(h.queries.tasks);

    const tasksError = AsyncResult.isFailure(h.queries.tasks)
      ? "Tasks could not be loaded."
      : model.taskError;

    let taskStatus;

    if (tasksLoading) {
      taskStatus = h.p
        .id("tasks-loading")
        .class("py-6 text-center text-sm text-muted-foreground")
        .children("Loading tasks...");
    } else if (tasksError === "") {
      taskStatus = undefined;
    } else {
      taskStatus = h.p
        .id("task-error")
        .attr("role", "alert")
        .class("py-6 text-center text-sm text-red-500")
        .children(tasksError);
    }

    if (signedOut) {
      return h.main
        .class(
          "flex flex-col gap-4 p-4 pb-24 bg-background text-foreground w-full"
        )
        .children(
          h.section
            .class("ep-hero-banner flex flex-col gap-3 p-5 rounded-2xl")
            .children(
              h.h1.class("text-2xl font-bold").children("Effect Pulse"),
              h.p
                .class("ep-hero-subtitle text-sm")
                .children("Sign in to sync tasks across devices.")
            ),
          h.section
            .class(
              "flex flex-col gap-4 p-5 rounded-2xl bg-card border border-border"
            )
            .children(
              h.div.class("flex flex-row gap-2").children(
                h.button
                  .id("auth-mode-sign-in")
                  .attr("type", "button")
                  .attr("data-active", String(model.authMode === "sign-in"))
                  .class(
                    "ep-filter-btn px-3 py-2 rounded-lg text-xs font-semibold"
                  )
                  .on(
                    "click",
                    PulseMessageSchema.SelectedAuthMode({ mode: "sign-in" })
                  )
                  .children("Sign in"),
                h.button
                  .id("auth-mode-sign-up")
                  .attr("type", "button")
                  .attr("data-active", String(model.authMode === "sign-up"))
                  .class(
                    "ep-filter-btn px-3 py-2 rounded-lg text-xs font-semibold"
                  )
                  .on(
                    "click",
                    PulseMessageSchema.SelectedAuthMode({ mode: "sign-up" })
                  )
                  .children("Sign up")
              ),
              h.form
                .class("flex flex-col gap-4")
                .on("submit", PulseMessageSchema.ClickedAuthenticate())
                .children(
                  h.div.class("flex flex-col gap-1.5").children(
                    h.label
                      .attr("for", "email-input")
                      .class("text-xs font-semibold text-muted-foreground")
                      .children("Email"),
                    h.input
                      .id("email-input")
                      .attr("name", "email")
                      .attr("type", "email")
                      .attr("autocomplete", "email")
                      .attr("placeholder", "you@example.com")
                      .class(
                        "w-full px-3 py-2.5 rounded-xl bg-background text-foreground border border-border text-sm"
                      )
                      .value(model.email)
                      .on("input", ({ value }) =>
                        PulseMessageSchema.UpdatedEmail({ value })
                      )
                  ),
                  h.div.class("flex flex-col gap-1.5").children(
                    h.label
                      .attr("for", "password-input")
                      .class("text-xs font-semibold text-muted-foreground")
                      .children("Password"),
                    h.input
                      .id("password-input")
                      .attr("name", "password")
                      .attr("type", "password")
                      .attr(
                        "autocomplete",
                        model.authMode === "sign-in"
                          ? "current-password"
                          : "new-password"
                      )
                      .attr("placeholder", "Password")
                      .class(
                        "w-full px-3 py-2.5 rounded-xl bg-background text-foreground border border-border text-sm"
                      )
                      .value(Redacted.value(model.password))
                      .on("input", ({ value }) =>
                        PulseMessageSchema.UpdatedPassword({
                          value: Redacted.make(value),
                        })
                      )
                  ),
                  model.authError === ""
                    ? h.p
                        .class("text-xs text-muted-foreground")
                        .children(
                          model.authMode === "sign-in"
                            ? "Use your existing account."
                            : "Create an account with your email and password."
                        )
                    : h.p
                        .id("auth-error")
                        .attr("role", "alert")
                        .class("text-xs text-red-500")
                        .children(model.authError),
                  h.button
                    .id("submit-auth-btn")
                    .attr("type", "submit")
                    .class(
                      "px-4 py-2.5 rounded-xl bg-primary text-primary-foreground text-xs font-semibold"
                    )
                    .children(
                      model.authMode === "sign-in" ? "Sign in" : "Sign up"
                    )
                )
            )
        );
    }

    const rowPad = model.compactMode ? "px-3 py-2" : "px-4 py-3";

    return h.main
      .class(
        "flex flex-col gap-4 p-4 pb-24 bg-background text-foreground w-full"
      )
      .children(
        h.section
          .class("ep-hero-banner flex flex-col gap-3 p-5 rounded-2xl")
          .children(
            h.div
              .class("flex flex-row items-center justify-between gap-2")
              .children(
                h.span
                  .class(
                    "ep-hero-pill px-3 py-1 rounded-full text-xs font-semibold"
                  )
                  .children(snapshot ? snapshot.runtimeLabel : "Connecting..."),
                h.span
                  .class(
                    "ep-hero-pill px-3 py-1 rounded-full text-xs font-semibold"
                  )
                  .children(snapshot ? `Rev #${snapshot.revision}` : "Syncing")
              ),
            h.h1.class("text-2xl font-bold").children("Effect Pulse"),
            h.p
              .class("ep-hero-subtitle text-sm")
              .children(
                "One Effect UI component tree and shared Tailwind CSS, rendered natively with MasonKit on iOS/Android and BrowserHost on Web."
              )
          ),

        h.section
          .class("grid grid-cols-3 gap-3")
          .children(
            h.div
              .class(
                "flex flex-col gap-1 p-3 rounded-xl bg-card border border-border"
              )
              .children(
                h.span
                  .class("text-xs font-medium text-muted-foreground")
                  .children("Tasks"),
                h.p
                  .id("stat-total")
                  .class("text-2xl font-bold text-foreground")
                  .children(String(total))
              ),
            h.div
              .class(
                "flex flex-col gap-1 p-3 rounded-xl bg-card border border-border"
              )
              .children(
                h.span
                  .class("text-xs font-medium text-muted-foreground")
                  .children("Done"),
                h.p
                  .id("stat-done")
                  .class("text-2xl font-bold text-brand")
                  .children(String(completed))
              ),
            h.div
              .class(
                "flex flex-col gap-1 p-3 rounded-xl bg-card border border-border"
              )
              .children(
                h.span
                  .class("text-xs font-medium text-muted-foreground")
                  .children("Progress"),
                h.p
                  .id("stat-rate")
                  .class("text-2xl font-bold text-foreground")
                  .children(`${rate}%`)
              )
          ),

        h.section
          .class("flex flex-row items-center justify-between gap-2")
          .children(
            h.div.class("flex flex-row items-center gap-2").children(
              ...filterLabels.map(([key, label]) =>
                h.button
                  .key(key)
                  .id(`filter-${key}`)
                  .attr("type", "button")
                  .attr("data-active", String(model.filter === key))
                  .class(
                    "ep-filter-btn px-3 py-2 rounded-lg text-xs font-semibold"
                  )
                  .on(
                    "click",
                    PulseMessageSchema.SelectedFilter({ filter: key })
                  )
                  .children(label)
              )
            ),
            h.button
              .id("new-task-btn")
              .attr("type", "button")
              .class(
                "px-4 py-2 rounded-lg bg-primary text-primary-foreground text-xs font-semibold"
              )
              .on("click", PulseMessageSchema.ClickedOpenComposer())
              .children("+ New Task")
          ),

        h.section
          .class(
            "flex flex-col gap-2 p-4 rounded-2xl bg-card border border-border"
          )
          .children(
            h.div
              .class("flex flex-row items-center justify-between mb-1")
              .children(
                h.h2
                  .class("text-base font-bold text-foreground")
                  .children("Active Milestones"),
                h.span
                  .class("text-xs font-medium text-muted-foreground")
                  .children(`${visibleTasks.length} shown`)
              ),
            taskStatus ??
              (visibleTasks.length === 0
                ? h.p
                    .class("py-6 text-center text-sm text-muted-foreground")
                    .children(
                      'No tasks in this view. Tap "+ New Task" to add one.'
                    )
                : visibleTasks.map((task) =>
                    h.div
                      .key(task.id)
                      .class(
                        `flex flex-row items-center justify-between gap-3 ${rowPad} rounded-xl bg-background border border-border`
                      )
                      .children(
                        h.button
                          .attr("type", "button")
                          .class(
                            "flex flex-row items-center gap-3 flex-1 min-w-0 text-left"
                          )
                          .on(
                            "click",
                            PulseMessageSchema.ToggledTask({ id: task.id })
                          )
                          .children(
                            h.span
                              .attr("data-done", String(task.done))
                              .class(
                                "ep-check-circle flex items-center justify-center w-6 h-6 rounded-full border-2 text-xs font-bold"
                              )
                              .children(task.done ? "✓" : ""),
                            h.div
                              .class(
                                "flex flex-col gap-1 flex-1 min-w-0 text-left"
                              )
                              .children(
                                h.p
                                  .attr("data-done", String(task.done))
                                  .class(
                                    "ep-task-title text-sm font-semibold text-foreground text-left"
                                  )
                                  .children(task.title),
                                h.div
                                  .class("flex flex-row items-center gap-2")
                                  .children(
                                    h.span
                                      .class(
                                        `${priorityBadgeClass[task.priority]} px-2 py-0.5 rounded-full text-xs font-semibold`
                                      )
                                      .children(priorityLabel[task.priority]),
                                    h.span
                                      .class("text-xs text-muted-foreground")
                                      .children(task.tag)
                                  )
                              )
                          ),
                        h.button
                          .attr("type", "button")
                          .attr("aria-label", `Delete ${task.title}`)
                          .class(
                            "px-2 py-1 rounded-lg bg-secondary text-muted-foreground text-xs font-semibold"
                          )
                          .on(
                            "click",
                            PulseMessageSchema.DeletedTask({ id: task.id })
                          )
                          .children("✕")
                      )
                  ))
          ),

        h.section
          .class(
            "flex flex-col gap-3 p-4 rounded-2xl bg-card border border-border"
          )
          .children(
            h.h2
              .class("text-base font-bold text-foreground")
              .children("Effect UI Kit + Platform Layers"),
            h.div
              .class("flex flex-row items-center justify-between gap-3")
              .children(
                h.div
                  .class("flex flex-col flex-1 min-w-0")
                  .children(
                    h.p
                      .class("text-sm font-semibold text-foreground")
                      .children("Native Haptics Layer"),
                    h.p
                      .class("text-xs text-muted-foreground")
                      .children(
                        "Dispatches UIFeedbackGenerator on iOS & VibrationEffect on Android"
                      )
                  ),
                Switch(h, {
                  onToggle: ({ checked }) =>
                    PulseMessageSchema.ToggledHaptics({ checked }),
                  props: { checked: model.hapticsEnabled, name: "haptics" },
                  view: (parts) =>
                    parts
                      .root(
                        h.button
                          .id("switch-haptics")
                          .attr("aria-label", "Native Haptics Layer")
                          .class("ep-switch-track w-12 h-7 p-1 rounded-full")
                      )
                      .children(
                        parts.thumb(
                          h.span.class("ep-switch-thumb w-5 h-5 rounded-full")
                        )
                      ),
                })
              ),
            h.div
              .class("flex flex-row items-center justify-between gap-3")
              .children(
                h.div
                  .class("flex flex-col flex-1 min-w-0")
                  .children(
                    h.p
                      .class("text-sm font-semibold text-foreground")
                      .children("Compact Density"),
                    h.p
                      .class("text-xs text-muted-foreground")
                      .children(
                        "Powered by effect/ui/kit headless Switch state"
                      )
                  ),
                Switch(h, {
                  onToggle: ({ checked }) =>
                    PulseMessageSchema.ToggledCompactMode({ checked }),
                  props: { checked: model.compactMode, name: "compact" },
                  view: (parts) =>
                    parts
                      .root(
                        h.button
                          .id("switch-compact")
                          .attr("aria-label", "Compact Density")
                          .class("ep-switch-track w-12 h-7 p-1 rounded-full")
                      )
                      .children(
                        parts.thumb(
                          h.span.class("ep-switch-thumb w-5 h-5 rounded-full")
                        )
                      ),
                })
              )
          ),

        h.section
          .class(
            "flex flex-col gap-3 p-4 rounded-2xl bg-card border border-border"
          )
          .children(
            h.div
              .class("flex flex-row items-center justify-between gap-2")
              .children(
                h.div
                  .class("flex flex-row items-center gap-2")
                  .children(
                    h.span.class("ep-dot-live w-2.5 h-2.5 rounded-full"),
                    h.h2
                      .class("text-base font-bold text-foreground")
                      .children("Effect Query Runtime")
                  ),
                h.button
                  .id("sync-feed-btn")
                  .attr("type", "button")
                  .class(
                    "px-3 py-1.5 rounded-lg bg-secondary text-secondary-foreground text-xs font-semibold"
                  )
                  .on("click", PulseMessageSchema.ClickedSyncFeed())
                  .children(syncing ? "Syncing..." : "Refresh")
              ),
            snapshot
              ? h.div
                  .class("flex flex-col gap-1")
                  .children(
                    h.p
                      .id("telemetry-status")
                      .class("text-sm font-semibold text-foreground")
                      .children(snapshot.status),
                    h.p
                      .class("text-xs text-muted-foreground")
                      .children(
                        `Host: ${snapshot.hostLabel} • Frame budget: ${snapshot.latencyMs}ms`
                      )
                  )
              : h.p
                  .class("text-sm text-muted-foreground")
                  .children("Querying Effect fiber runtime...")
          ),

        h.dialog
          .id("task-composer-dialog")
          .modal(model.composerOpen)
          .class(
            "p-0 rounded-2xl bg-card text-card-foreground border border-border w-full max-w-md"
          )
          .on("cancel", PulseMessageSchema.RequestedCloseComposer())
          .children(
            h.form
              .class("flex flex-col gap-4 p-5")
              .on("submit", PulseMessageSchema.SubmittedComposer())
              .children(
                h.div
                  .class("flex flex-row items-center justify-between")
                  .children(
                    h.h2
                      .class("text-lg font-bold text-foreground")
                      .children("New Milestone"),
                    h.button
                      .id("close-composer-btn")
                      .attr("type", "button")
                      .class(
                        "px-2 py-1 rounded-lg bg-secondary text-muted-foreground text-xs font-semibold"
                      )
                      .on("click", PulseMessageSchema.RequestedCloseComposer())
                      .children("Close")
                  ),
                h.div.class("flex flex-col gap-1.5").children(
                  h.label
                    .class("text-xs font-semibold text-muted-foreground")
                    .children("Milestone Title"),
                  h.input
                    .id("draft-title-input")
                    .attr("name", "title")
                    .attr("placeholder", "e.g. Ship Effect UI on iOS")
                    .class(
                      "w-full px-3 py-2.5 rounded-xl bg-background text-foreground border border-border text-sm"
                    )
                    .value(model.draftTitle)
                    .on("input", ({ value }) =>
                      PulseMessageSchema.UpdatedDraftTitle({ value })
                    )
                ),
                h.div.class("flex flex-col gap-1.5").children(
                  h.label
                    .class("text-xs font-semibold text-muted-foreground")
                    .children("Category Tag"),
                  h.input
                    .id("draft-tag-input")
                    .attr("name", "tag")
                    .attr("placeholder", "Core, Layout, Platform...")
                    .class(
                      "w-full px-3 py-2.5 rounded-xl bg-background text-foreground border border-border text-sm"
                    )
                    .value(model.draftTag)
                    .on("input", ({ value }) =>
                      PulseMessageSchema.UpdatedDraftTag({ value })
                    )
                ),
                h.div.class("flex flex-col gap-1.5").children(
                  h.label
                    .class("text-xs font-semibold text-muted-foreground")
                    .children("Priority"),
                  h.div.class("grid grid-cols-3 gap-2").children(
                    ...priorities.map((p) =>
                      h.button
                        .key(p)
                        .attr("type", "button")
                        .attr(
                          "data-selected",
                          String(model.draftPriority === p)
                        )
                        .class(
                          "ep-priority-pick py-2 rounded-lg border text-xs font-semibold"
                        )
                        .on(
                          "click",
                          PulseMessageSchema.SelectedDraftPriority({
                            priority: p,
                          })
                        )
                        .children(priorityLabel[p])
                    )
                  )
                ),
                h.div
                  .class("flex flex-row items-center justify-end gap-2 mt-1")
                  .children(
                    h.button
                      .attr("type", "button")
                      .class(
                        "px-4 py-2.5 rounded-xl bg-secondary text-secondary-foreground text-xs font-semibold"
                      )
                      .on("click", PulseMessageSchema.RequestedCloseComposer())
                      .children("Cancel"),
                    h.button
                      .id("submit-task-btn")
                      .attr("type", "submit")
                      .class(
                        "px-4 py-2.5 rounded-xl bg-primary text-primary-foreground text-xs font-semibold"
                      )
                      .children("Create Task")
                  )
              )
          )
      );
  },
});

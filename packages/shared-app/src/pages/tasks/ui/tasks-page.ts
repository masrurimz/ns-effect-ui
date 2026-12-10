import type { Filter, Priority } from "@ns-effect-ui/domain";
import { FilterSchema, PrioritySchema } from "@ns-effect-ui/domain";
import * as Layer from "effect/Layer";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import * as Schema from "effect/Schema";
import { Command, Component, Head, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { Switch } from "effect/ui/kit";
import { ChevronLeft, Plus } from "lucide";

import { TasksQuery } from "../../../shared/api/index.ts";
import {
  FetchSnapshot,
  watchInsets,
  watchKeyboard,
} from "../../../shared/device/index.ts";
import type {
  Snapshot,
  WindowInsetsState,
} from "../../../shared/device/index.ts";
import {
  APP_TITLE,
  Chart,
  ChartSpec,
  LucideIcon,
  PickerCombobox,
  PickerSelect,
  pickerSurface,
} from "../../../shared/ui/index.ts";
import { CreateTaskCommand } from "./create-task.ts";
import { DeleteTaskCommand } from "./delete-task.ts";
import { ToggleTaskCommand } from "./toggle-task.ts";

export const TasksPagePropsSchema = Schema.Struct({
  compactMode: Schema.Boolean,
  composerOpen: Schema.Boolean,
  draftPriority: PrioritySchema,
  draftTag: Schema.String,
  draftTitle: Schema.String,
  filter: FilterSchema,
  hapticsEnabled: Schema.Boolean,
  priorityOpen: Schema.Boolean,
  syncCycle: Schema.Finite,
  tagOpen: Schema.Boolean,
  taskError: Schema.String,
});

export type TasksPageProps = typeof TasksPagePropsSchema.Type;

export const TasksPageModelSchema = Schema.Struct({
  insetBottom: Schema.Finite,
  insetTop: Schema.Finite,
  keyboardHeight: Schema.Finite,
});

export type TasksPageModel = typeof TasksPageModelSchema.Type;

export const TasksPageEventsSchema = UiSchema.TaggedEnum({
  ClickedOpenCharts: {},
  ClickedOpenComposer: {},
  ClickedSyncFeed: {},
  CreatedTask: {},
  DeletedTaskSucceeded: {},
  FailedTask: { reason: Schema.String },
  PickedDraftTag: { value: Schema.String },
  RequestedCloseComposer: {},
  RequestedClosePriority: {},
  RequestedCloseTag: {},
  RequestedOpenPriority: {},
  RequestedOpenTag: {},
  SelectedDraftPriority: { priority: PrioritySchema },
  SelectedFilter: { filter: FilterSchema },
  ToggledCompactMode: { checked: Schema.Boolean },
  ToggledHaptics: { checked: Schema.Boolean },
  UpdatedDraftTag: { value: Schema.String },
  UpdatedDraftTitle: { value: Schema.String },
  UpdatedTask: {},
});

export type TasksPageEvent = typeof TasksPageEventsSchema.Type;

export const TasksPageMessageSchema = UiSchema.TaggedEnum({
  ClickedOpenCharts: {},
  ClickedOpenComposer: {},
  ClickedSyncFeed: {},
  CreatedTask: {},
  DeletedTask: { id: Schema.String },
  DeletedTaskSucceeded: {},
  FailedTask: { reason: Schema.String },
  InsetsChanged: { bottom: Schema.Finite, top: Schema.Finite },
  KeyboardChanged: { height: Schema.Finite, visible: Schema.Boolean },
  PickedDraftTag: { value: Schema.String },
  RequestedCloseComposer: {},
  RequestedClosePriority: {},
  RequestedCloseTag: {},
  RequestedOpenPriority: {},
  RequestedOpenTag: {},
  SelectedDraftPriority: { priority: PrioritySchema },
  SelectedFilter: { filter: FilterSchema },
  SubmittedComposer: {},
  ToggledCompactMode: { checked: Schema.Boolean },
  ToggledHaptics: { checked: Schema.Boolean },
  ToggledTask: { id: Schema.String },
  UpdatedDraftTag: { value: Schema.String },
  UpdatedDraftTitle: { value: Schema.String },
  UpdatedTask: {},
});

export type TasksPageMessage = typeof TasksPageMessageSchema.Type;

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

const presentationForSnapshot = (
  snapshot: Snapshot | undefined,
  insets: WindowInsetsState
) => {
  const isNative = snapshot?.isNative === true;

  const width = snapshot?.width ?? 0;

  const phoneComposer = isNative || width < 768;

  return {
    composerFormClass: phoneComposer
      ? "flex flex-col gap-4"
      : "flex min-h-0 flex-1 flex-col gap-4 p-5",
    composerInsetsStyle:
      insets.top > 0 ? { paddingTop: `${16 + insets.top}px` } : {},
    dashboardInsetsStyle:
      insets.bottom > 0 || insets.top > 0
        ? {
            paddingBottom: `${96 + insets.bottom}px`,
            paddingTop: "16px",
          }
        : {},
    phoneComposer,
    sheetEdgeToEdge: isNative,
    statusBarHeight: insets.top,
    surface: pickerSurface({
      host: isNative ? "device" : "web",
      overlayOpen: !phoneComposer,
      pointer: snapshot?.pointerCoarse === true ? "coarse" : "fine",
      width,
    }),
  };
};

const priorities: readonly Priority[] = ["high", "normal", "low"];

export const TasksPageNoDeps = Html.component({
  events: TasksPageEventsSchema,
  message: TasksPageMessageSchema,
  model: TasksPageModelSchema,
  name: "TasksPage",
  props: TasksPagePropsSchema,
  queries: {
    snapshot: {
      args: ({ props }) => ({ cycle: props.syncCycle }),
      query: FetchSnapshot,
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
        Head.title(remaining > 0 ? `${APP_TITLE} (${remaining})` : APP_TITLE),
      ];
    }

    return [Head.title(APP_TITLE)];
  },
  init: () => ({ insetBottom: 0, insetTop: 0, keyboardHeight: 0 }),
  subscriptions: () => [
    watchKeyboard((state) =>
      TasksPageMessageSchema.KeyboardChanged({
        height: state.height,
        visible: state.visible,
      })
    ),
    watchInsets((state) =>
      TasksPageMessageSchema.InsetsChanged({
        bottom: state.bottom,
        top: state.top,
      })
    ),
  ],
  update: {
    ClickedOpenCharts: ($) => $.emit(TasksPageEventsSchema.ClickedOpenCharts()),
    ClickedOpenComposer: ($) =>
      $.emit(TasksPageEventsSchema.ClickedOpenComposer()),
    ClickedSyncFeed: ($) => $.emit(TasksPageEventsSchema.ClickedSyncFeed()),
    CreatedTask: ($) => $.emit(TasksPageEventsSchema.CreatedTask()),
    DeletedTask: ($, { id }) =>
      $.run(
        DeleteTaskCommand.make({ id }).pipe(
          Command.match({
            onFailure: () =>
              TasksPageMessageSchema.FailedTask({
                reason: "The task could not be deleted.",
              }),
            onSuccess: () => TasksPageMessageSchema.DeletedTaskSucceeded(),
          })
        )
      ),
    DeletedTaskSucceeded: ($) =>
      $.emit(TasksPageEventsSchema.DeletedTaskSucceeded()),
    FailedTask: ($, { reason }) =>
      $.emit(TasksPageEventsSchema.FailedTask({ reason })),
    InsetsChanged: ($, { bottom, top }) =>
      $.evolve({ insetBottom: bottom, insetTop: top }),
    KeyboardChanged: ($, { height, visible }) =>
      $.evolve({ keyboardHeight: visible ? height : 0 }),
    PickedDraftTag: ($, { value }) =>
      $.emit(TasksPageEventsSchema.PickedDraftTag({ value })),
    RequestedCloseComposer: ($) =>
      $.emit(TasksPageEventsSchema.RequestedCloseComposer()),

    RequestedClosePriority: ($) =>
      $.emit(TasksPageEventsSchema.RequestedClosePriority()),
    RequestedCloseTag: ($) => $.emit(TasksPageEventsSchema.RequestedCloseTag()),
    RequestedOpenPriority: ($) =>
      $.emit(TasksPageEventsSchema.RequestedOpenPriority()),
    RequestedOpenTag: ($) => $.emit(TasksPageEventsSchema.RequestedOpenTag()),
    SelectedDraftPriority: ($, { priority }) =>
      $.emit(TasksPageEventsSchema.SelectedDraftPriority({ priority })),
    SelectedFilter: ($, { filter }) =>
      $.emit(TasksPageEventsSchema.SelectedFilter({ filter })),
    SubmittedComposer: ($) => {
      const title = $.props.draftTitle.trim();

      if (!title) {
        return $.emit(TasksPageEventsSchema.FailedTask({ reason: "" }));
      }

      const tag = $.props.draftTag.trim() || "General";

      return $.run(
        CreateTaskCommand.make({
          priority: $.props.draftPriority,
          tag,
          title,
        }).pipe(
          Command.match({
            onFailure: () =>
              TasksPageMessageSchema.FailedTask({
                reason: "The task could not be created.",
              }),
            onSuccess: () => TasksPageMessageSchema.CreatedTask(),
          })
        )
      );
    },
    ToggledCompactMode: ($, { checked }) =>
      $.emit(TasksPageEventsSchema.ToggledCompactMode({ checked })),
    ToggledHaptics: ($, { checked }) =>
      $.emit(TasksPageEventsSchema.ToggledHaptics({ checked })),
    ToggledTask: ($, { id }) =>
      $.run(
        ToggleTaskCommand.make({ id }).pipe(
          Command.match({
            onFailure: () =>
              TasksPageMessageSchema.FailedTask({
                reason: "The task could not be updated.",
              }),
            onSuccess: () => TasksPageMessageSchema.UpdatedTask(),
          })
        )
      ),
    UpdatedDraftTag: ($, { value }) =>
      $.emit(TasksPageEventsSchema.UpdatedDraftTag({ value })),
    UpdatedDraftTitle: ($, { value }) =>
      $.emit(TasksPageEventsSchema.UpdatedDraftTitle({ value })),
    UpdatedTask: ($) => $.emit(TasksPageEventsSchema.UpdatedTask()),
  },
  view: (h, model) => {
    const tasks = AsyncResult.isSuccess(h.queries.tasks)
      ? h.queries.tasks.value
      : [];

    const total = tasks.length;
    const completed = tasks.filter((t) => t.done).length;
    const rate = total === 0 ? 0 : Math.round((completed / total) * 100);

    const visibleTasks = tasks.filter((t) => {
      if (h.props.filter === "active") {
        return !t.done;
      }

      if (h.props.filter === "done") {
        return t.done;
      }

      return true;
    });

    const snapshot = AsyncResult.isSuccess(h.queries.snapshot)
      ? h.queries.snapshot.value
      : undefined;

    const {
      composerFormClass,
      composerInsetsStyle,
      dashboardInsetsStyle,
      phoneComposer,
      sheetEdgeToEdge,
      statusBarHeight,
      surface,
    } = presentationForSnapshot(snapshot, {
      bottom: model.insetBottom,
      top: model.insetTop,
    });

    const syncing = AsyncResult.isWaiting(h.queries.snapshot);
    const tasksLoading = AsyncResult.isWaiting(h.queries.tasks);

    const tasksError = AsyncResult.isFailure(h.queries.tasks)
      ? "Tasks could not be loaded."
      : h.props.taskError;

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

    const rowPad = h.props.compactMode ? "px-3 py-2" : "px-4 py-3";

    const priorityRows = priorities.map((priority) => {
      const inPriority = tasks.filter((t) => t.priority === priority);
      const open = inPriority.filter((t) => !t.done).length;

      return {
        done: inPriority.length - open,
        open,
        priority: priorityLabel[priority],
      };
    });

    const tagItems = [...new Set(tasks.map((task) => task.tag))].map((tag) => ({
      label: tag,
      value: tag,
    }));

    const composerForm = h.form
      .class(composerFormClass)
      .on("submit", TasksPageMessageSchema.SubmittedComposer())
      .children(
        h.div.class("flex flex-col gap-4").children(
          phoneComposer
            ? h.div.class("flex h-14 flex-row items-center gap-2").children(
                h.button
                  .id("back-composer-btn")
                  .attr("type", "button")
                  .class(
                    "flex h-11 min-h-11 w-11 shrink-0 items-center justify-center text-foreground"
                  )
                  .on("click", TasksPageMessageSchema.RequestedCloseComposer())
                  .attr("aria-label", "Back")
                  .children(LucideIcon(h, ChevronLeft, "size-5 shrink-0")),
                h.h2
                  .class(
                    "flex h-11 min-w-0 flex-1 items-center text-lg font-bold text-foreground"
                  )
                  .children("New Milestone"),
                h.button
                  .id("submit-task-btn")
                  .attr("type", "submit")
                  .class(
                    "flex h-11 shrink-0 items-center justify-center px-2 text-sm font-semibold text-primary"
                  )
                  .disabled(h.props.draftTitle.trim().length === 0)
                  .children("Create Task")
              )
            : h.div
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
                    .on(
                      "click",
                      TasksPageMessageSchema.RequestedCloseComposer()
                    )
                    .children("Close")
                ),
          h.div.class("flex flex-col gap-1.5").children(
            h.label
              .class("text-[13px] font-semibold text-muted-foreground")
              .attr("for", "draft-title-input")
              .children("Milestone Title"),
            h.input
              .id("draft-title-input")
              .attr("name", "title")
              .attr("placeholder", "e.g. Ship Effect UI on iOS")
              .class(
                "h-11 w-full rounded-xl border border-border bg-background px-3 py-2.5 text-sm text-foreground"
              )
              .value(h.props.draftTitle)
              .on("input", ({ value }) =>
                TasksPageMessageSchema.UpdatedDraftTitle({ value })
              )
          ),
          PickerCombobox(h, {
            edgeToEdge: sheetEdgeToEdge,
            id: "draft-tag-combobox",
            insetBottom: model.insetBottom,
            items: tagItems,
            keyboardHeight: model.keyboardHeight,
            label: "Category Tag",
            onInputValue: (value) =>
              TasksPageMessageSchema.UpdatedDraftTag({ value }),
            onOpenChange: (open) =>
              open
                ? TasksPageMessageSchema.RequestedOpenTag()
                : TasksPageMessageSchema.RequestedCloseTag(),
            onPicked: (value) =>
              TasksPageMessageSchema.PickedDraftTag({ value }),
            open: h.props.tagOpen,
            placeholder: "Core, Layout, Platform...",
            surface,
            text: h.props.draftTag,
            value: h.props.draftTag,
          }),
          PickerSelect(h, {
            edgeToEdge: sheetEdgeToEdge,
            id: "draft-priority-select",
            insetBottom: model.insetBottom,
            items: priorities.map((priority) => ({
              label: priorityLabel[priority],
              value: priority,
            })),
            keyboardHeight: model.keyboardHeight,
            label: "Priority",
            onOpenChange: (open) =>
              open
                ? TasksPageMessageSchema.RequestedOpenPriority()
                : TasksPageMessageSchema.RequestedClosePriority(),
            onPicked: (value) =>
              TasksPageMessageSchema.SelectedDraftPriority({
                priority: Schema.decodeUnknownSync(PrioritySchema)(value),
              }),
            open: h.props.priorityOpen,
            placeholder: "Select priority",
            surface,
            value: h.props.draftPriority,
          })
        ),
        ...(phoneComposer
          ? []
          : [
              h.div
                .id("composer-footer")
                .class(
                  "mt-1 flex shrink-0 flex-row items-center justify-end gap-2"
                )
                .children(
                  h.button
                    .attr("type", "button")
                    .class(
                      "px-4 py-2.5 rounded-xl bg-secondary text-secondary-foreground text-xs font-semibold"
                    )
                    .on(
                      "click",
                      TasksPageMessageSchema.RequestedCloseComposer()
                    )
                    .children("Cancel"),
                  h.button
                    .id("submit-task-btn")
                    .attr("type", "submit")
                    .class(
                      "px-4 py-2.5 rounded-xl bg-primary text-primary-foreground text-xs font-semibold"
                    )
                    .children("Create Task")
                ),
            ])
      );

    let composerNode;

    if (phoneComposer) {
      composerNode = h.props.composerOpen
        ? h.section.id("task-composer").class("w-full").children(composerForm)
        : undefined;
    } else {
      composerNode = h.dialog
        .id("task-composer-dialog")
        .modal(h.props.composerOpen)
        .class(
          "p-0 rounded-2xl bg-card text-card-foreground border border-border w-full max-w-md"
        )
        .on("cancel", TasksPageMessageSchema.RequestedCloseComposer())
        .children(composerForm);
    }

    if (phoneComposer && h.props.composerOpen) {
      return h.main
        .class("mx-auto w-full max-w-7xl bg-background px-4 text-foreground")
        .style(composerInsetsStyle)
        .children(composerNode);
    }

    const dashboard = h.main
      .class(
        "flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto w-full max-w-7xl mx-auto p-4 pb-24 md:p-6 md:pb-24 lg:p-8 landscape:pb-6 bg-background text-foreground"
      )
      .style(dashboardInsetsStyle)
      .children(
        h.section
          .class(
            "ep-hero-banner flex flex-col gap-3 p-5 landscape:max-lg:p-4 rounded-2xl"
          )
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
            h.div
              .class("flex flex-row items-center justify-between gap-3")
              .children(
                h.h1.class("text-2xl font-bold").children(APP_TITLE),
                h.button
                  .id("open-charts-btn")
                  .attr("type", "button")
                  .class(
                    "ep-hero-pill px-3 py-2 rounded-lg text-sm font-semibold"
                  )
                  .on("click", TasksPageMessageSchema.ClickedOpenCharts())
                  .children("Charts")
              ),
            h.p
              .class("ep-hero-subtitle text-sm landscape:max-lg:hidden")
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
                  .attr("aria-label", "Total tasks")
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
                  .children("Completed"),
                h.p
                  .id("stat-done")
                  .attr("aria-label", "Completed tasks")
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

        h.div
          .class("grid grid-cols-1 gap-4 lg:grid-cols-3 items-start min-w-0")
          .children(
            h.div.class("flex flex-col gap-4 min-w-0 lg:col-span-2").children(
              h.section
                .class(
                  "flex flex-row flex-wrap items-center justify-between gap-2"
                )
                .children(
                  h.div
                    .class("flex min-w-0 flex-row flex-wrap items-center gap-2")
                    .children(
                      ...filterLabels.map(([key, label]) =>
                        h.button
                          .key(key)
                          .id(`filter-${key}`)
                          .attr("type", "button")
                          .attr("data-active", String(h.props.filter === key))
                          .class(
                            "ep-filter-btn shrink-0 whitespace-nowrap px-3 py-2 rounded-lg text-xs font-semibold"
                          )
                          .on(
                            "click",
                            TasksPageMessageSchema.SelectedFilter({
                              filter: key,
                            })
                          )
                          .children(label)
                      )
                    ),
                  h.div
                    .class(
                      "basis-full min-[360px]:basis-auto shrink-0 overflow-hidden rounded-lg"
                    )
                    .children(
                      h.button
                        .id("new-task-btn")
                        .attr("type", "button")
                        .attr("aria-label", "New task")
                        .class(
                          "flex size-11 items-center justify-center min-[360px]:size-auto min-[360px]:px-4 min-[360px]:py-2 rounded-lg bg-primary text-primary-foreground text-xs font-semibold"
                        )
                        .on(
                          "click",
                          TasksPageMessageSchema.ClickedOpenComposer()
                        )
                        .children(
                          LucideIcon(h, Plus, "size-5 min-[360px]:hidden"),
                          h.span
                            .class("hidden min-[360px]:inline")
                            .children("+ New Task")
                        )
                    )
                ),

              h.section
                .class(
                  "flex min-w-0 flex-col gap-2 p-4 rounded-2xl bg-card border border-border"
                )
                .children(
                  h.div
                    .class(
                      "flex min-w-0 flex-row flex-wrap items-center justify-between gap-2 mb-1"
                    )
                    .children(
                      h.h2
                        .class("text-base font-bold text-foreground")
                        .children(
                          `Active Milestones · ${visibleTasks.length} shown`
                        )
                    ),
                  taskStatus ??
                    (visibleTasks.length === 0
                      ? h.p
                          .class(
                            "py-6 text-center text-sm text-muted-foreground"
                          )
                          .children(
                            'No tasks in this view. Tap "+ New Task" to add one.'
                          )
                      : visibleTasks.map((task) =>
                          h.div
                            .key(task.id)
                            .class(
                              `flex min-w-0 flex-row items-center justify-between gap-3 ${rowPad} rounded-xl bg-background border border-border`
                            )
                            .children(
                              h.button
                                .attr("type", "button")
                                .class(
                                  "flex flex-row items-center gap-3 flex-1 min-w-0 text-left"
                                )
                                .on(
                                  "click",
                                  TasksPageMessageSchema.ToggledTask({
                                    id: task.id,
                                  })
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
                                        .class(
                                          "flex flex-row items-center gap-2"
                                        )
                                        .children(
                                          h.span
                                            .class(
                                              `${priorityBadgeClass[task.priority]} px-2 py-0.5 rounded-full text-xs font-semibold`
                                            )
                                            .children(
                                              priorityLabel[task.priority]
                                            ),
                                          h.span
                                            .class(
                                              "text-xs text-muted-foreground"
                                            )
                                            .children(task.tag)
                                        )
                                    )
                                ),
                              h.button
                                .attr("type", "button")
                                .attr("aria-label", `Delete ${task.title}`)
                                .class(
                                  "shrink-0 px-2 py-1 rounded-lg bg-secondary text-muted-foreground text-xs font-semibold"
                                )
                                .on(
                                  "click",
                                  TasksPageMessageSchema.DeletedTask({
                                    id: task.id,
                                  })
                                )
                                .children("✕")
                            )
                        ))
                )
            ),
            h.aside
              .class(
                "grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-1 min-w-0"
              )
              .children(
                h.section
                  .class(
                    "flex min-w-0 flex-col gap-3 p-4 rounded-2xl bg-card border border-border md:col-span-2 lg:col-span-1"
                  )
                  .children(
                    Chart(h, {
                      props: {
                        categoryKey: "priority",
                        config: {
                          done: { label: "Completed", tone: "chart-2" },
                          open: { label: "Open", tone: "chart-1" },
                        },
                        data: priorityRows,
                        height: 192,
                        id: "priority-chart",
                        series: ["open", "done"],
                        spec: ChartSpec.Bar({
                          layout: "vertical",
                          stacked: true,
                        }),
                        title: "Tasks by Priority",
                      },
                    })
                  ),

                h.section
                  .class(
                    "flex min-w-0 flex-col gap-3 p-4 rounded-2xl bg-card border border-border"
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
                            TasksPageMessageSchema.ToggledHaptics({ checked }),
                          props: {
                            checked: h.props.hapticsEnabled,
                            name: "haptics",
                          },
                          view: (parts) =>
                            parts
                              .root(
                                h.button
                                  .id("switch-haptics")
                                  .attr("aria-label", "Native Haptics Layer")
                                  .class(
                                    "ep-switch-track w-12 h-7 p-1 rounded-full"
                                  )
                              )
                              .children(
                                parts.thumb(
                                  h.span.class(
                                    "ep-switch-thumb w-5 h-5 rounded-full"
                                  )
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
                            TasksPageMessageSchema.ToggledCompactMode({
                              checked,
                            }),
                          props: {
                            checked: h.props.compactMode,
                            name: "compact",
                          },
                          view: (parts) =>
                            parts
                              .root(
                                h.button
                                  .id("switch-compact")
                                  .attr("aria-label", "Compact Density")
                                  .class(
                                    "ep-switch-track w-12 h-7 p-1 rounded-full"
                                  )
                              )
                              .children(
                                parts.thumb(
                                  h.span.class(
                                    "ep-switch-thumb w-5 h-5 rounded-full"
                                  )
                                )
                              ),
                        })
                      )
                  ),

                h.section
                  .class(
                    "flex min-w-0 flex-col gap-3 p-4 rounded-2xl bg-card border border-border"
                  )
                  .children(
                    h.div
                      .class("flex flex-row items-center justify-between gap-2")
                      .children(
                        h.div
                          .class("flex flex-row items-center gap-2")
                          .children(
                            h.span.class(
                              "ep-dot-live w-2.5 h-2.5 rounded-full"
                            ),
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
                          .on("click", TasksPageMessageSchema.ClickedSyncFeed())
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
                  )
              )
          ),

        composerNode
      );

    const wrapDashboard = () =>
      statusBarHeight > 0
        ? h.div
            .class("flex h-full w-full flex-col")
            .children(
              h.div
                .class("w-full shrink-0 bg-background")
                .style({ height: `${statusBarHeight}px` }),
              dashboard
            )
        : dashboard;

    return wrapDashboard();
  },
});

export const TasksPage = TasksPageNoDeps.pipe(
  Component.provide(
    Layer.mergeAll(
      TasksQuery.layer,
      FetchSnapshot.layer,
      CreateTaskCommand.layer,
      ToggleTaskCommand.layer,
      DeleteTaskCommand.layer
    )
  )
);

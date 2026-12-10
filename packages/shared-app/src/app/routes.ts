import { Route } from "effect/ui";

export const AppRoute = Route.union({
  Charts: Route.make("/charts"),
  NewTask: Route.make("/tasks/new"),
  NotFound: Route.make("/*"),
  Tasks: Route.make("/"),
});

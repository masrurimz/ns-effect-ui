import type { MasonHost } from "@effect/ui-nativescript";

import { trackVirtualList } from "./track-virtual-list.ts";

type MountRunner = Exclude<
  NonNullable<MasonHost.MakeHostOptions["runsMounts"]>,
  boolean
>;

export const withVirtualListMounts =
  (next: MountRunner): MountRunner =>
  (hostMount, send, changes) =>
    hostMount.mount.name === "TrackVirtualList"
      ? trackVirtualList(hostMount, send, changes)
      : next(hostMount, send, changes);

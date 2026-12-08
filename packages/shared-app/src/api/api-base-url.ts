import * as Context from "effect/Context";
import * as Layer from "effect/Layer";

export class ApiBaseUrl extends Context.Service<ApiBaseUrl, string>()(
  "shared/ApiBaseUrl"
) {
  static readonly layer = Layer.succeed(ApiBaseUrl, "");
}

export const normalizeApiBaseUrl = (url: string): string =>
  url.endsWith("/") ? url.slice(0, -1) : url;

import { expect, it } from "@effect/vitest";
import { Option, Redacted } from "effect";

import { decodeStoredToken } from "./token-store.ts";

it("reads back a token saved as plain text", () => {
  const token = decodeStoredToken("abc");

  expect(token.pipe(Option.map(Redacted.value))).toEqual(Option.some("abc"));
});

it("treats a missing or empty token as signed out", () => {
  expect(Option.isNone(decodeStoredToken(null))).toBe(true);

  expect(Option.isNone(decodeStoredToken(""))).toBe(true);
});

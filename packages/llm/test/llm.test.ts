import { expect, it } from "@effect/vitest";
import { Effect, Layer, Stream } from "effect";
import { FetchHttpClient } from "effect/http";

import { LlmError, LlmProvider } from "../src/index.ts";

const complete = Effect.fn("complete")(function* complete(prompt: string) {
  const provider = yield* LlmProvider;

  return yield* Stream.runCollect(provider.complete(prompt));
});

it.effect("simulated layer returns deterministic chunks", () =>
  Effect.gen(function* simulated() {
    const chunks = yield* complete("hello").pipe(
      Effect.provide(LlmProvider.layerSimulated)
    );

    expect([...chunks]).toEqual([
      { delta: "SIM-hello", done: false, id: "chatcmpl-sim-532" },
      { delta: "", done: true, id: "chatcmpl-sim-532" },
    ]);
  })
);

it.effect("http layer decodes an OpenAI-compatible stream", () =>
  Effect.gen(function* httpSuccess() {
    const frames = [
      {
        choices: [{ delta: { content: "Hello" }, finish_reason: null }],
        id: "chatcmpl-1",
      },
      { choices: [{ delta: {}, finish_reason: "stop" }], id: "chatcmpl-1" },
    ];

    const fetch = () =>
      Promise.resolve(
        new Response(
          `${frames.map((frame) => `data: ${JSON.stringify(frame)}\n\n`).join("")}data: [DONE]\n\n`,
          { headers: { "content-type": "text/event-stream" } }
        )
      );

    const chunks = yield* complete("hello").pipe(
      Effect.provide(
        Layer.mergeAll(
          LlmProvider.layerHttp("http://llm.test"),
          FetchHttpClient.layer,
          Layer.succeed(FetchHttpClient.Fetch, fetch)
        )
      )
    );

    expect([...chunks]).toEqual([
      { delta: "Hello", done: false, id: "chatcmpl-1" },
      { delta: "", done: true, id: "chatcmpl-1" },
    ]);
  })
);

it.effect("http layer maps an HTTP failure to LlmError", () =>
  Effect.gen(function* httpFailure() {
    const failure = yield* complete("hello").pipe(
      Effect.provide(
        Layer.mergeAll(
          LlmProvider.layerHttp("http://llm.test"),
          FetchHttpClient.layer,
          Layer.succeed(FetchHttpClient.Fetch, () =>
            Promise.resolve(new Response("failed", { status: 500 }))
          )
        )
      ),
      Effect.flip
    );

    expect(failure).toBeInstanceOf(LlmError);
  })
);

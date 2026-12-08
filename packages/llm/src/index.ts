import { Context, Effect, Layer, Schema, Stream } from "effect";
import { Sse } from "effect/encoding";
import { FetchHttpClient, HttpClient, HttpClientRequest } from "effect/http";

import { LlmError } from "./errors.ts";

export { LlmError } from "./errors.ts";

export interface LlmChunk {
  readonly delta: string;
  readonly done: boolean;
  readonly id: string;
}

const Frame = Schema.Struct({
  choices: Schema.Array(
    Schema.Struct({
      delta: Schema.Struct({ content: Schema.optional(Schema.String) }),
      finish_reason: Schema.NullOr(Schema.String),
    })
  ),
  id: Schema.String,
});

export class LlmProvider extends Context.Service<
  LlmProvider,
  { readonly complete: (prompt: string) => Stream.Stream<LlmChunk, LlmError> }
>()("@ns-effect-ui/llm/LlmProvider") {
  static readonly layerSimulated = Layer.succeed(
    LlmProvider,
    LlmProvider.of({
      complete: (prompt) => {
        let total = 0;

        for (const char of prompt) {
          total += char.codePointAt(0) ?? 0;
        }

        const id = `chatcmpl-sim-${total}`;

        return Stream.fromIterable([
          { delta: `SIM-${prompt}`, done: false, id },
          { delta: "", done: true, id },
        ]);
      },
    })
  );

  static readonly layerHttp = (baseUrl: string) =>
    Layer.effect(
      LlmProvider,
      Effect.gen(function* makeProvider() {
        const client = (yield* HttpClient.HttpClient).pipe(
          HttpClient.mapRequest(HttpClientRequest.prependUrl(baseUrl)),
          HttpClient.filterStatusOk
        );

        const complete = (prompt: string): Stream.Stream<LlmChunk, LlmError> =>
          Stream.unwrap(
            Effect.gen(function* requestCompletion() {
              const response = yield* client.execute(
                HttpClientRequest.post("/v1/chat/completions").pipe(
                  HttpClientRequest.bodyJsonUnsafe({
                    messages: [{ content: prompt, role: "user" }],
                    model: "deterministic",
                    stream: true,
                  })
                )
              );

              return response.stream.pipe(
                Stream.decodeText(),
                Stream.pipeThroughChannel(Sse.decode()),
                Stream.filter((event) => event.data.trim() !== "[DONE]"),
                Stream.mapEffect((event) =>
                  Schema.decodeEffect(Schema.fromJsonString(Frame))(
                    event.data
                  ).pipe(
                    Effect.map((frame) => {
                      const [choice] = frame.choices;

                      return {
                        delta: choice?.delta.content ?? "",
                        done:
                          choice?.finish_reason !== null &&
                          choice?.finish_reason !== undefined,
                        id: frame.id,
                      };
                    })
                  )
                ),
                Stream.takeUntil((chunk) => chunk.done),
                Stream.mapError((cause) => new LlmError({ cause }))
              );
            }).pipe(Effect.mapError((cause) => new LlmError({ cause })))
          );

        return LlmProvider.of({ complete });
      })
    ).pipe(Layer.provide(FetchHttpClient.layer));
}

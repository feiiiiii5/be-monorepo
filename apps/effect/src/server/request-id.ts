import { Context, Effect } from "effect";
import { SecureRandom } from "effect/crypto";
import { HttpRouter, HttpServerRequest, HttpServerResponse } from "effect/http";
import { set } from "evlog/effect";

const HEADER = "x-request-id";

const LIMIT_LENGTH = 255;
const VALID_ID = /^[\w\-=]+$/u;

export const RequestId = Context.Reference<string>(
  "@workspace/effect/RequestId",
  { defaultValue: () => "" }
);

export const requestId = HttpRouter.middleware(
  Effect.gen(function* makeRequestId() {
    const random = yield* SecureRandom.SecureRandom;

    return (httpEffect) =>
      HttpServerRequest.HttpServerRequest.pipe(
        Effect.flatMap((request) => {
          const inbound = request.headers[HEADER];

          return inbound !== undefined &&
            inbound.length <= LIMIT_LENGTH &&
            VALID_ID.test(inbound)
            ? Effect.succeed(inbound)
            : random.uuidV4();
        }),
        Effect.flatMap((id) =>
          set({ requestId: id }).pipe(
            Effect.andThen(httpEffect),
            Effect.provideService(RequestId, id),
            Effect.annotateLogs("requestId", id),
            Effect.map(HttpServerResponse.setHeader(HEADER, id))
          )
        )
      );
  }),
  { global: true }
);

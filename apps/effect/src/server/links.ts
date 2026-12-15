import { Effect } from "effect";
import { HttpRouter, HttpServerResponse } from "effect/http";

export const links = (value: string) =>
  HttpRouter.middleware(
    (httpEffect) =>
      Effect.map(httpEffect, (response) =>
        HttpServerResponse.setHeader(response, "link", value)
      ),
    { global: true }
  );

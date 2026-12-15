import { afterAll, assert, describe, it } from "@effect/vitest";
import { ConfigProvider, Layer } from "effect";
import { HttpRouter, HttpServer } from "effect/http";

import { DISCOVERY_LINKS } from "#app/discovery.ts";
import { app } from "#app/http.ts";
import {
  API_CATALOG_PATH,
  LINKSET,
  LLMS_PATH,
  ROBOTS_PATH,
  SECURITY_TXT_PATH,
} from "#features/discovery/api.ts";
import { DISCOVERY_CACHE_CONTROL } from "#features/discovery/documents.ts";
import { PROBES } from "#features/health/api.ts";

const APP_ORIGIN = "https://effect.be-monorepo.localhost";

const serve = (env: Record<string, string>) =>
  HttpRouter.toWebHandler(
    app.pipe(
      Layer.provide([
        HttpServer.layerServices,
        ConfigProvider.layer(
          ConfigProvider.fromEnvRecord({ APP_URL: `${APP_ORIGIN}/`, ...env })
        ),
      ])
    ),
    { disableLogger: true }
  );

const { dispose, handler } = serve({});

describe("agent discovery routes", () => {
  afterAll(async () => dispose());

  it("should serve the agent guide as Markdown with a next action for each probe", async () => {
    const response = await get(LLMS_PATH);
    const text = await response.text();

    assert.strictEqual(response.status, 200);
    assert.strictEqual(response.headers.get("content-type"), "text/markdown");

    for (const probe of Object.values(PROBES)) {
      assert.include(text, `](${APP_ORIGIN}${probe.path})`);
    }
  });

  it("should serve the crawl rules with a Content Signal", async () => {
    const response = await get(ROBOTS_PATH);

    assert.strictEqual(response.status, 200);
    assert.include(await response.text(), "Content-Signal: ");
  });

  it("should serve the API catalog as an RFC 9727 linkset", async () => {
    const response = await get(API_CATALOG_PATH);

    const body = (await response.json()) as {
      linkset: { anchor: string }[];
    };

    assert.strictEqual(response.headers.get("content-type"), LINKSET);
    assert.strictEqual(body.linkset[0]?.anchor, `${APP_ORIGIN}/`);
  });

  it("should answer HEAD on the API catalog, as RFC 9727 asks", async () => {
    const response = await handler(
      new Request(`http://localhost${API_CATALOG_PATH}`, { method: "HEAD" })
    );

    assert.strictEqual(response.status, 200);
    assert.strictEqual(response.headers.get("content-type"), LINKSET);
    assert.include(response.headers.get("link"), 'rel="api-catalog"');
  });

  it.each([LLMS_PATH, ROBOTS_PATH, API_CATALOG_PATH])(
    "should let caches keep %s",
    async (path) => {
      const response = await get(path);

      assert.strictEqual(
        response.headers.get("cache-control"),
        DISCOVERY_CACHE_CONTROL
      );
    }
  );

  it.each([PROBES.live.path, "/nope"])(
    "should advertise the discovery links on %s",
    async (path) => {
      const response = await get(path);

      assert.strictEqual(response.headers.get("link"), DISCOVERY_LINKS);
    }
  );

  it("should point a 404 at the agent guide", async () => {
    const response = await get("/nope");
    const body = (await response.json()) as { fix: string };

    assert.include(body.fix, LLMS_PATH);
  });
});

describe("the security contact route", () => {
  it("should serve security.txt as RFC 9116 asks when a contact is set", async () => {
    const configured = serve({
      SECURITY_CONTACT: "mailto:security@example.com",
      SECURITY_EXPIRES: "2027-06-30T00:00:00Z",
    });

    const response = await configured.handler(
      new Request(`http://localhost${SECURITY_TXT_PATH}`)
    );

    const text = await response.text();
    await configured.dispose();

    assert.strictEqual(response.status, 200);
    assert.strictEqual(
      response.headers.get("content-type"),
      "text/plain; charset=utf-8"
    );
    assert.strictEqual(
      response.headers.get("cache-control"),
      DISCOVERY_CACHE_CONTROL
    );
    assert.include(text, "Contact: mailto:security@example.com\n");
    assert.include(text, `Canonical: ${APP_ORIGIN}${SECURITY_TXT_PATH}\n`);
  });

  it("should answer 404 with a fix when no contact is set", async () => {
    const unconfigured = serve({});

    const response = await unconfigured.handler(
      new Request(`http://localhost${SECURITY_TXT_PATH}`)
    );

    const body = (await response.json()) as { fix: string; location: string };
    await unconfigured.dispose();

    assert.strictEqual(response.status, 404);
    assert.strictEqual(body.location, SECURITY_TXT_PATH);
    assert.isNotEmpty(body.fix);
  });
});

const get = async (path: string) =>
  handler(new Request(`http://localhost${path}`));

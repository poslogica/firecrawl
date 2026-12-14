import request, { TEST_API_URL } from "./lib";

describe("OpenAPI spec servers", () => {
  it("prepends the requesting server to the v2 document's servers", async () => {
    const response = await request(TEST_API_URL)
      .get("/openapi.json")
      .set("Host", "example.internal:3002");

    expect(response.statusCode).toBe(200);
    expect(response.body.servers[0]).toEqual({
      url: "http://example.internal:3002/v2",
      description: "This server",
    });
    expect(response.body.servers).toHaveLength(2);
    expect(response.body.servers[1].url).toBe("http://localhost:3002/v2");
    expect(Object.keys(response.body.paths)).toContain("/scrape");
  });

  it("serves a v2-only document", async () => {
    const response = await request(TEST_API_URL)
      .get("/openapi.json")
      .set("Host", "localhost:3002");

    expect(response.statusCode).toBe(200);
    expect(response.body.openapi).toMatch(/^3\./);
    expect(response.body.servers[0].url).toBe("http://localhost:3002/v2");

    const paths = Object.keys(response.body.paths);
    // Routes the v2 router actually serves.
    expect(paths).toEqual(
      expect.arrayContaining([
        "/scrape",
        "/batch/scrape",
        "/crawl",
        "/map",
        "/search",
        "/parse",
        "/parse/upload-url",
        "/concurrency-check",
        "/team/queue-status",
      ]),
    );
    // Operations that only exist on the cloud/v1 surface must not be claimed.
    expect(paths).not.toContain("/extract");
    expect(paths).not.toContain("/deep-research");
    expect(paths).not.toContain("/llmstxt");
    expect(paths).not.toContain("/team/credit-usage");
  });

  it("no longer serves the v0 or v1 documents", async () => {
    for (const path of ["/openapi-v0.json", "/v1-openapi.json"]) {
      const response = await request(TEST_API_URL).get(path);
      expect(response.statusCode).toBe(404);
      expect(response.body.code).toBe("NOT_FOUND");
    }
  });

  it("serves Swagger UI pointing at /openapi.json", async () => {
    const page = await request(TEST_API_URL).get("/api-docs/");
    expect(page.statusCode).toBe(200);
    expect(page.text).toContain("<title>Firecrawl API Documentation</title>");

    const init = await request(TEST_API_URL).get(
      "/api-docs/swagger-ui-init.js",
    );
    expect(init.statusCode).toBe(200);
    expect(init.text).toContain("/openapi.json");
  });

  it("ignores a malformed Host header", async () => {
    const response = await request(TEST_API_URL)
      .get("/openapi.json")
      .set("Host", "evil.com/phish?x=");

    expect(response.statusCode).toBe(200);
    expect(response.body.servers).toHaveLength(1);
    expect(response.body.servers[0].url).toBe("http://localhost:3002/v2");
  });
});

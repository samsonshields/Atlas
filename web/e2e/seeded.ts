// Keep the root acceptance tests on the web workspace's locked Playwright version.
import { expect, test } from "@playwright/test";

test.beforeEach(async ({ request }) => {
  const response = await request.get("/api/v1/catalog");
  expect(response.ok()).toBe(true);
  expect(await response.json()).toMatchObject({
    default_release_id: "demo-v1",
    release: { id: "demo-v1", mode: "synthetic", status: "published" },
  });
});

export { expect, test, type Page, type Locator } from "@playwright/test";

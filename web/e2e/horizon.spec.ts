import { test, expect, type Page } from "@playwright/test";

async function capture(page: Page, name: string) {
  if (!process.env.ATLAS_ACCEPTANCE)
    await page.screenshot({
      path: `../docs/review/${name}.png`,
      fullPage: true,
    });
}
async function fits(page: Page) {
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
}
for (const [width, height] of [
  [1440, 900],
  [768, 1024],
  [390, 844],
  [720, 450],
]) {
  test(`Horizon at ${width}`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await page.goto("/");
    await expect(page.locator(".feature")).toContainText("12.4%");
    const globe = page.locator("canvas");
    await expect(globe).toBeVisible();
    await expect
      .poll(() => globe.evaluate((c: HTMLCanvasElement) => c.width))
      .toBeGreaterThan(300);
    await fits(page);
    if (width === 1440 || width === 390) await capture(page, `home-${width}`);
    const first = await globe.screenshot();
    await globe.press("ArrowUp");
    expect((await globe.screenshot()).equals(first)).toBe(false);
    await globe.press("Home");
    const search = page.getByRole("combobox");
    await search.fill("Germany");
    await expect(page.getByRole("option")).toHaveCount(5);
    await search.press("ArrowDown");
    if (width === 1440) await capture(page, "search");
    await search.press("Escape");
    await expect(page.getByRole("listbox")).toBeHidden();
    await search.fill("CHN");
    await search.press("Enter");
    await expect(page.locator("h1")).toHaveText(
      "Germany’s goods imports from China",
    );
    await expect(page.locator(".trend svg")).toBeVisible();
    await fits(page);
    if (width === 1440 || width === 390)
      await capture(page, `explore-${width}`);
  });
}
test("pinned link, keyboard cursor, back, missing value and no stale series", async ({
  page,
}) => {
  let requests = 0;
  page.on("request", (r) => {
    if (r.url().includes("/api/v1/series?")) requests++;
  });
  await page.goto(
    "/explore?release_id=demo-v1&reporter=DEU&partners=CHN&selected=CHN&start=2010&end=2023&year=2014",
  );
  await expect(page.locator(".numbers")).toContainText("9.4%");
  await expect(page.locator(".numbers")).toContainText("+1.2 pp");
  await page.getByRole("slider").press("ArrowRight");
  await expect(page).toHaveURL(/year=2015$/);
  await expect(page.locator(".evidence")).toContainText("demo-p15");
  await page.goBack();
  await expect(page.locator(".evidence")).toContainText("demo-p14");
  expect(requests).toBe(1);
  const supplier = page.getByRole("combobox", {
    name: "Supplier",
    exact: true,
  });
  let release: () => void = () => {};
  const blocked = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route("**/api/v1/series?*partners=POL*", async (route) => {
    await blocked;
    await route.continue().catch(() => {});
  });
  const pending = page.waitForRequest("**/api/v1/series?*partners=POL*");
  await supplier.click();
  await page.getByRole("option", { name: "Poland" }).click();
  await pending;
  await expect(page.locator(".numbers")).toHaveCount(0);
  await supplier.click();
  await page.getByRole("option", { name: "France" }).click();
  await expect(page.locator("h1")).toContainText("France");
  release();
  await page.getByRole("button", { name: "2018" }).click();
  await expect(page.locator(".numbers")).toContainText("—");
  await expect(page.locator(".evidence")).toContainText("No record");
  await page.reload();
  await expect(page.locator("h1")).toContainText("France");
  await expect(page.locator(".numbers")).toContainText("2018");
});

test("unavailable releases never fall through to the default", async ({
  page,
}) => {
  await page.route("**/api/v1/catalog?release_id=retired", (r) =>
    r.fulfill({ status: 410, json: { code: "retired_release" } }),
  );
  await page.goto("/explore?release_id=retired");
  await expect(page.getByRole("alert")).toContainText("retired");
  await expect(page.locator(".numbers")).toHaveCount(0);
  await page.getByRole("link", { name: "Load latest release" }).click();
  await expect(page.locator(".numbers")).toContainText("12.4%");
});
test("ambiguous search, no matches, menu and source dialog", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  const search = page.getByRole("combobox");
  await search.fill("DEU");
  await search.press("Enter");
  await expect(page.getByRole("option")).toHaveCount(5);
  await search.fill("xyz");
  await page.getByText("Reset search").click();
  await expect(search).toHaveValue("");
  await search.press("Escape");
  await page.getByRole("button", { name: "Menu" }).click();
  await page.getByRole("button", { name: "Sources" }).click();
  await expect(page.getByRole("dialog")).toContainText("demo-v1");
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toBeHidden();
});

test("canvas fallback offers five selectable suppliers", async ({ page }) => {
  await page.addInitScript(() => {
    const original = HTMLCanvasElement.prototype.getContext;
    Object.defineProperty(HTMLCanvasElement.prototype, "getContext", {
      value: function (this: HTMLCanvasElement, ...args: unknown[]) {
        return this.hasAttribute("tabindex")
          ? null
          : Reflect.apply(original, this, args);
      },
    });
  });
  await page.goto("/explore");
  await expect(page.locator(".ranking button")).toHaveCount(5);
  await page
    .locator(".ranking")
    .getByText(/Poland/)
    .click();
  await expect(page.locator("h1")).toContainText("Poland");
});
test("a failed series can be retried without losing search", async ({
  page,
}) => {
  await page.route(
    "**/api/v1/series?*",
    (r) => r.fulfill({ status: 503, json: { code: "not_ready" } }),
    { times: 1 },
  );
  await page.goto("/");
  await expect(page.getByRole("combobox")).toBeEnabled();
  await page.getByRole("button", { name: "Retry" }).click();
  await expect(page.locator(".feature")).toContainText("12.4%");
});
test("diagonal pointer drag, roll and reset", async ({ page }) => {
  await page.goto("/");
  const globe = page.locator("canvas");
  await expect
    .poll(() => globe.evaluate((c: HTMLCanvasElement) => c.width))
    .toBeGreaterThan(300);
  // Compare the canvas pixels independently of the keyboard focus ring.
  const pixels = () =>
    globe.evaluate((canvas: HTMLCanvasElement) => canvas.toDataURL());
  const start = await pixels();
  const box = await globe.boundingBox();
  if (!box) throw new Error("Globe has no bounds");
  await page.mouse.move(box.x + box.width * 0.35, box.y + box.height * 0.2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width * 0.65, box.y + box.height * 0.9, {
    steps: 8,
  });
  await page.mouse.up();
  const dragged = await pixels();
  expect(dragged !== start).toBe(true);
  await globe.press("q");
  await expect.poll(async () => (await pixels()) !== dragged).toBe(true);
  await globe.press("Home");
  await expect.poll(async () => (await pixels()) === start).toBe(true);
});

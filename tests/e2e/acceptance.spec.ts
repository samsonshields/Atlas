import { expect, test, type Page, type Locator } from "../../web/e2e/seeded";

const pin =
  "release_id=demo-v1&reporter=DEU&partners=CHN&selected=CHN&start=2010&end=2023";

async function tabTo(page: Page, target: Locator) {
  await expect(target).toBeVisible();
  for (let i = 0; i < 24; i++) {
    if (await target.evaluate((el) => el === document.activeElement)) return;
    await page.keyboard.press("Tab");
  }
  await expect(target).toBeFocused();
}

async function demoView(page: Page) {
  await expect(page.locator(".mode")).toHaveText("Sample data · Synthetic");
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
  ).toBe(true);
}

test("keyboard-only search, timeline and both years of evidence without WebGL", async ({
  page,
}) => {
  await page.goto("/");
  await demoView(page);
  expect(
    await page.evaluate(() =>
      ["webgl", "webgl2"].every(
        (kind) => !document.createElement("canvas").getContext(kind),
      ),
    ),
  ).toBe(true);
  await expect(page.locator(".feature")).toContainText("12.4%");
  const search = page.getByRole("combobox");
  await tabTo(page, search);
  await page.keyboard.type("Germany");
  await expect(page.getByRole("option")).toHaveCount(5);
  await page.keyboard.press("ArrowDown");
  await expect(page.getByRole("option", { selected: true })).toHaveText(
    "Germany imports from China",
  );
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(`/explore?${pin}&year=2023`);
  await demoView(page);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(
    "Germany’s goods imports from China",
  );
  await expect(page.locator("figcaption")).toContainText(
    "China → Germany · 2023",
  );
  const metrics = page.locator(".metrics");
  for (const value of [
    "12.4%",
    "+4.2 pp",
    "$148,800,000,000",
    "$1,200,000,000,000",
    "cannot establish dependence, risk or causation",
  ])
    await expect(metrics).toContainText(value);
  await tabTo(page, page.getByRole("slider"));
  await page.keyboard.press("Home");
  for (let year = 2011; year <= 2014; year++)
    await page.keyboard.press("ArrowRight");
  await expect(page).toHaveURL(`/explore?${pin}&year=2014`);
  await expect(page.locator("figcaption")).toContainText(
    "China → Germany · 2014",
  );
  await expect(page.locator("tr[aria-current]")).toContainText("9.4%");
  for (const value of [
    "Change · 2010 to 2014",
    "+1.2 pp",
    "$94,000,000,000",
    "$1,000,000,000,000",
  ])
    await expect(metrics).toContainText(value);
  const trigger = page.getByRole("button", { name: "View evidence" });
  await tabTo(page, trigger);
  await page.keyboard.press("Enter");
  const dialog = page.getByRole("dialog");
  await expect(dialog.locator(".record")).toHaveCount(4);
  for (const value of [
    "Release demo-v1",
    "Retrieved 2024-01-01 UTC",
    "demo-p14",
    "demo-w14",
    "demo-p10",
    "demo-w10",
    "Flags · None",
    "No public source link",
    "100 × $94,000,000,000 ÷ $1,000,000,000,000 = 9.4%",
  ])
    await expect(dialog).toContainText(value);
  await page.keyboard.press("Escape");
  await expect(trigger).toBeFocused();
});

test("390px matrix keeps the pinned gap through reload, history and Briefs", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/compare?release_id=demo-v1");
  const matrix = page.locator(".matrix");
  await expect(matrix.locator("tbody tr")).toHaveCount(5);
  await demoView(page);
  const selected = matrix.locator('button[aria-pressed="true"]');
  await expect(selected).toHaveText("12.4%");
  const gap = matrix.getByRole("button", { name: /France, 2018/ });
  await gap.click();
  await expect(selected).toHaveText("—");
  await expect(page.locator(".numbers")).toContainText("—");
  await expect(page.locator(".evidence")).toContainText("No record");
  const url = page.url();
  expect(new URL(url).searchParams.get("partners")).toBe("CHN,FRA,NLD,POL,USA");
  await page.reload();
  await expect(gap).toHaveAttribute("aria-pressed", "true");
  await matrix.getByRole("button", { name: /China, 2014/ }).click();
  await expect(page.locator(".numbers")).toContainText("+1.2 pp");
  await page.goBack();
  await expect(page).toHaveURL(url);
  await expect(gap).toHaveAttribute("aria-pressed", "true");
  await page.getByRole("button", { name: "Menu" }).click();
  await page.getByRole("link", { name: "Briefs" }).click();
  await expect(page).toHaveURL(url.replace("/compare?", "/brief?"));
  await expect(page.locator(".brief-text")).toContainText(
    "no share estimate for 2018",
  );
  await demoView(page);
});

test("a retired pinned series requires an explicit choice to load latest", async ({
  page,
}) => {
  const requests: string[] = [];
  page.on("request", (request) => {
    const url = new URL(request.url());
    if (url.pathname.startsWith("/api/v1/"))
      requests.push(url.pathname + url.search);
  });
  // Only the retirement response is simulated. The published fixture stays intact.
  await page.route(
    "**/api/v1/series?*",
    (route) =>
      route.fulfill({
        status: 410,
        json: {
          code: "retired_release",
          message: "Release retired",
          field: "release_id",
          request_id: "test-retired",
        },
      }),
    { times: 1 },
  );
  const target = `/explore?${pin}&year=2014`;
  await page.goto(target);
  await expect(page.getByRole("alert")).toContainText("retired");
  await expect(page).toHaveURL(target);
  await expect(page.locator(".numbers")).toHaveCount(0);
  expect(requests).toHaveLength(2);
  expect(requests.every((url) => url.includes("release_id=demo-v1"))).toBe(
    true,
  );
  await page.getByRole("link", { name: "Load latest release" }).click();
  await expect(page.locator(".numbers")).toContainText("12.4%");
  await expect(page).toHaveURL(`/explore?${pin}&year=2023`);
});

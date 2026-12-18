import { expect, test, type Page } from "@playwright/test";
import { readFile } from "node:fs/promises";

const pin =
  "release_id=demo-v1&reporter=DEU&partners=CHN&selected=CHN&start=2010&end=2023";
async function capture(page: Page, view: string, width: number) {
  await page.evaluate(() => document.fonts.ready);
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  if (!process.env.ATLAS_ACCEPTANCE)
    await page.screenshot({
      fullPage: true,
      path: `../docs/review/${view}-${width}.png`,
    });
}

for (const width of [1440, 390, 768, 720]) {
  test(`Daylight comparison, brief and evidence at ${width}`, async ({
    page,
  }) => {
    await page.setViewportSize({
      width,
      height: width === 720 ? 450 : width === 390 ? 844 : 900,
    });
    await page.goto("/compare");
    const matrix = page.locator(".matrix");
    await expect(matrix.locator("tbody tr")).toHaveCount(5);
    await expect(matrix.locator("button[aria-pressed=true]")).toHaveText(
      "12.4%",
    );
    if (width === 1440 || width === 390) await capture(page, "compare", width);
    const gap = matrix.getByRole("button", { name: /France, 2018/ });
    await gap.click();
    await expect(gap).toHaveAttribute("aria-pressed", "true");
    await expect(page).toHaveURL(/selected=FRA.*year=2018/);
    await expect(page.locator(".numbers")).toContainText("—");
    await page.getByRole("button", { name: "View evidence" }).click();
    const dialog = page.getByRole("dialog");
    await expect(dialog).toContainText("Amount missing");
    await expect(dialog).toContainText("demo-w18");
    await page.keyboard.press("Escape");
    await expect(
      page.getByRole("button", { name: "View evidence" }),
    ).toBeFocused();
    await matrix.getByRole("button", { name: /China, 2014/ }).click();
    await expect(page.locator(".numbers")).toContainText("+1.2 pp");
    if (width < 800) await page.getByRole("button", { name: "Menu" }).click();
    await page.getByRole("link", { name: "Briefs" }).click();
    await expect(page).toHaveURL(/brief\?.*selected=CHN.*year=2014/);
    await expect(page.locator(".brief-text")).toContainText(
      "1.2 percentage points",
    );
    if (width === 1440 || width === 390) await capture(page, "brief", width);
    await page.getByRole("button", { name: "View evidence" }).click();
    await expect(dialog.locator(".record")).toHaveCount(4);
    for (const id of ["demo-p10", "demo-w10", "demo-p14", "demo-w14"])
      await expect(dialog).toContainText(id);
    if (width === 1440 || width === 390) await capture(page, "evidence", width);
    await dialog.getByRole("button", { name: "Close" }).click();
    await expect(
      page.getByRole("button", { name: "View evidence" }),
    ).toBeFocused();
  });
}

test("play advances annually, replaces history, pauses and stops", async ({
  page,
}) => {
  await page.clock.install();
  await page.goto("/explore");
  const play = page.getByRole("button", { name: "Play", exact: true });
  const pause = page.getByRole("button", { name: "Pause", exact: true });
  await expect(play).toBeVisible();
  await play.click();
  await expect(page).toHaveURL(/year=2010$/);
  const history = await page.evaluate(() => window.history.length);
  await page.clock.fastForward(1200);
  await expect(page).toHaveURL(/year=2011$/);
  expect(await page.evaluate(() => window.history.length)).toBe(history);
  await pause.click();
  await page.clock.fastForward(1500);
  await expect(page).toHaveURL(/year=2011$/);
  await play.click();
  await page.getByRole("slider").press("ArrowRight");
  await expect(play).toBeVisible();
  await expect(page).toHaveURL(/year=2012$/);
  await play.click();
  await page.evaluate(() => {
    Object.defineProperty(document, "hidden", {
      configurable: true,
      value: true,
    });
    document.dispatchEvent(new Event("visibilitychange"));
  });
  await expect(play).toBeVisible();
  await page.goto(`/explore?${pin}&year=2022`);
  await play.click();
  await page.clock.fastForward(1200);
  await expect(page).toHaveURL(/year=2023$/);
  await expect(play).toBeVisible();
});

test("copy and export the same pinned series, then reload", async ({
  page,
  context,
}) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.goto(`/explore?${pin}&year=2023`);
  await page.getByRole("button", { name: "View evidence" }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toContainText("148800000000.00 USD");
  await expect(dialog).toContainText("1200000000000.00 USD");
  await expect(dialog).toContainText("+4.2 pp");
  await dialog.getByRole("button", { name: "Copy link" }).click();
  await expect(dialog).toContainText("Link copied");
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(
    page.url(),
  );
  const download = page.waitForEvent("download");
  await dialog.getByRole("link", { name: "Download CSV" }).click();
  const csv = await readFile(await (await download).path(), "utf8");
  expect(csv.trim().split("\n")).toHaveLength(15);
  expect(csv).toContain(
    "demo-v1,synthetic,USD,DEU,CHN,2023,148800000000.00,1200000000000.00,12.400000,4.200000,12.4,4.2,,demo-p23,demo-w23",
  );
  await page.reload();
  await expect(page.locator(".numbers")).toContainText("12.4%");
});

test("supplier toggles preserve year and never remove the last supplier", async ({
  page,
}) => {
  await page.goto(`/compare?${pin}&year=2014`);
  const suppliers = page.locator(".supplier-list");
  const china = suppliers.getByRole("button", { name: "China" });
  await expect(china).toBeDisabled();
  await suppliers.getByRole("button", { name: "France" }).click();
  await expect(page.locator(".matrix tbody tr")).toHaveCount(2);
  await china.click();
  await expect(page.locator(".matrix tbody tr")).toHaveCount(1);
  await expect(page).toHaveURL(/partners=FRA&selected=FRA.*year=2014/);
  await page.goBack();
  await expect(page.locator(".matrix tbody tr")).toHaveCount(2);
});

test("mismatched evidence fails closed, then retries", async ({ page }) => {
  await page.route(
    "**/api/v1/evidence?*year=2023",
    async (route) => {
      const response = await route.fetch();
      const payload = await response.json();
      payload.partner.source_id = "other";
      await route.fulfill({ response, json: payload });
    },
    { times: 1 },
  );
  await page.goto(`/explore?${pin}&year=2023`);
  await page.getByRole("button", { name: "View evidence" }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByRole("alert")).toContainText(
    "Could not verify the 2023 records",
  );
  await expect(dialog).not.toContainText("148800000000.00 USD");
  await dialog.getByRole("button", { name: "Retry" }).click();
  await expect(dialog).toContainText("148800000000.00 USD");
});

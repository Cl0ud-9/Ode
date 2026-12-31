// The controls around the card: the header's menu, the colour styles, "Get yours" and the foot of the page.

import { expect, open, test } from "./fixtures";

test("changes the colour style, and the card with it", async ({ page, site }) => {
  await open(page, site);
  const chip = page.locator('#style-group [data-style="vibrant"]');
  await chip.click();
  await expect(chip).toHaveAttribute("aria-pressed", "true");
  await expect.poll(() => site.hits("/api/theme").some((h) => h.query.includes("scheme=vibrant"))).toBe(true);
  await expect(page.locator("#look-card")).toHaveAttribute("src", /^blob:|scheme=vibrant/);
});

test("writes the snippet from what is typed and chosen", async ({ page, site, context, browserName }) => {
  await open(page, site);
  const snippet = page.locator("#snippet");
  await page.locator("#f-user").fill("somebody");
  await expect(snippet).toContainText("somebody");
  const theme = page.locator(".tf.pick").filter({ has: page.locator("#f-theme") });
  await theme.locator("button").first().click();
  await theme.getByRole("option", { name: "Terminal" }).click();
  await expect(snippet).toContainText("terminal");
  if (browserName === "chromium") await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.locator("#copy").click();
  await expect(page.locator("#copy")).toContainText(/Copied|Press|Select|copy/i);
});

test("opens the phone's menu, and closes it", async ({ page, site, isMobile }) => {
  test.skip(!isMobile, "a wide screen shows the links in the bar");
  await open(page, site);
  const menu = page.locator("#menu-btn");
  await menu.click();
  await expect(menu).toHaveAttribute("aria-expanded", "true");
  await page.keyboard.press("Escape");
  await expect(menu).toHaveAttribute("aria-expanded", "false");
});

test("reaches the foot with the name printed and the star count shown", async ({ page, site }) => {
  await open(page, site);
  await expect(page.locator("#gh-stars")).toHaveText("7");
  await page.evaluate(() => scrollTo({ top: document.documentElement.scrollHeight, behavior: "instant" }));
  await expect(page.locator("#foot-mark canvas")).toHaveCount(1, { timeout: 20_000 });
});

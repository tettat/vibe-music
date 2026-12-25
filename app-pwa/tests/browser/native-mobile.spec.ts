import { expect, test, type Page } from "@playwright/test";

async function fits(page: Page) {
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth,
    ),
  ).toBeLessThanOrEqual(1);
}

test("native phone layout keeps the main controls together and exposes chord tokens", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  const notation = page.getByRole("textbox", { name: "主旋律简谱" });
  await expect(notation).toBeVisible();
  const rows = await page
    .locator(".file-menu, .project-title, .transport")
    .evaluateAll((nodes) =>
      nodes.map((node) => {
        const rect = node.getBoundingClientRect();
        return rect.top + rect.height / 2;
      }),
    );
  expect(Math.max(...rows) - Math.min(...rows)).toBeLessThan(4);
  await expect(page.locator(".brand > span")).toHaveCSS("font-style", "italic");
  await expect(notation).toHaveCSS("border-top-width", "0px");
  await expect(notation).toHaveCSS("font-size", "21px");
  await expect(page.locator(".view-tabs")).toHaveCSS("border-radius", "8px");
  await page.getByRole("button", { name: "根音 3", exact: true }).click();
  await expect(
    page.getByRole("button", { name: "大三", exact: true }),
  ).toContainText("[3 5 7]-");
  const original = await notation.inputValue();
  await page.getByRole("button", { name: "大三", exact: true }).click();
  await expect(notation).toHaveValue(`[3 5 7]- ${original}`);
  await page.getByRole("button", { name: "撤销", exact: true }).click();
  await expect(notation).toHaveValue(original);
  await expect(page.locator(".autosave")).toContainText("草稿已存本机");
  await page.reload();
  await expect(notation).toHaveValue(original);
  for (const width of [320, 390, 440]) {
    await page.setViewportSize({ width, height: width === 440 ? 956 : 844 });
    await page.evaluate(() => window.scrollTo(0, 0));
    await fits(page);
    await page.screenshot({ path: `test-results/native-phone-${width}.png` });
  }
  await page.screenshot({
    path: "test-results/native-phone-full.png",
    fullPage: true,
  });
});

test("phone track strip keeps every mixer available and follows track selection", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await expect(page.locator(".track-item")).toHaveCount(2);
  const strip = page.locator(".track-list");
  expect(
    await strip.evaluate((node) => node.scrollWidth > node.clientWidth),
  ).toBeTruthy();
  await expect(
    page.locator(".track-item:not(.selected) .track-settings"),
  ).toBeVisible();
  await page
    .getByRole("tablist", { name: "当前音轨" })
    .getByRole("tab", { name: /和声伴奏/ })
    .click();
  await expect
    .poll(() => strip.evaluate((node) => node.scrollLeft))
    .toBeGreaterThan(100);
  const selected = page.getByRole("article", {
    name: "音轨 和声伴奏",
    exact: true,
  });
  await selected.getByRole("button", { name: "采样", exact: true }).click();
  await expect(
    selected.getByRole("button", { name: "采样", exact: true }),
  ).toHaveAttribute("aria-pressed", "true");
  await page.getByRole("button", { name: "添加鼓组", exact: true }).click();
  await expect(page.locator(".track-item")).toHaveCount(3);
  await expect(
    page.locator(".track-item.selected .track-settings"),
  ).toBeVisible();
  await page.locator(".track-dock").scrollIntoViewIfNeeded();
  await page.screenshot({ path: "test-results/native-phone-tracks.png" });
  await fits(page);
});

test("native dark surfaces and narrow phone dialogs retain readable controls", async ({
  page,
}) => {
  await page.emulateMedia({ colorScheme: "dark" });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await expect(page.getByRole("textbox", { name: "主旋律简谱" })).toBeVisible();
  await expect(page.locator(".notation-input")).toHaveCSS(
    "color",
    "rgb(232, 213, 197)",
  );
  await page.screenshot({ path: "test-results/native-phone-dark.png" });
  await page.getByRole("tab", { name: "卷帘", exact: true }).click();
  await expect(page.getByRole("img", { name: "多音轨钢琴卷帘" })).toBeVisible();
  await expect
    .poll(() =>
      page.locator(".score-scroll canvas").evaluate((node) => {
        const canvas = node as HTMLCanvasElement;
        const dpr = Math.min(2, window.devicePixelRatio || 1);
        // Interior of the initial C4 highlight, excluding its grid and borders.
        const pixels = canvas
          .getContext("2d")!
          .getImageData(45 * dpr, 316 * dpr, 24 * dpr, 11 * dpr).data;
        let ink = 0;
        let highlight = 0;
        for (let i = 0; i < pixels.length; i += 4) {
          if (
            pixels[i] < 100 &&
            pixels[i + 1] < 100 &&
            pixels[i + 2] < 100 &&
            pixels[i + 3] > 200
          )
            ink++;
          if (pixels[i] > 180 && pixels[i + 1] > 180 && pixels[i + 2] > 180)
            highlight++;
        }
        return highlight > 20 ? ink : 0;
      }),
    )
    .toBeGreaterThan(5);
  await page.screenshot({
    path: "test-results/native-phone-roll-dark.png",
    fullPage: true,
  });
  await page.getByRole("tab", { name: "五线谱", exact: true }).click();
  await expect(page.locator(".staff-canvas canvas")).toBeVisible();
  await page.screenshot({
    path: "test-results/native-phone-staff-dark.png",
    fullPage: true,
  });
  await page.setViewportSize({ width: 320, height: 640 });
  await page.locator(".project-title").click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByRole("textbox")).toHaveCSS("font-size", "16px");
  await dialog
    .getByRole("textbox")
    .fill("这是一个用来验证手机窄屏显示和按钮位置的长工程名称");
  await dialog.getByRole("button", { name: "确定", exact: true }).click();
  await fits(page);
  const title = page.locator(".project-title strong");
  await expect(title).toHaveCSS("text-overflow", "ellipsis");
  await expect(title).toHaveCSS("white-space", "nowrap");
});

test("iOS cards, sheets and playback-origin semantics preserve union features", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  const text = page.getByRole("textbox", { name: "主旋律简谱" });
  await expect(text).toBeVisible();
  await expect(page.locator(".top-control-card")).toHaveCSS(
    "border-radius",
    "16px",
  );
  await expect(page.locator(".editor-panel")).toHaveCSS(
    "border-radius",
    "20px",
  );
  await expect(
    page.locator(".transport .play-button .mobile-button-label"),
  ).toHaveText("播放");
  await expect(page.locator(".track-quick-selector")).toContainText(
    "主旋律 (旋律)",
  );
  await page.getByRole("button", { name: "简谱规则", exact: true }).click();
  const sheet = page.getByRole("dialog");
  await expect(sheet).toHaveClass(/modal-sheet/);
  const rect = await sheet.boundingBox();
  expect(rect).not.toBeNull();
  expect(Math.abs(rect!.y + rect!.height - 844)).toBeLessThan(2);
  await fits(page);
  await page.getByRole("button", { name: "关闭", exact: true }).click();
  await page.getByRole("button", { name: "气泡", exact: true }).click();
  await page.locator(".note-bubble").nth(1).click();
  await page.getByRole("button", { name: "从这里播放", exact: true }).click();
  await expect(
    page.getByRole("button", { name: "播放", exact: true }),
  ).toBeVisible();
  expect(
    Number(await page.getByRole("slider", { name: "播放进度" }).inputValue()),
  ).toBeGreaterThan(0);
  await expect(page.locator(".transport-position")).toContainText("已暂停");
  await page.getByRole("button", { name: "停止", exact: true }).click();
  await expect(text).toBeVisible();
  await expect(page.getByRole("slider", { name: "播放进度" })).toHaveValue("0");
  // Android audio-only features stay available below the iOS-style score card.
  await expect(
    page.getByRole("button", { name: "导入音频", exact: true }),
  ).toHaveCount(1);
  await expect(
    page.getByRole("button", { name: "录音", exact: true }),
  ).toHaveCount(1);
  await page.screenshot({
    path: "test-results/ios-union-editor.png",
    fullPage: true,
  });
});

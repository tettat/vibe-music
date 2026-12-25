import { test, expect, type Page } from "@playwright/test";
import { readFile } from "node:fs/promises";
import { parseMidi } from "midi-file";

function wav(seconds = 2, frequency = 440) {
  const sampleRate = 22050,
    length = sampleRate * seconds,
    bytes = Buffer.alloc(44 + length * 2);
  bytes.write("RIFF", 0);
  bytes.writeUInt32LE(bytes.length - 8, 4);
  bytes.write("WAVEfmt ", 8);
  bytes.writeUInt32LE(16, 16);
  bytes.writeUInt16LE(1, 20);
  bytes.writeUInt16LE(1, 22);
  bytes.writeUInt32LE(sampleRate, 24);
  bytes.writeUInt32LE(sampleRate * 2, 28);
  bytes.writeUInt16LE(2, 32);
  bytes.writeUInt16LE(16, 34);
  bytes.write("data", 36);
  bytes.writeUInt32LE(length * 2, 40);
  for (let i = 0; i < length; i++)
    bytes.writeInt16LE(
      Math.round(Math.sin((i * Math.PI * 2 * frequency) / sampleRate) * 5000),
      44 + i * 2,
    );
  return { name: "测试人声.wav", mimeType: "audio/wav", buffer: bytes };
}
async function fileAction(page: Page, name: string) {
  const details = page.locator(".file-menu");
  if (!(await details.getAttribute("open").then((v) => v !== null)))
    await details.locator("summary").click();
  await details.getByRole("button", { name, exact: true }).click();
}
async function noOverflow(page: Page) {
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
  ).toBe(true);
}
async function screenshot(page: Page, name: string) {
  await page.screenshot({ path: `test-results/${name}.png`, fullPage: true });
}

test("desktop editor: source, bubbles, linked ties, history, sections, files and playback", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto("/");
  const text = page.getByRole("textbox", { name: "主旋律简谱" });
  await expect(text).toBeVisible();
  await text.fill("mf 1 + 1- [1 3 5] 0");
  await page.getByRole("button", { name: "气泡", exact: true }).click();
  await page.getByRole("button", { name: /音符 1，/ }).click();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "半音", exact: true })
    .nth(1)
    .click();
  await expect(page.getByRole("dialog").getByRole("heading")).toHaveText(
    "音符 #1",
  );
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "关闭", exact: true })
    .click();
  await page.getByRole("button", { name: "文本", exact: true }).click();
  await expect(text).toHaveValue("mf #1 + #1- [1 3 5] 0");
  await page.getByRole("button", { name: "撤销", exact: true }).click();
  await expect(text).toHaveValue("mf 1 + 1- [1 3 5] 0");
  await page.getByRole("button", { name: "添加片段", exact: true }).click();
  await page.getByRole("spinbutton", { name: "BPM", exact: true }).fill("120");
  await page.getByRole("combobox", { name: "拍号分子" }).selectOption("3");
  await page.getByRole("textbox", { name: "主旋律简谱" }).fill("1 2 3 4 5 6");
  await page.getByRole("tab", { name: /01.*片段1/ }).click();
  await expect(
    page.getByRole("spinbutton", { name: "BPM", exact: true }),
  ).toHaveValue("96");
  await expect(text).toHaveValue("mf 1 + 1- [1 3 5] 0");
  await page.getByRole("button", { name: "保存工程", exact: true }).click();
  await expect(page.locator(".toast")).toContainText("已保存");
  await fileAction(page, "另存为");
  await page.getByRole("textbox", { name: "另存为" }).fill("浏览器验证工程");
  await page.getByRole("button", { name: "确定", exact: true }).click();
  await expect(page.locator(".project-title")).toContainText("浏览器验证工程");
  await page.getByRole("button", { name: "播放", exact: true }).click();
  await expect(
    page.getByRole("button", { name: "暂停", exact: true }),
  ).toBeVisible();
  await expect
    .poll(async () =>
      Number(await page.getByRole("slider", { name: "播放进度" }).inputValue()),
    )
    .toBeGreaterThan(0.1);
  await page.getByRole("button", { name: "暂停", exact: true }).click();
  const paused = Number(
    await page.getByRole("slider", { name: "播放进度" }).inputValue(),
  );
  expect(paused).toBeGreaterThan(0);
  await page.getByRole("tab", { name: /02.*片段2/ }).click();
  await expect(
    page.getByRole("spinbutton", { name: "BPM", exact: true }),
  ).toHaveValue("120");
  await page.getByRole("button", { name: "停止", exact: true }).click();
  await expect(page.getByRole("slider", { name: "播放进度" })).toHaveValue("0");
  await expect(page.getByRole("tab", { name: /01.*片段1/ })).toHaveAttribute(
    "aria-selected",
    "true",
  );
  await expect(page.locator(".autosave")).toContainText("草稿已存本机");
  await page.reload();
  await expect(page.locator(".project-title")).toContainText("浏览器验证工程");
  await noOverflow(page);
  await screenshot(page, "desktop-editor");
  expect(errors).toEqual([]);
});

test("three score views render notes and staff with no empty canvas", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto("/");
  await page.getByRole("tab", { name: "卷帘", exact: true }).click();
  const canvas = page.getByRole("img", { name: "多音轨钢琴卷帘" });
  await expect(canvas).toBeVisible();
  const colorful = await canvas.evaluate((el) => {
    const c = el as HTMLCanvasElement,
      data = c.getContext("2d")!.getImageData(0, 0, c.width, c.height).data;
    let count = 0;
    for (let i = 0; i < data.length; i += 4)
      if (
        Math.max(data[i], data[i + 1], data[i + 2]) -
          Math.min(data[i], data[i + 1], data[i + 2]) >
        35
      )
        count++;
    return count;
  });
  expect(colorful).toBeGreaterThan(1000);
  await screenshot(page, "desktop-piano-roll");
  await page.getByRole("tab", { name: "五线谱", exact: true }).click();
  await expect(page.locator(".staff-canvas canvas")).toBeVisible();
  await expect(page.getByText("谱面排版失败", { exact: false })).toHaveCount(0);
  const ink = await page.locator(".staff-canvas canvas").evaluate((el) => {
    const c = el as HTMLCanvasElement,
      data = c.getContext("2d")!.getImageData(0, 0, c.width, c.height).data;
    let count = 0;
    for (let i = 3; i < data.length; i += 4) if (data[i] > 100) count++;
    return count;
  });
  expect(ink).toBeGreaterThan(500);
  await screenshot(page, "desktop-staff");
  expect(errors).toEqual([]);
});

test("audio import, exact alignment, stereo WAV, MIDI and portable archive restore", async ({
  page,
}) => {
  await page.goto("/");
  await page.locator('input[type="file"]').first().setInputFiles(wav());
  await expect(
    page.getByRole("spinbutton", { name: "音频起点秒数" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "延后 50 毫秒", exact: true }).click();
  await expect(
    page.getByRole("spinbutton", { name: "音频起点秒数" }),
  ).toHaveValue("0.05");
  await page.getByRole("spinbutton", { name: "音频起点秒数" }).fill("1.25");
  await page
    .getByRole("button", { name: "独奏 测试人声", exact: true })
    .click();
  const wavDownload = page.waitForEvent("download");
  await fileAction(page, "导出 WAV");
  const audio = await wavDownload;
  const bytes = await readFile((await audio.path())!);
  expect(bytes.toString("ascii", 0, 4)).toBe("RIFF");
  expect(bytes.readUInt16LE(22)).toBe(2);
  const rate = bytes.readUInt32LE(24);
  let firstSample = -1,
    peak = 0;
  for (let i = 44; i < bytes.length; i += 2) {
    const sample = Math.abs(bytes.readInt16LE(i));
    if (sample > 30 && firstSample < 0) firstSample = (i - 44) / 4 / rate;
    peak = Math.max(peak, sample);
  }
  expect(firstSample).toBeGreaterThan(1.23);
  expect(firstSample).toBeLessThan(1.29);
  expect(peak).toBeGreaterThan(1000);
  await page
    .getByRole("button", { name: "独奏 测试人声", exact: true })
    .click();
  const midiDownload = page.waitForEvent("download");
  await fileAction(page, "导出 MIDI");
  const midi = parseMidi(await readFile((await (await midiDownload).path())!));
  expect(midi.tracks[0].some((e) => e.type === "noteOn")).toBe(true);
  const archiveDownload = page.waitForEvent("download");
  await fileAction(page, "备份工程（含音频）");
  const archive = await archiveDownload,
    archivePath = (await archive.path())!;
  await fileAction(page, "新建工程");
  await expect(page.getByRole("textbox", { name: "主旋律简谱" })).toBeVisible();
  await page
    .locator('input[type="file"]')
    .nth(1)
    .setInputFiles({
      name: "portable.vibe",
      mimeType: "application/zip",
      buffer: await readFile(archivePath),
    });
  await expect(
    page.getByRole("spinbutton", { name: "音频起点秒数" }),
  ).toHaveValue("1.25");
  await expect(page.locator(".autosave")).toContainText("草稿已存本机");
  await page.reload();
  await expect(
    page.getByRole("spinbutton", { name: "音频起点秒数" }),
  ).toHaveValue("1.25");
  await page.getByRole("button", { name: "播放", exact: true }).click();
  await expect(
    page.getByRole("button", { name: "暂停", exact: true }),
  ).toBeVisible();
  await page.getByRole("button", { name: "停止", exact: true }).click();
  await screenshot(page, "audio-alignment");
});

test("smart chords, synth/sample switch, mute, solo and humanize persist", async ({
  page,
}) => {
  await page.goto("/");
  await page.getByRole("tab", { name: "和声伴奏", exact: true }).click();
  await page.getByRole("button", { name: "智能和弦", exact: true }).click();
  await page.getByRole("button", { name: "风格智能", exact: true }).click();
  await page.getByLabel("暗色", { exact: true }).check();
  await page.getByRole("button", { name: "生成并替换", exact: true }).click();
  await expect(
    page.getByRole("textbox", { name: "和声伴奏简谱" }),
  ).not.toHaveValue("[1 3 5]- [4 6 1^]- [5 7 2^]- [1 3 5]-");
  await page.getByRole("button", { name: "采样", exact: true }).click();
  await page
    .getByRole("combobox", { name: "乐器", exact: true })
    .selectOption("guitar");
  await page.getByRole("checkbox", { name: "人性化演奏" }).check();
  await page.getByRole("slider", { name: "人性化强度" }).evaluate((el) => {
    Object.getOwnPropertyDescriptor(
      HTMLInputElement.prototype,
      "value",
    )!.set!.call(el, "0.6");
    el.dispatchEvent(new Event("input", { bubbles: true }));
  });
  await page
    .getByRole("button", { name: "独奏 和声伴奏", exact: true })
    .click();
  await expect(page.locator(".autosave")).toContainText("草稿已存本机");
  await page.reload();
  await expect(
    page.getByRole("button", { name: "采样", exact: true }),
  ).toHaveAttribute("aria-pressed", "true");
  await expect(
    page.getByRole("combobox", { name: "乐器", exact: true }),
  ).toHaveValue("guitar");
  await expect(page.getByRole("slider", { name: "人性化强度" })).toHaveValue(
    "0.6",
  );
});

test("fake microphone capture and imported humming recognition", async ({
  page,
}) => {
  await page.goto("/");
  await page.getByRole("button", { name: "录音", exact: true }).click();
  await page.getByRole("button", { name: "开始录音", exact: true }).click();
  await expect(
    page.getByRole("button", { name: "停止并添加", exact: true }),
  ).toBeVisible();
  await expect
    .poll(async () => page.locator(".recording-meter output").innerText())
    .not.toBe("00:00.0");
  await page.getByRole("button", { name: "停止并添加", exact: true }).click();
  await expect(
    page.getByRole("spinbutton", { name: "音频起点秒数" }),
  ).toBeVisible();
  await page.getByRole("tab", { name: "主旋律", exact: true }).click();
  await page.getByRole("textbox", { name: "主旋律简谱" }).fill("");
  const chooser = page.waitForEvent("filechooser");
  await page
    .getByRole("button", { name: "导入录音转简谱", exact: true })
    .click();
  await (await chooser).setFiles(wav(2, 440));
  await expect(page.getByRole("textbox", { name: "主旋律简谱" })).toHaveValue(
    /6/,
  );
});

test("installed shell restores saved audio and every score view offline", async ({
  page,
  context,
}) => {
  await page.goto("/");
  await page.locator('input[type="file"]').first().setInputFiles(wav());
  await expect(
    page.getByRole("spinbutton", { name: "音频起点秒数" }),
  ).toBeVisible();
  await page.evaluate(() => navigator.serviceWorker.ready);
  await expect
    .poll(() => page.evaluate(() => !!navigator.serviceWorker.controller))
    .toBe(true);
  await expect(page.locator(".autosave")).toContainText("草稿已存本机");
  await context.setOffline(true);
  await page.reload();
  await expect(
    page.getByRole("spinbutton", { name: "音频起点秒数" }),
  ).toBeVisible();
  await expect(page.locator(".offline-badge")).toHaveText("离线");
  await page.getByRole("tab", { name: "五线谱", exact: true }).click();
  await expect(page.locator(".staff-canvas canvas")).toBeVisible();
  await page.getByRole("button", { name: "播放", exact: true }).click();
  await expect(
    page.getByRole("button", { name: "暂停", exact: true }),
  ).toBeVisible();
  await page.getByRole("button", { name: "停止", exact: true }).click();
  await context.setOffline(false);
});

test("system dark mode keeps notation, waveforms and staff readable", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.emulateMedia({ colorScheme: "dark" });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await expect(page.getByRole("textbox", { name: "主旋律简谱" })).toBeVisible();
  expect(
    await page.evaluate(
      () => getComputedStyle(document.documentElement).colorScheme,
    ),
  ).toBe("dark");
  const sizes = await page.locator(".track-item.selected").evaluate((el) => ({
    card: el.clientWidth,
    list: el.parentElement!.clientWidth,
    strip: el.parentElement!.scrollWidth,
  }));
  expect(sizes.card).toBeGreaterThan(240);
  expect(sizes.card).toBeLessThan(sizes.list);
  expect(sizes.strip).toBeGreaterThan(sizes.list);
  await noOverflow(page);
  await screenshot(page, "mobile-dark-editor");
  await page.getByRole("tab", { name: "五线谱", exact: true }).click();
  await expect(page.locator(".staff-canvas canvas")).toBeVisible();
  await expect(page.getByText("谱面排版失败", { exact: false })).toHaveCount(0);
  await screenshot(page, "mobile-dark-staff");
  await page.getByRole("tab", { name: "简谱", exact: true }).click();
  await page.locator('input[type="file"]').first().setInputFiles(wav());
  await expect(
    page.getByRole("slider", { name: "拖动音频对齐时间" }),
  ).toBeVisible();
  await screenshot(page, "mobile-dark-audio");
  expect(errors).toEqual([]);
});

test("invalid audio reports failure and the following import still works", async ({
  page,
}) => {
  await page.goto("/");
  await page
    .locator('input[type="file"]')
    .first()
    .setInputFiles({
      name: "broken.mp3",
      mimeType: "audio/mpeg",
      buffer: Buffer.from("not an audio file"),
    });
  await expect(page.locator(".toast")).toContainText("无法解码");
  await expect(
    page.getByRole("button", { name: "导入音频", exact: true }),
  ).toBeEnabled();
  await page.locator('input[type="file"]').first().setInputFiles(wav());
  await expect(
    page.getByRole("spinbutton", { name: "音频起点秒数" }),
  ).toBeVisible();
  const canvas = page.getByRole("slider", { name: "拖动音频对齐时间" });
  await canvas.scrollIntoViewIfNeeded();
  const box = (await canvas.boundingBox())!;
  await page.mouse.move(box.x + 150, box.y + 100);
  await page.mouse.down();
  await page.mouse.move(box.x + 200, box.y + 100, { steps: 5 });
  await page.mouse.up();
  expect(
    Number(
      await page.getByRole("spinbutton", { name: "音频起点秒数" }).inputValue(),
    ),
  ).toBeGreaterThan(0.1);
  await page.getByRole("spinbutton", { name: "音频起点秒数" }).fill("-0.5");
  await expect(
    page.getByRole("spinbutton", { name: "音频起点秒数" }),
  ).toHaveValue("-0.5");
});

test("phone gestures change pages, preserve horizontal roll scrolling and fit 320-768px", async ({
  browser,
}) => {
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    isMobile: true,
    deviceScaleFactor: 1,
  });
  const page = await context.newPage();
  await page.goto("http://127.0.0.1:5175/");
  await expect(page.getByRole("textbox", { name: "主旋律简谱" })).toBeVisible();
  const cdp = await context.newCDPSession(page);
  async function swipe(selector: string, direction: number) {
    await expect(page.locator(selector)).toBeVisible();
    await page.locator(selector).scrollIntoViewIfNeeded();
    const box = (await page.locator(selector).boundingBox())!;
    const y = box.y + Math.min(18, box.height / 2);
    // Native-style text buttons are wider. Start in real non-interactive
    // whitespace, never on rule/zoom/page controls (which must not swipe).
    let startX = box.x + box.width * 0.2;
    if (direction > 0) {
      for (const fraction of [0.8, 0.65, 0.55, 0.45, 0.35]) {
        const candidate = box.x + box.width * fraction;
        const blocked = await page.evaluate(
          ({ x, y }) =>
            Array.from(
              document.querySelectorAll(
                "button,input,textarea,select,[data-no-swipe]",
              ),
            ).some((node) => {
              const r = node.getBoundingClientRect();
              return (
                r.width > 0 &&
                r.height > 0 &&
                x >= r.left - 20 &&
                x <= r.right + 20 &&
                y >= r.top - 20 &&
                y <= r.bottom + 20
              );
            }),
          { x: candidate, y },
        );
        if (!blocked) {
          startX = candidate;
          break;
        }
      }
    }
    const distance = Math.min(150, direction > 0 ? startX - 16 : 374 - startX);
    expect(distance).toBeGreaterThan(56);
    await cdp.send("Input.dispatchTouchEvent", {
      type: "touchStart",
      touchPoints: [{ x: startX, y }],
    });
    for (let i = 1; i <= 6; i++)
      await cdp.send("Input.dispatchTouchEvent", {
        type: "touchMove",
        touchPoints: [{ x: startX - direction * (distance / 6) * i, y: y + 1 }],
      });
    await cdp.send("Input.dispatchTouchEvent", {
      type: "touchEnd",
      touchPoints: [],
    });
  }
  await swipe(".view-heading", 1);
  await expect(
    page.getByRole("tab", { name: "卷帘", exact: true }),
  ).toHaveAttribute("aria-selected", "true");
  await swipe(".score-scroll", 1);
  await expect(
    page.getByRole("tab", { name: "卷帘", exact: true }),
  ).toHaveAttribute("aria-selected", "true");
  expect(
    await page.locator(".score-scroll").evaluate((el) => el.scrollLeft),
  ).toBeGreaterThan(0);
  await swipe(".view-heading", 1);
  await expect(
    page.getByRole("tab", { name: "五线谱", exact: true }),
  ).toHaveAttribute("aria-selected", "true");
  await expect(
    page.getByRole("heading", { name: "五线谱", exact: true }),
  ).toBeVisible();
  await swipe(".view-heading", -1);
  await expect(
    page.getByRole("tab", { name: "卷帘", exact: true }),
  ).toHaveAttribute("aria-selected", "true");
  for (const width of [320, 390, 768]) {
    await page.setViewportSize({ width, height: 844 });
    await page.getByRole("tab", { name: "简谱", exact: true }).click();
    await noOverflow(page);
    await screenshot(page, `mobile-${width}`);
  }
  await context.close();
});

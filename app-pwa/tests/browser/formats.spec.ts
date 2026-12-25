import { expect, test } from "@playwright/test";
import { execFileSync } from "node:child_process";
import { writeFile } from "node:fs/promises";

test("AAC/M4A and FLAC import alongside WAV and recorded Opus", async ({
  page,
}, info) => {
  test.skip(
    process.platform !== "darwin",
    "Local fixtures are encoded with macOS AudioToolbox",
  );
  const rate = 22050,
    pcm = Buffer.alloc(44 + rate * 2);
  pcm.write("RIFF", 0);
  pcm.writeUInt32LE(pcm.length - 8, 4);
  pcm.write("WAVEfmt ", 8);
  pcm.writeUInt32LE(16, 16);
  pcm.writeUInt16LE(1, 20);
  pcm.writeUInt16LE(1, 22);
  pcm.writeUInt32LE(rate, 24);
  pcm.writeUInt32LE(rate * 2, 28);
  pcm.writeUInt16LE(2, 32);
  pcm.writeUInt16LE(16, 34);
  pcm.write("data", 36);
  pcm.writeUInt32LE(rate * 2, 40);
  for (let i = 0; i < rate; i++)
    pcm.writeInt16LE(
      Math.sin((i * 440 * Math.PI * 2) / rate) * 5000,
      44 + i * 2,
    );
  const input = info.outputPath("source.wav");
  await writeFile(input, pcm);
  await page.goto("/");
  for (const [extension, container, codec] of [
    ["m4a", "m4af", "aac"],
    ["flac", "flac", "flac"],
  ]) {
    const output = info.outputPath(`tone.${extension}`);
    execFileSync("/usr/bin/afconvert", [
      "-f",
      container,
      "-d",
      codec,
      input,
      output,
    ]);
    await page.locator('input[type="file"]').first().setInputFiles(output);
    await expect(page.locator(".clip-file")).toHaveText(`tone.${extension}`);
    await expect(
      page.getByRole("spinbutton", { name: "音频起点秒数" }),
    ).toBeVisible();
    await page.getByRole("button", { name: "播放", exact: true }).click();
    await expect(
      page.getByRole("button", { name: "暂停", exact: true }),
    ).toBeVisible();
    await page.getByRole("button", { name: "停止", exact: true }).click();
  }
});

import { chromium } from "playwright";
import assert from "node:assert/strict";
import fs from "node:fs";
const browser = await chromium.launch({ channel: "chrome" }),
  p = await browser.newPage();
const errors = [];
p.on("pageerror", (e) => {
  errors.push(e);
  console.log(e.stack.slice(0, 350));
});
p.setDefaultTimeout(4500);
try {
  await p.goto("http://localhost:5173");
  await p.locator("#docs button[title=新建]").click();
  await p.locator("#dropdown button[title=新建文档]").click();
  await p.locator(".bn-inline-content").first().click();
  await p.keyboard.type("/image");
  const [f] = await Promise.all([
    p.waitForEvent("filechooser"),
    p.keyboard.press("Enter"),
  ]);
  await f.setFiles({
    name: "local.png",
    mimeType: "image/png",
    buffer: Buffer.from(
      "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=",
      "base64",
    ),
  });
  await p.locator(".bn-editor img").first().waitFor();
  await p.waitForTimeout(450);
  console.log(
    "src",
    await p.locator(".bn-editor img").first().getAttribute("src"),
  );
  await p.locator(".export").click();
  const [file] = await Promise.all([
    p.waitForEvent("download"),
    p.locator("#dropdown button").last().click(),
  ]);
  const ctx = await browser.newContext(),
    q = await ctx.newPage();
  await q.goto("http://localhost:5173");
  await q.locator(".bn-editor").waitFor();
  await ctx.setOffline(true);
  const [chooser] = await Promise.all([
    q.waitForEvent("filechooser"),
    q.locator("footer button").first().click(),
  ]);
  await chooser.setFiles({
    name: "offline.zip",
    mimeType: "application/zip",
    buffer: fs.readFileSync(await file.path()),
  });
  await q.waitForTimeout(700);
  console.log("offline", await q.locator("#toast").textContent());
  assert.ok(
    await q
      .locator(".bn-editor img")
      .first()
      .evaluate((i) => i.naturalWidth > 0),
  );
  assert.equal(errors.length, 0);
} finally {
  await browser.close();
}

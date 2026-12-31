import { chromium } from "playwright";
import assert from "node:assert/strict";
const browser = await chromium.launch({ channel: "chrome" }),
  p = await browser.newPage();
const errors = [];
p.on("pageerror", (e) => {
  errors.push(e);
  console.log(e.stack.slice(0, 350));
});
p.setDefaultTimeout(3500);
try {
  await p.goto("http://localhost:5173");
  await p.locator(".bn-editor").waitFor();
  const click = (s) => p.locator(s).first().click();
  await click("#top .export");
  const download = async (n) => {
    const [d] = await Promise.all([
      p.waitForEvent("download"),
      click("#dropdown button:nth-child(" + n + ")"),
    ]);
    return d.path();
  };
  console.log(
    "MD",
    (await import("node:fs"))
      .readFileSync(await download(1), "utf8")
      .slice(0, 300),
  );
  await click("#top .export");
  const zip = await download(3);
  const prevId = await p.evaluate(() => localStorage.getItem("last"));
  const title = await p.locator(".title textarea").inputValue();
  const content = await p.locator(".bn-editor").textContent();
  const [file] = await Promise.all([
    p.waitForEvent("filechooser"),
    click("footer button"),
  ]);
  await file.setFiles({
    name: "backup.zip",
    mimeType: "application/zip",
    buffer: (await import("node:fs")).readFileSync(zip),
  });
  await p.waitForTimeout(500);
  console.log(
    "import",
    await p.locator("#toast").textContent(),
    await p.locator(".doc").count(),
  );
  await p.waitForFunction((id) => localStorage.getItem("last") !== id, prevId);
  assert.equal(await p.locator(".title textarea").inputValue(), title);
  assert.equal(await p.locator(".bn-editor").textContent(), content);
  await p.setViewportSize({ width: 390, height: 844 });
  await p.reload();
  await p.locator(".bn-editor").waitFor();
  await p.screenshot({ path: "/tmp/mobileink.png" });
  assert.equal(errors.length, 0);
} finally {
  await browser.close();
}

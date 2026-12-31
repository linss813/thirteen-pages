import { chromium } from "playwright";
import assert from "node:assert/strict";
const browser = await chromium.launch({ channel: "chrome" }),
  ctx = await browser.newContext();
const errors = [];
ctx.on("page", (p) => {
  p.on("pageerror", (e) => {
    errors.push(e);
    console.log(e.stack.slice(0, 400));
  });
  p.setDefaultTimeout(4000);
});
const url = "http://localhost:5173/apps/examples/";
try {
  const a = await ctx.newPage(),
    b = await ctx.newPage();
  await a.goto(url);
  await a.locator(".bn-editor").nth(2).waitFor();
  console.log("instances", await a.locator(".bn-editor").count());
  await a.locator("ink-editor .bn-inline-content").first().click();
  await a.keyboard.type("/task");
  await a.waitForTimeout(100);
  await a.keyboard.press("Enter");
  assert.match(
    await a.locator("ink-editor .bn-editor").innerText(),
    /待处理任务/,
  );
  for (const [page, word] of [
    [a, "hello"],
    [b, "world"],
  ]) {
    await page.goto(url + "?test");
    await page.locator(".bn-editor").waitFor();
    await page.locator(".bn-inline-content").first().click();
    await page.keyboard.press("End");
    await page.keyboard.type(word);
    await page.waitForTimeout(650);
  }
  const text = (p) =>
    p.locator(".bn-editor").evaluate((el) => {
      const copy = el.cloneNode(true);
      copy.querySelectorAll(".ProseMirror-widget").forEach((n) => n.remove());
      return copy.textContent.trim();
    });
  console.log(
    "sync",
    await text(a),
    await text(b),
    await a.locator("body").getAttribute("data-origin"),
  );
  await a.bringToFront();
  await a.keyboard.press("Meta+z");
  await a.waitForTimeout(350);
  console.log("undo", await text(a), await text(b));
  assert.equal(await text(a), "world");
  assert.equal(await text(a), await text(b));
  assert.equal(errors.length, 0);
} finally {
  await browser.close();
}

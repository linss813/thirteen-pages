import { chromium } from "playwright";
import assert from "node:assert/strict";
const browser = await chromium.launch({ channel: "chrome" });
const page = await browser.newPage({ viewport: { width: 1360, height: 920 } });
const errors = [];
page.on("pageerror", (e) => {
  errors.push(e);
  console.log(e.stack.slice(0, 680));
});
page.setDefaultTimeout(3000);
const $ = (s) => page.locator(s).first(),
  key = (k) => page.keyboard.press(k),
  wait = (ms) => page.waitForTimeout(ms);
try {
  await page.goto("http://localhost:5173");
  await $(".bn-editor").waitFor();
  await $(".bn-block-content").hover();
  await wait(200);
  console.log(
    "side",
    await $(".ink-side").boundingBox(),
    await $(".bn-block-content").boundingBox(),
  );
  await $("#docs button[title=新建]").click();
  await $('#dropdown button[title="新建文档"]').click();
  await $("textarea").fill("测试文档");
  await key("Enter");
  await $(".bn-inline-content").click();
  await page.keyboard.type("/");
  await wait(150);
  console.log(
    "slash",
    await $(".ink-pop").isVisible(),
    (await $(".ink-pop").innerText()).slice(0, 32),
  );
  await key("ArrowDown");
  await key("Enter");
  await page.keyboard.insertText("一段标题");
  await key("Enter");
  await page.keyboard.insertText("子节点");
  await key("Tab");
  console.log(
    "content",
    await $(".bn-editor").innerText(),
    await page.locator(".bn-block .bn-block").count(),
  );
  await key("Enter");
  await page.evaluate(() => {
    const d = new DataTransfer();
    d.setData("text/plain", "https://example.com/path");
    document.activeElement.dispatchEvent(
      new ClipboardEvent("paste", {
        clipboardData: d,
        bubbles: true,
        cancelable: true,
      }),
    );
  });
  await wait(600);
  assert.ok(await $(".ink-card").isVisible());
  console.log(
    "card",
    await $(".ink-card").isVisible(),
    await $("#state").textContent(),
  );
  await page.reload();
  await $(".bn-editor").waitFor();
  console.log(await $(".bn-editor").innerText());
  await $("#top .export").click();
  await $("#dropdown button:last-child").click();
  await wait(200);
  console.log("toast", await $("#toast").innerText());
  assert.equal(errors.length, 0);
} finally {
  await browser.close();
}

import { chromium } from "playwright";
import assert from "node:assert/strict";
const browser = await chromium.launch({ channel: "chrome" }),
  p = await browser.newPage({
    viewport: { width: 1062, height: 1008 },
    permissions: ["clipboard-read", "clipboard-write"],
  });
const errors = [];
p.on("pageerror", (e) => {
  console.log(e.stack.slice(0, 400));
  errors.push(e);
});
const $ = (s) => p.locator(s).first(),
  click = (s) => $(s).click(),
  type = (t) => p.keyboard.type(t),
  key = (k) => p.keyboard.press(k);
p.setDefaultTimeout(3500);
try {
  await p.goto("http://localhost:5173");
  await click("#emoji");
  assert.ok((await $("#dropdown").boundingBox()).height < 160);
  await key("Escape");
  await click(".bn-toggle-button");
  assert.equal(
    await $(".bn-toggle-button").getAttribute("aria-expanded"),
    "true",
  );
  await click("[data-content-type=toggleListItem]");
  await key("End");
  await key("Enter");
  await type("nested");
  assert.match(
    await $(".bn-toggle-frame").evaluate(
      (x) => x.closest(".bn-block").innerText,
    ),
    /nested/,
  );
  await click("#docs button[title=新建]");
  await click("#dropdown button[title=新建文档]");
  await click(".bn-inline-content");
  await type("`` sad ``");
  assert.equal(await $(".bn-inline-content code").innerText(), "sad");
  await key("Enter");
  await type("/code");
  await key("Enter");
  await p.keyboard.insertText("const demo = 42");
  await click(".lang-button");
  await $("input[aria-label=筛选语言]").fill("js");
  await key("Enter");
  await p.waitForTimeout(850);
  await $("pre .shiki").waitFor();
  assert.equal(
    await $(".lang-button").evaluate((s) => getComputedStyle(s).opacity),
    "1",
  );
  await click("button[title=复制代码]");
  assert.equal(
    await p.evaluate(() => navigator.clipboard.readText()),
    "const demo = 42",
  );
  await click(".lang-button");
  await $("input[aria-label=筛选语言]").fill("txt");
  await key("Enter");
  await click(".plain-tint");
  await p.getByRole("option", { name: "绿色" }).click();
  console.log(
    "color",
    await $("pre code").evaluate((x) => [
      x.closest(".bn-block-content").outerHTML.slice(0, 135),
      getComputedStyle(x).color,
    ]),
  );
  await click("#top button[title=更多]");
  await click("text=显示常驻工具栏");
  await $("#dock .ink-bar").waitFor();
  await click("#nav button");
  await $(".ink-modal input").fill("demo");
  assert.equal(await $(".ink-modal mark").textContent(), "demo");
  await click(".ink-modal section button");
  await click("#top button[title=更多]");
  await click("text=添加封面");
  const [f] = await Promise.all([
    p.waitForEvent("filechooser"),
    click("text=上传图片"),
  ]);
  await f.setFiles({
    name: "image.png",
    mimeType: "image/png",
    buffer: Buffer.from(
      "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=",
      "base64",
    ),
  });
  await $("#cover img").waitFor();
  await p.waitForTimeout(500);
  await p.reload();
  await $("#cover img").waitFor();
  assert.equal(
    await $("pre code").evaluate((x) => getComputedStyle(x).color),
    "rgb(133, 232, 174)",
  );
  await p.route("https://example.org/test.png", (route) =>
    route.fulfill({
      contentType: "image/png",
      body: Buffer.from(
        "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=",
        "base64",
      ),
    }),
  );
  await click(".change-cover");
  await $(".ink-modal input").fill("https://example.org/test.png");
  await click("text=应用链接");
  await $('#cover img[src^="https://"]').waitFor();
  console.log("feedback PASS");
  assert.equal(errors.length, 0);
} finally {
  await browser.close();
}

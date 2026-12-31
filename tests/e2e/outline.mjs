import { chromium, webkit } from "playwright";
import assert from "node:assert/strict";
for (const engine of [chromium, webkit]) {
  const browser = await engine.launch(
      engine === chromium ? { channel: "chrome" } : {},
    ),
    p = await browser.newPage({ viewport: { width: 1253, height: 1008 } });
  p.setDefaultTimeout(4500);
  const errors = [];
  p.on("pageerror", (e) => {
    console.log(e.message);
    errors.push(e);
  });
  try {
    const $ = (s) => p.locator(s).first(),
      wait = () => p.waitForTimeout(140),
      active = () => p.locator(".outline-list [aria-current]").innerText();
    await p.goto("http://localhost:5173");
    await $(".outline-list button").waitFor();
    await p.getByRole("button", { name: "每日行程", exact: true }).click();
    await wait();
    assert.equal(await active(), "每日行程");
    const [f] = await Promise.all([
      p.waitForEvent("filechooser"),
      p.locator("footer button").first().click(),
    ]);
    const md = ["开篇", "重复", "子章节", "重复", "结尾"]
      .map(
        (s, i) =>
          "#".repeat((i % 3) + 1) +
          " " +
          s +
          "\n\n" +
          "段落内容\n\n".repeat(i === 4 ? 1 : 35),
      )
      .join("\n");
    await f.setFiles({
      name: "目录.md",
      mimeType: "text/markdown",
      buffer: Buffer.from(md),
    });
    await p.locator(".outline-list button").nth(4).waitFor();
    const buttons = p.locator(".outline-list button");
    await buttons.nth(3).click();
    await wait();
    assert.equal(await buttons.nth(3).getAttribute("aria-current"), "location");
    assert.ok(await $("#scroll").evaluate((n) => n.scrollTop > 2000));
    await $("#scroll").evaluate(
      (n) =>
        (n.scrollTop +=
          n.querySelector("h2").getBoundingClientRect().top -
          n.getBoundingClientRect().top -
          40),
    );
    await wait();
    console.log(engine.name(), await active());
    assert.equal(await buttons.nth(1).getAttribute("aria-current"), "location");
    await $("#top button[title=预览]").click();
    await buttons.last().click();
    await wait();
    assert.equal(await active(), "结尾");
    await $("#scroll").evaluate((n) => (n.scrollTop = 0));
    await wait();
    assert.equal(await active(), "开篇");
    await $("#top button[title=编辑]").click();
    await $("h1.bn-inline-content").click();
    await p.keyboard.press("End");
    await p.keyboard.insertText("更新");
    await wait();
    assert.match(await buttons.first().innerText(), /更新/);
    await p.setViewportSize({ width: 390, height: 844 });
    await wait();
    assert.ok(await $("#outline").isHidden());
    await $("#outline-toggle").click();
    await buttons.nth(2).click();
    await wait();
    assert.ok(await $("#outline").isHidden());
    assert.equal(await buttons.nth(2).getAttribute("aria-current"), "location");
    assert.equal(errors.length, 0);
  } finally {
    await browser.close();
  }
}

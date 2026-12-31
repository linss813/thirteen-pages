import { chromium, webkit, firefox } from "playwright";
import assert from "node:assert/strict";
for (const engine of process.env.SKIP_FIREFOX
  ? [chromium, webkit]
  : [chromium, webkit, firefox]) {
  const browser = await engine.launch(
    engine === chromium ? { channel: "chrome" } : {},
  );
  try {
    const p = await browser.newPage(),
      errors = [];
    p.on("pageerror", (e) => {
      errors.push(e);
      console.log(e.stack.slice(0, 300));
    });
    p.setDefaultTimeout(5500);
    await p.goto("http://localhost:5173/apps/examples/");
    const area = p.locator("ink-editor .bn-inline-content").first();
    await area.click();
    await p.keyboard.type("/task");
    await p.waitForTimeout(150);
    await p.keyboard.press("Enter");
    await p.locator("ink-editor .ink-card").waitFor();
    await p.goto("http://localhost:5173");
    await p.locator("#docs button[title=新建]").click();
    await p.locator("#dropdown button[title=新建文档]").click();
    await p.locator(".bn-inline-content").first().click();
    await p.keyboard.type("# ");
    await p.keyboard.insertText("标题");
    await p.waitForTimeout(700);
    await p.reload();
    await p.locator("h1.bn-inline-content").first().waitFor();
    assert.equal(
      await p.locator("h1.bn-inline-content").first().textContent(),
      "标题",
    );
    assert.equal(errors.length, 0);
    console.log(engine.name(), browser.version(), "PASS");
  } finally {
    await browser.close();
  }
}

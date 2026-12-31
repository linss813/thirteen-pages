import { chromium, webkit } from "playwright";
import assert from "node:assert/strict";
for (const engine of [chromium, webkit]) {
  const browser = await engine.launch(
      engine === chromium ? { channel: "chrome" } : {},
    ),
    p = await browser.newPage({ viewport: { width: 1238, height: 1000 } });
  p.setDefaultTimeout(3500);
  const errors = [];
  p.on("pageerror", (e) => {
    console.log(e.message);
    errors.push(e);
  });
  const $ = (s) => p.locator(s).first(),
    press = (k) => p.keyboard.press(k),
    type = (s) => p.keyboard.type(s);
  try {
    await p.goto("http://localhost:5173");
    await $("#docs button[title=新建]").click();
    await $("#dropdown button[title=新建文档]").click();
    await $(".bn-inline-content").click();
    await press("Backquote");
    assert.equal(await $(".bn-inline-content").textContent(), "\x60");
    await type("abc\x60");
    assert.equal(await $(".bn-inline-content code").innerText(), "abc");
    await press("Enter");
    for (const [i, alias] of ["yjbt", "bt2", "sjbt"].entries()) {
      await type("/" + alias);
      await press("Enter");
      await type("Hello");
      const node = $("h" + (i + 1) + ".bn-inline-content");
      assert.equal(
        await node.evaluate((n) => getComputedStyle(n).fontSize),
        ["30px", "24px", "20px"][i],
      );
      await press("Enter");
    }
    await type("/tsk");
    await press("Enter");
    await type("Note");
    await $(".ink-callout").waitFor();
    await press("Enter");
    await type("/dm");
    await press("Enter");
    await $("pre").waitFor();
    await p.keyboard.insertText('const example = "' + "x".repeat(240) + '"');
    await $(".lang-button").click();
    await $(".ink-picker input").fill("js");
    await press("Enter");
    await $("pre .shiki").waitFor();
    await $(".theme-button").click();
    await p.getByRole("option", { name: /薄荷绿/ }).click();
    await $("[data-code-theme=mint]").waitFor();
    assert.equal(
      await $("pre").evaluate(
        (n) => getComputedStyle(n.parentElement).backgroundColor,
      ),
      "rgb(229, 247, 237)",
    );
    for (const level of [1, 2, 3]) {
      const h = $("h" + level + ".bn-inline-content");
      await h.hover();
      const title = await h.boundingBox(),
        side = await $(".ink-side").boundingBox();
      assert.ok(
        Math.abs(title.y + title.height / 2 - side.y - side.height / 2) < 1.1,
      );
    }
    const size = () =>
      $("pre").evaluate((n) => [
        n.clientWidth,
        n.scrollWidth,
        n.clientHeight,
        n.closest("[data-content-type]").dataset.softWrap,
      ]);
    const a = await size();
    console.log(engine.name(), a);
    assert.ok(a[1] > a[0]);
    await $(".wrap-code").click();
    const b = await size();
    console.log(b);
    assert.ok(b[1] === b[0] && b[2] > a[2]);
    await $(".wrap-code").click();
    assert.ok((await size())[1] > a[0]);
    await p.screenshot({ path: "/tmp/ink-typing-" + engine.name() + ".png" });
    await p.waitForTimeout(500);
    await p.reload();
    await $("[data-code-theme=mint]").waitFor();
    assert.equal(errors.length, 0);
  } finally {
    await browser.close();
  }
}

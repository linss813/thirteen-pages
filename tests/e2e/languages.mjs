import { chromium } from "playwright";
import assert from "node:assert/strict";
const browser = await chromium.launch({ channel: "chrome" });
const errors = [];
try {
  for (const [tz, lang, expected] of [
    ["Asia/Taipei", "zh-TW", "zh-TW"],
    ["America/New_York", "en-US", "en"],
    ["Asia/Shanghai", "zh-CN", "zh-CN"],
  ]) {
    const p = await browser.newPage({
      timezoneId: tz,
      locale: lang,
      viewport: { width: 1253, height: 820 },
    });
    p.setDefaultTimeout(5000);
    p.on("pageerror", (err) => errors.push(err.message));
    await p.goto(process.env.URL || "http://127.0.0.1:18141");
    await p.locator(".bn-editor").waitFor();
    assert.equal(await p.locator("html").getAttribute("lang"), expected);
    console.log(
      expected,
      await p.locator("#nav").innerText(),
      await p
        .locator("#docs")
        .innerText()
        .then((t) => t.slice(0, 75)),
    );
    if (expected !== "en") continue;
    const title = await p.locator(".title textarea").inputValue();
    await p.getByTitle("Collaborate").click();
    await p.getByText("Create shared copy").click();
    await p.getByText("Open shared copy").click();
    await p.getByTitle("Discussion", { exact: true }).click();
    await p.locator("#team").waitFor();
    assert.equal(await p.locator("aside").isVisible(), true);
    await p.getByLabel("Paragraph comment").fill("English discussion");
    await p.getByText("Send", { exact: true }).click();
    await p.locator(".remark").first().waitFor();
    await p.screenshot({ path: "/tmp/room-lang.png" });
    for (const [item, code] of [
      ["繁體中文", "zh-TW"],
      ["简体中文", "zh-CN"],
      ["自动", "en"],
    ]) {
      await p.locator("#language").click();
      await p.locator("#dropdown").getByText(item, { exact: true }).click();
      await p.waitForSelector("html[lang='" + code + "'] .bn-editor");
      await p.locator("#team-toggle").click();
      await p.locator(".remark").getByText("English discussion").waitFor();
      assert.equal(await p.locator(".title textarea").inputValue(), title);
    }
  }
  assert.deepEqual(errors, []);
} finally {
  console.log(errors);
  await browser.close();
}

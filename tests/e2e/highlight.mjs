import { chromium } from "playwright";
import assert from "node:assert/strict";
const browser = await chromium.launch({ channel: "chrome" });
const p = await browser.newPage();
p.setDefaultTimeout(4000);
p.on("pageerror", (err) => console.log(err.message));
try {
  await p.goto(
    (process.env.URL || "http://127.0.0.1:18141") + "/apps/examples/",
  );
  const host = p.locator("ink-editor");
  await host.locator(".bn-editor").waitFor();
  await host.evaluate((x) => {
    const api = x.instance;
    api.setJSON({
      ...api.getJSON(),
      blocks: [
        {
          type: "codeBlock",
          props: { language: "text" },
          content:
            "<book id=\"1\">test</book>\nname: true\ngit commit -m 'ok'\n+added\n-removed\nconst foo = 123",
        },
      ],
    });
  });
  for (const lang of ["xml", "yml", "git", "diff", "js", "xml"]) {
    await host.locator(".lang-button").click();
    await host.getByLabel("筛选语言").fill(lang);
    await p.keyboard.press("Enter");
    await p.waitForTimeout(400);
    const result = await host
      .locator("pre")
      .evaluate((el) => ({
        lang: el.parentElement.dataset.language,
        colors: [
          ...new Set(
            [...el.querySelectorAll(".shiki")].map(
              (n) => getComputedStyle(n).color,
            ),
          ),
        ],
      }));
    console.log(lang, result);
    assert.ok(result.colors.length >= 2);
  }
} finally {
  await browser.close();
}

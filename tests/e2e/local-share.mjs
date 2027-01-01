import { chromium } from "playwright";
import assert from "node:assert/strict";
const browser = await chromium.launch({ channel: "chrome" });
try {
  const [a, b] = await Promise.all([browser.newPage(), browser.newPage()]);
  for (const p of [a, b]) {
    p.setDefaultTimeout(7000);
    await p.addInitScript(
      () => window === top && localStorage.setItem("ink-language", "zh-CN"),
    );
    p.on("pageerror", (err) => console.log(err.message));
  }
  await a.goto(process.env.URL || "http://127.0.0.1:18141");
  await a.locator(".htmlEmbed").first().click({ button: "right" });
  await a.getByText("编辑 HTML", { exact: true }).first().waitFor();
  await a.keyboard.press("Escape");
  await a.locator(".ink-card").first().click({ button: "right" });
  await a.getByText("编辑链接", { exact: true }).first().waitFor();
  await a.keyboard.press("Escape");
  await a.getByTitle("更多", { exact: true }).first().click();
  await a.getByText("翻译文章", { exact: true }).click();
  await a.locator(".article-translation select").last().selectOption("zh-Hant");
  await a.getByText("翻译", { exact: true }).click();
  await a.locator(".translated-content p").first().waitFor();
  await a.locator(".article-translation button:last-child").click();
  await a.getByTitle("多人协作").click();
  await a.getByText("创建协作副本").click();
  const link = await a.locator(".ink-modal input[readonly]").inputValue();
  await a.getByText("进入协作").click();
  let connections = 0;
  b.on("websocket", () => connections++);
  await b.goto(link);
  await b.locator(".bn-editor[contenteditable=true]").waitFor();
  await a.getByText("2 人在线").waitFor();
  await b.evaluate(
    () => (window.firstEditor = document.querySelector(".bn-editor")),
  );
  await b.locator("#top [title=语言]").click();
  await b.getByText("English", { exact: true }).first().click();
  await b.waitForFunction(() => document.documentElement.lang === "en");
  assert(
    await b.evaluate(
      () => window.firstEditor === document.querySelector(".bn-editor"),
    ),
  );
  assert.equal(connections, 1);
  console.log(
    "anonymous collaboration, language, translation and menus passed",
    await b.evaluate(() =>
      performance
        .getEntriesByType("mark")
        .map((e) => [e.name, Math.round(e.startTime)]),
    ),
  );
} finally {
  await browser.close();
}

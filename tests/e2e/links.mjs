import { chromium } from "playwright";
import assert from "node:assert/strict";
const browser = await chromium.launch({ channel: "chrome" }),
  p = await browser.newPage();
p.setDefaultTimeout(3000);
const errors = [];
p.on("pageerror", (e) => {
  errors.push(e);
  console.log(e.stack.slice(0, 480));
});
try {
  await p.goto("http://localhost:5173/apps/examples/");
  const host = p.locator("ink-editor");
  await host.locator(".bn-editor").waitFor();
  console.log("start");
  await host.evaluate((x) => {
    const a = x.instance;
    a.setJSON({
      ...a.getJSON(),
      blocks: [
        {
          type: "paragraph",
          content: [
            { type: "link", href: "https://example.org", content: "Example" },
          ],
        },
      ],
    });
    a.focus();
    a.editor._tiptapEditor.commands.setTextSelection({ from: 3, to: 10 });
  });
  console.log(
    "selected",
    await host
      .locator(".bn-editor a")
      .first()
      .evaluate((a) => a.outerHTML),
  );
  await host.locator('button[title="转为卡片"]').click();
  console.log(await host.locator(".bn-editor").innerText());
  assert.ok(await host.locator(".ink-card").count());
  assert.equal(errors.length, 0);
} finally {
  await browser.close();
}

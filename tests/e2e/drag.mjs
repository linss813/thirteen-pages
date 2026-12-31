import { chromium } from "playwright";
import assert from "node:assert/strict";
const browser = await chromium.launch({ channel: "chrome" }),
  p = await browser.newPage({ viewport: { width: 1400, height: 1000 } });
p.on("pageerror", (e) => console.log(e.stack.slice(0, 400)));
p.setDefaultTimeout(3500);
try {
  await p.goto("http://localhost:5173");
  const lines = p.locator("[data-content-type=checkListItem]"),
    first = lines.first();
  await first.hover();
  const start = await p.locator(".ink-side button").last().boundingBox(),
    end = await lines.nth(2).boundingBox();
  const id = await first.evaluate((x) => x.closest("[data-id]").dataset.id);
  await p.mouse.move(start.x + 10, start.y + 10);
  await p.mouse.down();
  await p.mouse.move(start.x + 10, end.y + end.height - 2, { steps: 18 });
  await p.waitForTimeout(120);
  await p.mouse.up();
  await p.waitForTimeout(300);
  const ids = await lines.evaluateAll((ns) =>
    ns.map((n) => n.closest("[data-id]").dataset.id),
  );
  console.log(
    await p.evaluate(() => ({ ...document.body.dataset })),
    ids.indexOf(id),
    await lines.allTextContents(),
  );
  assert.ok(ids.indexOf(id) > 0);
  await p.mouse.move(end.x - 40, end.y - end.height - 2);
  await p.mouse.down();
  await p.mouse.move(end.x + 200, end.y + 6, { steps: 10 });
  await p.mouse.up();
  console.log("selected", await p.locator(".ink-picked").count());
  assert.ok((await p.locator(".ink-picked").count()) >= 2);
} finally {
  await browser.close();
}

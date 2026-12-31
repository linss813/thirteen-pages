import { chromium } from "playwright";
import assert from "node:assert/strict";
const browser = await chromium.launch({ channel: "chrome" }),
  p = await browser.newPage({ viewport: { width: 1360, height: 1050 } });
p.setDefaultTimeout(3500);
const errors = [];
p.on("pageerror", (e) => {
  errors.push(e);
  console.log(e.stack.slice(0, 350));
});
try {
  await p.goto("http://localhost:5173");
  const items = p.locator("[data-content-type=checkListItem]");
  const id = async (i) =>
    items.nth(i).evaluate((n) => n.closest("[data-id]").dataset.id);
  const parent = await id(0),
    child = await id(1);
  const drag = async (from, to, nest) => {
    const target = await items.nth(to).boundingBox();
    await items.nth(from).hover();
    await p.waitForTimeout(80);
    const grip = await p.locator(".ink-side button").last().boundingBox();
    await p.mouse.move(grip.x + 12, grip.y + 10);
    await p.mouse.down();
    await p.mouse.move(
      target.x + 70,
      target.y + (nest ? target.height / 2 : target.height - 2),
      { steps: 18 },
    );
    await p.mouse.up();
    await p.waitForTimeout(120);
  };
  const sub = () =>
    p.locator('[data-id="' + parent + '"] [data-id="' + child + '"]').count();
  await drag(1, 0, true);
  assert.ok(await sub());
  await drag(0, 3, false);
  console.log(
    await items.allTextContents(),
    parent,
    child,
    await Promise.all([0, 1, 2, 3].map(id)),
  );
  assert.equal(await id(2), parent);
  assert.ok(await sub());
  await p.locator(".bn-editor").focus();
  await p.keyboard.press("Meta+z");
  await p.waitForTimeout(450);
  assert.equal(await id(0), parent);
  console.log("nested drag / parent move / undo PASS");
  assert.equal(errors.length, 0);
} finally {
  await browser.close();
}

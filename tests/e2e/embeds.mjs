import { chromium } from "playwright";
import assert from "node:assert/strict";
const browser = await chromium.launch({ channel: "chrome" });
const p = await browser.newPage();
p.setDefaultTimeout(5000);
const errors = [];
p.on("pageerror", (e) => {
  console.log(e.stack.slice(0, 500));
  errors.push(e);
});
try {
  await p.goto(
    (process.env.URL || "http://localhost:5173") + "/apps/examples/",
  );
  const host = p.locator("ink-editor").first(),
    q = (s) => host.locator(s).first();
  await q(".bn-editor").waitFor();
  await host.evaluate((x) => {
    let a = x.instance;
    a.setJSON({
      ...a.getJSON(),
      blocks: [
        { type: "paragraph" },
        {
          type: "codeBlock",
          props: { language: "sql" },
          content: "select 42 as answer",
        },
        { type: "treeDiagram", props: { source: "Root\n  Child" } },
        {
          type: "htmlEmbed",
          props: { source: "<b>Hello</b><script>alert(1)</script>" },
        },
        {
          type: "videoEmbed",
          props: { source: "https://example.org/movie.mp4" },
        },
      ],
    });
  });
  assert.equal(await q("iframe").getAttribute("sandbox"), "");
  assert.ok(!(await q("iframe").getAttribute("srcdoc")).includes("<script"));
  await q("video").waitFor();
  await q("summary").click();
  assert.equal(await host.locator("summary").nth(1).isVisible(), false);
  await q(".treeDiagram button").click();
  await q("textarea.ink-field").fill("Root\n  Leaf");
  await q(".ink-actions [type=submit]").click();
  await q("summary:text('Leaf')").waitFor();
  assert.equal(
    await host.getByRole("button", { name: "运行", exact: true }).count(),
    0,
  );
  await q(".sql-format").click();
  await q("pre")
    .filter({ hasText: /select\s*\n/i })
    .waitFor();
  await q("p.bn-inline-content").click();
  await p.keyboard.type("/csv", { delay: 60 });
  await q(".ink-pop button").click();
  await q("textarea.ink-field").fill("A,B\n1,2");
  await q(".ink-actions [type=submit]").click();
  const firstCell = q(".bn-block-content[data-content-type=table] td");
  await firstCell.click();
  assert.equal(await q(".ink-grid-tools").isVisible(), false);
  const right = { button: "right" };
  await firstCell.click(right);
  await q('[title="下方插行"]').click();
  assert.equal(await host.locator("[data-content-type=table] tr").count(), 3);
  await firstCell.click(right);
  await q('[title="右侧插列"]').click();
  assert.equal(
    await host
      .locator("[data-content-type=table] tr")
      .first()
      .locator("th,td")
      .count(),
    3,
  );
  const cells = host.locator("[data-content-type=table] td");
  const a = await cells.nth(0).boundingBox(),
    b = await cells.nth(1).boundingBox();
  await p.mouse.move(a.x + 12, a.y + 12);
  await p.mouse.down();
  await p.mouse.move(b.x + 15, b.y + 12, { steps: 10 });
  await p.mouse.up();
  await p.mouse.click(b.x + 15, b.y + 12, right);
  await q('[title="合并单元格"]').click();
  await q("td[colspan='2']").waitFor();
  await q("td[colspan='2']").click(right);
  await q('[title="拆分单元格"]').click();
  assert.equal(await host.locator("td[colspan='2']").count(), 0);
  await cells.first().click();
  await q(".bn-editor").evaluate((el) => {
    const clipboardData = new DataTransfer();
    clipboardData.setData("text/plain", "x\ty\tz\tw\n11\t12\t13\t14");
    el.dispatchEvent(
      new ClipboardEvent("paste", {
        clipboardData,
        bubbles: true,
        cancelable: true,
      }),
    );
  });
  assert.equal((await cells.last().innerText()).trim(), "14");
  await cells.first().click(right);
  const [download] = await Promise.all([
    p.waitForEvent("download"),
    q('.ink-grid-tools [title="导出 CSV"]').click(),
  ]);
  assert.match(
    (await import("node:fs")).readFileSync(await download.path(), "utf8"),
    /11,12,13,14/,
  );
  assert.equal(errors.length, 0);
} finally {
  await browser.close();
}

import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
const dir = fs.mkdtempSync(path.join(os.tmpdir(), "pages-import-"));
import { chromium } from "playwright";
import { zipSync, strToU8 } from "fflate";
const b = await chromium.launch({ channel: "chrome" });
const p = await b.newPage();
p.setDefaultTimeout(6500);
p.on("pageerror", (e) => console.log(e.message));
try {
  await p.addInitScript(() => localStorage.setItem("ink-pinned", "1"));
  await p.goto(process.env.URL || "http://localhost:5173");
  const f = p.waitForEvent("filechooser");
  await p.locator("footer button[title=导入文档]").click();
  const png = Buffer.from(
    await p.evaluate(() => {
      let c = document.createElement("canvas");
      c.width = 300;
      c.height = 200;
      c.getContext("2d").fillRect(0, 0, 300, 200);
      return c.toDataURL().split(",")[1];
    }),
    "base64",
  );
  await (
    await f
  ).setFiles({
    name: "docs.zip",
    mimeType: "application/zip",
    buffer: Buffer.from(
      zipSync({
        "nested/doc.md": strToU8("# Hello\n\n![photo](../img/test.png)"),
        "img/test.png": png,
        "next.md": strToU8("example"),
      }),
    ),
  });
  await p.waitForTimeout(650);
  await p.locator("#docs").getByText("next", { exact: true }).waitFor();
  let img = p.locator("#edit img.bn-visual-media").first();
  await img.dblclick();
  await p.locator(".image-lightbox").click();
  await img.click({ button: "right" });
  await p.getByTitle("添加边框").click();
  await p.waitForTimeout(650);
  await p.reload();
  assert.equal(
    await img.evaluate((i) => getComputedStyle(i).borderWidth),
    "1px",
  );
  await p.locator("footer .local").click();
  await p.locator(".spaces+form input").fill("Studio");
  await p.getByText("新建工作区").click();
  await p.locator("footer .local[title=Studio]").waitFor();
  assert.equal(await p.locator("#docs .doc").count(), 1);
  await p.locator("footer .local").click();
  await p.locator(".spaces button").first().click();
  await img.waitFor();
  await img.evaluate((i) => i.decode());
  assert.equal(await img.evaluate((i) => i.naturalWidth), 300);
  await p.locator("#workspace-brand").click();
  await p.locator(".workspace-icon-options button").last().click();
  await p
    .locator(".workspace-brand-form input[type=file]")
    .setInputFiles({ name: "icon.png", mimeType: "image/png", buffer: png });
  await p.locator(".crop-preview button").last().click();
  await p.locator(".workspace-brand-form button[type=submit]").click();
  await p.locator("#workspace-brand img").waitFor();
  fs.writeFileSync(path.join(dir, "photo.png"), png);
  fs.writeFileSync(path.join(dir, "folder-test.md"), "![sample](photo.png)");
  const chooser = p.waitForEvent("filechooser");
  await p.locator("footer button[title=导入文件夹]").click();
  await (await chooser).setFiles(dir);
  await p.getByTitle("folder-test", { exact: true }).first().waitFor();
  await img.evaluate((i) => i.decode());
  await p.evaluate(() => {
    const data = new DataTransfer();
    data.items.add(
      new File(["# Hello"], "drop-test.md", { type: "text/markdown" }),
    );
    document.body.dispatchEvent(
      new DragEvent("drop", {
        dataTransfer: data,
        bubbles: true,
        cancelable: true,
      }),
    );
  });
  await p.getByTitle("drop-test", { exact: true }).first().waitFor();

  await p.setViewportSize({ width: 612, height: 950 });
  assert.ok(
    await p
      .locator("#dock .ink-bar")
      .evaluate((e) => e.clientWidth >= e.scrollWidth),
  );
  console.log("imports, crop, images, workspaces and toolbar OK");
} finally {
  fs.rmSync(dir, { recursive: true, force: true });
  await b.close();
}

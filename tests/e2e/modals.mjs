import { chromium } from "playwright";
import assert from "node:assert/strict";
const browser = await chromium.launch({ channel: "chrome" });
const page = await browser.newPage();
page.setDefaultTimeout(3500);
const errors = [];
page.on("dialog", async (d) => {
  errors.push(d.message());
  await d.dismiss();
});
page.on("pageerror", (e) => errors.push(e.message));
try {
  await page.goto("http://127.0.0.1:18141");
  const modal = page.getByRole("dialog");
  await page.locator(".bn-inline-content").first().dblclick();
  const selection = await page.evaluate(() => getSelection().toString());
  await page.keyboard.press("ControlOrMeta+k");
  await modal.getByLabel("链接地址").fill("abc");
  await page.keyboard.press("Enter");
  await modal.getByRole("alert").waitFor();
  await modal.getByLabel("链接地址").fill("https://example.org/abc");
  await page.keyboard.press("Enter");
  const link = page.locator('.bn-editor a[href="https://example.org/abc"]');
  await link.waitFor();
  assert.equal(await link.textContent(), selection);
  await page.locator('#top [title="更多"]').click();
  await page.locator('#dropdown [title="删除文档"]').click();
  await modal.getByText("确认删除").waitFor();
  await page.keyboard.press("Escape");
  await modal.waitFor({ state: "hidden" });
  await link.waitFor();
  await page.locator("#docs button[title=新建]").click();
  await page.locator("#dropdown button[title=新建文件夹]").click();
  await modal.getByText("创建", { exact: true }).click();
  await modal
    .getByRole("alert")
    .getByText("请输入文件夹名称")
    .or(modal.getByText("请输入文件夹名称"))
    .first()
    .waitFor();
  await page.mouse.click(10, 10);
  await modal.waitFor({ state: "hidden" });
  assert.deepEqual(errors, []);
  console.log("custom modals ok");
} finally {
  console.log(errors);
  await browser.close();
}

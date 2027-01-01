import { chromium } from "playwright";
import assert from "node:assert/strict";
const browser = await chromium.launch({ channel: "chrome" });
try {
  const a = await browser.newPage({ viewport: { width: 1166, height: 1008 } });
  a.setDefaultTimeout(4000);
  a.on("pageerror", (e) => console.log(e.message));
  await a.addInitScript(
    () => window === top && localStorage.setItem("ink-language", "zh-CN"),
  );
  await a.goto(process.env.URL || "http://127.0.0.1:18141");
  const click = (title) => a.getByTitle(title, { exact: true }).first().click();
  await click("登录");
  const f = a.locator(".account-form");
  await f.getByTitle("注册").click();
  const n = "user" + Date.now();
  await f.getByPlaceholder("邮箱").fill(n + "@example.com");
  await f.getByPlaceholder("账号").fill(n);
  await f.locator("input[type=password]").fill("test-only-password");
  await f.getByTitle("注册").click();
  await a.locator(".ink-modal").getByTitle("新建在线文档").click();
  await a.locator("#top [title=管理权限]").waitFor();
  const docs = a.locator("#docs");
  assert(!(await docs.innerText()).includes(n));
  await docs.getByTitle("我的文档").waitFor();
  assert.equal(await a.locator("footer .local svg path").count(), 1);
  await click("重命名文档");
  await a.locator(".inline-rename").fill("计划");
  await a.keyboard.press("Enter");
  await docs.getByTitle("计划").first().waitFor();
  await a.locator(".bn-editor").click();
  await a.keyboard.insertText("code and code");
  await a.keyboard.press("Control+f");
  await a.getByPlaceholder("查找", { exact: true }).fill("code");
  await a.getByPlaceholder("替换为").fill("text");
  await click("全部替换");
  await a.locator(".bn-editor").getByText("text and text").waitFor();
  await a.keyboard.press("Escape");
  await click("搜索");
  await a.getByPlaceholder("搜索文档标题或内容…").fill("text");
  await a
    .locator(".ink-modal small")
    .filter({ hasText: "text and text" })
    .first()
    .waitFor();
  await a.keyboard.press("Escape");
  await click("添加收藏");
  await docs.getByTitle("收藏夹").waitFor();
  await docs.getByTitle("新建", { exact: true }).click();
  await click("新建文件夹");
  await a.getByPlaceholder("文件夹名称").fill("资料");
  await click("创建");
  await docs.getByTitle("资料").waitFor();
  await docs.locator(".recent-room").last().dragTo(docs.getByTitle("资料"));
  const child = docs.locator(".folder-documents .recent-room");
  await child.waitFor();
  await a.reload();
  await child.waitFor();
  await docs.getByTitle("收藏夹").waitFor();
  await click("管理权限");
  await click("新建编辑链接");
  await docs.getByTitle("协作文档").waitFor();
  assert.equal(await child.count(), 0);
  const key = await a.evaluate(
    async () =>
      Object.keys(
        (
          await (
            await fetch("/collab/access", {
              method: "POST",
              headers: { "X-Room-Key": history.state.room },
            })
          ).json()
        ).links,
      )[0],
  );
  const b = await browser.newPage();
  b.setDefaultTimeout(4000);
  const link = new URL("/#room=" + key, a.url()).href;
  await b.goto(link);
  await b.locator("#room-loading.failed").waitFor();
  await a.locator(".role-choice").click();
  await a.getByLabel("需要登录").uncheck();
  await a.locator(".role-choice").filter({ hasText: "访客" }).waitFor();
  await b.reload();
  await b.locator(".bn-editor[contenteditable=true]").waitFor();
  await a.getByLabel("需要登录").check();
  await b.locator("#room-loading.failed").waitFor();
  await a.locator(".role-choice").click();
  await click("撤销链接");
  await click("确认撤销");
  await child.waitFor();
  await a.keyboard.press("Escape");
  await child.getByTitle("文档操作").click();
  await click("删除文档");
  await click("确认删除");
  await child.waitFor({ state: "detached" });
  console.log(
    "workspace groups, persistence and invitation transitions passed",
  );
} finally {
  await browser.close();
}

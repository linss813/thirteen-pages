import { chromium } from "playwright";
import assert from "node:assert/strict";
const url = process.env.URL || "http://127.0.0.1:18141";
const browser = await chromium.launch({
  channel: "chrome",
  args: process.env.DIRECT ? ["--no-proxy-server"] : [],
});
try {
  const a = await browser.newPage(),
    b = await browser.newPage();
  for (const p of [a, b]) {
    p.setDefaultTimeout(process.env.URL ? 30000 : 6000);
    p.on("pageerror", (e) => console.log(e.message));
  }
  await Promise.all(
    [a, b].map((p) =>
      p.addInitScript(
        () => window === top && localStorage.setItem("ink-language", "zh-CN"),
      ),
    ),
  );
  await a.goto(url);
  async function signup(page) {
    await page.locator("[title=登录]:visible").first().click();
    const form = page.locator(".account-form");
    await form.getByTitle("注册").click();
    const username = "acct" + Date.now();
    await form.getByPlaceholder("邮箱").fill(username + "@example.com");
    await form.getByPlaceholder("账号").fill(username);
    await form.locator("input[type=password]").fill("test-only-password");
    await form.getByTitle("注册").click();
    if (page === a) {
      await page.getByTitle("新建在线文档").waitFor();
      await page.keyboard.press("Escape");
      await page.locator("footer .local").click();
      await page
        .locator(".spaces")
        .getByTitle("本地工作区", { exact: true })
        .click();
    } else await form.waitFor({ state: "hidden" });
  }
  await signup(a);
  await a.evaluate(() => (window.originalDocument = document));
  await a.getByTitle("多人协作").click();
  await a.getByText("创建协作副本").click();
  await a.getByText("进入协作").click();
  await a.locator("#top").getByTitle("管理权限").click();
  await a.getByPlaceholder("备注，如「设计评审组」").fill("访客");
  await a.getByText("新建只读链接").click();
  const row = a
    .locator(".access-list>div")
    .filter({ has: a.locator("strong", { hasText: "访客" }) });
  await row.waitFor();
  const guest = await a.evaluate(async () => {
    const id = history.state.room,
      key = id;
    const r = await fetch("/collab/access", {
      method: "POST",
      headers: { "X-Room-Key": key },
    });
    const info = await r.json();
    return Object.keys(info.links).find((k) => info.links[k].role === "viewer");
  });
  await b.goto(url + "/#room=" + guest);
  await b.locator("#top").getByTitle("语言").click();
  await b.locator("#dropdown").getByText("English").waitFor();
  await b.keyboard.press("Escape");
  assert.equal(await b.locator("aside").isVisible(), false);
  await b.locator(".bn-editor[contenteditable=false]").waitFor();
  assert.equal(
    await b.locator(".title textarea").evaluate((t) => t.readOnly),
    true,
  );
  assert.equal(
    await b.evaluate(
      async (key) =>
        (
          await fetch("/collab/access", {
            method: "POST",
            headers: {
              "X-Room-Key": key,
              "X-Room-Action": "create",
              "X-Role": "editor",
            },
          })
        ).status,
      guest,
    ),
    403,
  );
  async function grant(edit, comment, download) {
    await row.locator(".role-choice").click();
    const menu = row.locator(".permission-options");
    await menu.getByLabel("可编辑").setChecked(edit);
    await menu.getByLabel("可评论").setChecked(comment);
    await menu.getByLabel("可导出").setChecked(download);
    await menu.locator("input:disabled").first().waitFor({ state: "hidden" });
    await row.locator(".role-choice").click();
    await menu.waitFor({ state: "hidden" });
  }
  assert.equal(await b.locator("#docs>*").count(), 0);
  await signup(b);
  await b.locator("#top").getByTitle("切换侧栏").click();
  await b.locator("#docs .external").waitFor();
  await grant(true, true, true);
  await b.locator(".bn-editor[contenteditable=true]").waitFor();
  await grant(false, false, true);
  await b.locator(".bn-editor[contenteditable=false]").waitFor();
  await grant(false, true, false);
  await b.locator("#top .room-role").filter({ hasText: "可评论" }).waitFor();
  assert.equal(await b.locator("#top .export").count(), 0);
  await b.locator(".bn-editor[contenteditable=false]").waitFor();
  await b.locator("#team-toggle").click();
  await b.locator("#team-compose input").fill("评审留言");
  await b.locator("#team-compose input").press("Enter");
  await a
    .locator("#team-list .remark")
    .filter({ hasText: "评审留言" })
    .waitFor({ state: "attached" });
  await row.getByTitle("撤销链接").click();
  await a.getByText("确认撤销").click();
  await b.locator("#room-loading").filter({ hasText: "邀请已撤销" }).waitFor();
  await a.keyboard.press("Escape");
  assert.equal(a.url(), new URL(url).href);
  await a.locator("#docs .doc button").first().click();
  await a.getByTitle("多人协作").waitFor();
  await a.locator(".recent-room button").first().click();
  await a.locator("#top").getByTitle("管理权限").waitFor();
  await a.locator("#docs .doc button").first().click();
  await a.getByTitle("多人协作").waitFor();
  assert.equal(
    await a.evaluate(() => document === window.originalDocument),
    true,
  );
  console.log("room roles, revocation, SPA switch ok");
} finally {
  await browser.close();
}

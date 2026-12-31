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
  await a.goto(url);
  await a.evaluate(() => (window.originalDocument = document));
  await a.getByTitle("多人协作").click();
  await a.getByText("创建协作副本").click();
  await a.getByText("进入协作").click();
  await a.locator("#top").getByTitle("管理权限").click();
  await a.getByPlaceholder("备注，如「设计评审组」").fill("访客");
  await a.getByText("新建只读链接").click();
  const row = a.locator(".access-list>div").filter({ hasText: "访客" });
  await row.waitFor();
  const guest = await a.evaluate(async () => {
    const id = history.state.room,
      key = localStorage.getItem("owner:" + id);
    const r = await fetch("/collab/access", {
      method: "POST",
      headers: { "X-Room-Key": key },
    });
    const info = await r.json();
    return Object.keys(info.links).find((k) => info.links[k].role === "viewer");
  });
  await b.goto(url + "/#room=" + guest);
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
  await row.locator(".role-choice").click();
  await row.getByText("改为可编辑").click();
  await b.locator(".bn-editor[contenteditable=true]").waitFor();
  await row.locator(".role-choice").click();
  await row.getByText("改为只读").click();
  await b.locator(".bn-editor[contenteditable=false]").waitFor();
  await row.getByTitle("撤销链接").click();
  await a.getByText("确认撤销").click();
  await b.locator("#top").filter({ hasText: "邀请已撤销" }).waitFor();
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

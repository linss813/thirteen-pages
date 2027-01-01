import { chromium } from "playwright";
const browser = await chromium.launch({
  channel: "chrome",
  args: process.env.DIRECT ? ["--no-proxy-server"] : [],
});
const a = await browser.newPage(),
  b = await browser.newPage();
for (const p of [a, b]) {
  p.setDefaultTimeout(process.env.URL ? 45000 : 3500);
  p.on("pageerror", (e) => console.log(e.message));
  p.on("console", (m) => {
    if (m.type() === "error") console.log(m.text().slice(0, 120));
  });
}
try {
  for (const page of [a, b]) {
    await page.addInitScript(
      () => window === top && localStorage.setItem("ink-language", "zh-CN"),
    );
    await page.goto(process.env.URL || "http://127.0.0.1:18141");
    await page.evaluate(async () => {
      const name = "online" + Date.now();
      const r = await fetch("/collab/account", {
        method: "POST",
        body: JSON.stringify({
          action: "register",
          name,
          email: name + "@example.org",
          password: "test-only-account",
        }),
      });
      if (!r.ok) throw Error("registration failed");
    });
    await page.evaluate(() => sessionStorage.setItem("explicit-local", "1"));
    await page.reload();
    await page.locator(".bn-editor").waitFor();
  }
  await a.getByTitle("多人协作").click();
  await a.getByText("创建协作副本").click();
  const url = await a.locator(".ink-modal input[readonly]").inputValue();
  await a.getByText("进入协作").click();
  await b.goto(url);
  await a.getByText("2 人在线").waitFor();
  console.log("connected");
  const lines = a.locator("[data-content-type=checkListItem]");
  await lines.first().hover();
  const start = await a.locator(".ink-side button").last().boundingBox(),
    end = await lines.nth(2).boundingBox();
  const first = await lines.first().textContent();
  await a.mouse.move(start.x + 10, start.y + 10);
  await a.mouse.down();
  await a.mouse.move(start.x + 10, end.y + end.height - 2, { steps: 18 });
  await a.mouse.up();
  await b.waitForFunction(
    (first) =>
      document.querySelectorAll("[data-content-type=checkListItem]")[2]
        ?.textContent === first,
    first,
  );
  console.log("shared drag ok");
  for (const p of [a, b])
    await p.getByTitle("段落讨论", { exact: true }).click();
  await a.getByTitle("修改我的昵称和颜色").click();
  await a.getByLabel("昵称").fill("小云");
  await a.getByText("保存身份").click();
  await b.locator("#team-list").getByText("小云", { exact: true }).waitFor();
  for (const p of [a, b]) await p.getByTitle("关闭讨论").click();
  for (const p of [a, b]) await p.getByTitle("收起侧栏").click();
  const paragraph = a.locator(".bn-inline-content").first();
  await paragraph.click();
  const bounds = await paragraph.evaluate((node) => {
    const text = node.firstChild;
    const start = text.textContent.indexOf("十三页");
    const range = document.createRange();
    range.setStart(text, start);
    range.setEnd(text, start + 3);
    const rect = range.getBoundingClientRect();
    return {
      left: rect.left,
      right: rect.right,
      y: rect.top + rect.height / 2,
    };
  });
  await a.mouse.move(bounds.left + 1, bounds.y);
  await a.mouse.down();
  await a.mouse.move(bounds.right - 1, bounds.y, { steps: 8 });
  await a.mouse.up();
  await a.mouse.click((bounds.left + bounds.right) / 2, bounds.y, {
    button: "right",
  });
  await a
    .locator("#dropdown")
    .getByRole("button", { name: "评论", exact: true })
    .click();

  await a.waitForFunction(
    () =>
      document.activeElement?.ariaLabel === "正文评论内容" &&
      document.querySelector(".note-pop form div").textContent === "十三页",
  );
  await a.locator("aside").waitFor({ state: "hidden" });
  await a.getByLabel("正文评论内容").fill("一起确认这段");
  await a.getByTitle("发送评论").click();
  await a.locator(".note-pop").waitFor();
  await a.locator(".note-list").getByText("一起确认这段").waitFor();
  await b.getByTitle("查看段落评论").click();
  await b
    .locator(".note-list blockquote")
    .filter({ hasText: /^十三页$/ })
    .waitFor();
  await b.locator(".note-list").getByText("回复", { exact: true }).click();
  await b.getByLabel("正文评论内容").fill("已确认");
  await b.keyboard.press("Enter");
  await b.locator(".note-reply").waitFor();
  await b.getByTitle("收起回复").click();
  await b.locator(".note-reply").waitFor({ state: "detached" });
  await b.getByTitle("展开回复").click();
  await b.locator(".note-reply").waitFor();
  await a.locator(".note-reply").filter({ hasText: "已确认" }).waitFor();
  await b.getByTitle("段落讨论", { exact: true }).click();
  const search = b.getByRole("searchbox", { name: "搜索讨论" });
  await search.fill("这条词不存在");
  await b.getByText("没有匹配的讨论").waitFor();
  await search.fill("已确认");
  await b.locator(".remark .reply").filter({ hasText: "已确认" }).waitFor();
  await b.getByTitle("最新优先").click();
  await b.getByTitle("最早优先").waitFor();
  await b.getByTitle("关闭讨论").click();
  await a.locator(".note-list").getByText("解决", { exact: true }).click();
  await b.locator(".note-pins button").waitFor({ state: "detached" });
  for (const p of [a, b]) await p.getByTitle("切换侧栏").click();
  console.log("inline discussion ok");
  await a.getByTitle("预览", { exact: true }).click();
  await a.getByTitle("编辑", { exact: true }).click();

  await a.locator("#dock .ink-bar").waitFor();
  await a.locator('#top [title="更多"]').click();
  await a
    .locator("#dropdown")
    .getByText(/更换封面|添加封面/)
    .click();
  const picker = a.waitForEvent("filechooser");
  await a.getByText("上传图片", { exact: true }).click();
  await (
    await picker
  ).setFiles({
    name: "local.png",
    mimeType: "image/png",
    buffer: Buffer.from(
      "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=",
      "base64",
    ),
  });
  await a.locator(".crop-preview").getByText("应用", { exact: true }).click();
  await b.waitForFunction(
    () => document.querySelector("#cover img")?.naturalWidth === 1,
  );
  await a.locator('#top [title="更多"]').click();
  await a.getByText("保存为本地副本").click();
  await a.getByText("已保存至本地工作区").waitFor();
  await b.getByTitle("导出", { exact: true }).click();
  const dl = b.waitForEvent("download");
  await b.getByText("完整文档包 (.zip)").click();
  await dl;
  await b.getByTitle("搜索正文").click();
  await b.getByPlaceholder("搜索协作正文").fill("清单");
  await b.locator(".ink-modal section button").first().click();
  await b.getByTitle("添加收藏").click();
  await b.getByTitle("取消收藏").waitFor();
  console.log("room tools ok");
  for (const [p, q, s] of [
    [a, b, "inkAlice"],
    [b, a, "inkBob"],
  ]) {
    await p
      .locator(".bn-inline-content")
      .nth(p === a ? 0 : 1)
      .click();
    await p.keyboard.press("End");
    await p.keyboard.insertText(s);
    await q
      .locator(".bn-editor")
      .getByText(s, { exact: false })
      .first()
      .waitFor();
  }
  await a.keyboard.press("ControlOrMeta+z");
  await b.waitForFunction(
    () =>
      !document.querySelector(".bn-editor").innerText.includes("inkAlice") &&
      document.querySelector(".bn-editor").innerText.includes("inkBob"),
  );
  await b.locator("textarea").fill("Shared title");
  await a.waitForFunction(
    () => document.querySelector("textarea").value === "Shared title",
  );
  await a.close();
  await b.reload();
  await b.waitForFunction(() =>
    document.querySelector(".bn-editor")?.innerText.includes("inkBob"),
  );
  console.log("ok");
} finally {
  await browser.close();
}

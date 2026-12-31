import { chromium } from "playwright";
import assert from "node:assert/strict";
const browser = await chromium.launch({ channel: "chrome" }),
  p = await browser.newPage({ viewport: { width: 1253, height: 1008 } });
const errors = [];
p.on("pageerror", (e) => {
  console.log(e.stack.slice(0, 420));
  errors.push(e);
});
const $ = (s) => p.locator(s).first(),
  click = (s) => $(s).click(),
  tool = (t) => click('#dock [title="' + t + '"]'),
  opt = (t) => click('.ink-pop [title="' + t + '"]');
p.setDefaultTimeout(3000);
try {
  await p.goto("http://localhost:5173");
  await click("#top [title=更多]");
  await click("text=显示常驻工具栏");
  await p.waitForTimeout(250);
  await p.screenshot({ path: "/tmp/inktools.png" });
  await click(".bn-inline-content");
  await tool("段落样式");
  await opt("一级标题");
  assert.ok(await $("h1.bn-inline-content").count());
  await tool("对齐方式");
  await opt("居中对齐");
  assert.equal(
    await $("h1.bn-inline-content").evaluate(
      (n) => getComputedStyle(n).textAlign,
    ),
    "center",
  );
  await tool("待办事项");
  await tool("待办事项");
  await $(".bn-inline-content").first().dblclick();
  await tool("粗体");
  await tool("颜色");
  await opt("文字颜色 · 蓝色");
  assert.ok(await $("strong [data-value=blue]").count());
  await tool("黄色高亮");
  assert.ok(await $("[data-style-type=backgroundColor]").count());
  await tool("清除格式");
  assert.equal(await $("[data-style-type=textColor]").count(), 0);
  await tool("撤销");
  await $("[data-style-type=textColor]").waitFor();
  await tool("重做");
  await p.setViewportSize({ width: 390, height: 840 });
  assert.ok(
    await $("#dock .ink-bar").evaluate((n) => n.scrollWidth > n.clientWidth),
  );
  await tool("插入");
  await opt("表格");
  await $("table").waitFor();
  assert.equal(errors.length, 0);
} finally {
  await browser.close();
}

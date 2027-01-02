import assert from "node:assert/strict";
import { chromium } from "playwright";

const base = process.env.URL || "http://localhost:5173";
const browser = await chromium.launch({ channel: "chrome" });
const stamp = Date.now();

async function register(page, name) {
  await page.locator(".account-form").waitFor({ state: "attached" });
  const form = page.locator(".account-form");
  if (await form.getByTitle("注册").last().isVisible())
    await form.getByTitle("注册").first().click();
  await form.getByPlaceholder("邮箱").fill(name + "@example.com");
  await form.getByPlaceholder("账号").fill(name);
  await form.locator("input[type=password]").fill("test-only-password");
  await form.getByTitle("注册").last().click();
  await page
    .locator(".ink-shade:not([hidden]) .ink-modal")
    .getByTitle("新建协作文档", { exact: true })
    .waitFor({ state: "attached" });
}

async function rename(page, title) {
  await page.getByTitle("重命名文档", { exact: true }).click();
  await page.locator(".inline-rename").fill(title);
  await page.keyboard.press("Enter");
  // The document drawer is closed on a phone, so the sidebar row exists in
  // the DOM but is not visible until the drawer is opened.
  await page.waitForFunction(
    (expected) =>
      [...document.querySelectorAll("#docs .recent-room")].some((row) =>
        row.textContent?.includes(expected),
      ),
    title,
  );
}

async function state(page) {
  return page.evaluate(() =>
    fetch("/collab/account", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "state" }),
    }).then((response) => response.json()),
  );
}

try {
  const context = await browser.newContext({
    viewport: { width: 360, height: 800 },
    deviceScaleFactor: 2,
    isMobile: true,
    hasTouch: true,
  });
  const page = await context.newPage();
  page.setDefaultTimeout(10000);
  page.on("pageerror", (error) => console.log("pageerror:", error.message));
  await page.addInitScript(() => localStorage.setItem("ink-language", "zh-CN"));
  await page.goto(base);
  await register(page, "mobile" + stamp);

  // Welcome dialog is usable on a phone and its primary action creates a
  // genuinely collaborative server document.
  const modal = page.locator(".ink-shade:not([hidden]) .ink-modal");
  const modalBox = await modal.boundingBox();
  assert(modalBox && modalBox.x >= 0 && modalBox.x + modalBox.width <= 360);
  const primary = modal.getByTitle("新建协作文档", { exact: true });
  const privateButton = modal.getByTitle("新建个人文档", { exact: true });
  assert.equal(
    await primary.evaluate((el) => getComputedStyle(el).backgroundColor),
    "rgb(52, 110, 232)",
  );
  assert(await privateButton.isVisible());
  await primary.click();
  await page.locator(".bn-editor[contenteditable=true]").waitFor({ state: "attached" });
  await page.waitForFunction(() => !!history.state?.room);
  const sharedId = await page.evaluate(() => history.state.room);
  await rename(page, "手机共享");
  await page.locator("#top .member-count").filter({ hasText: "1 人在线" }).waitFor({ state: "attached" });
  let docs = (await state(page)).spaces.find((space) => space.owner).docs;
  assert.equal(docs.find((doc) => doc.id === sharedId).zone, "collab");
  assert.equal(docs.find((doc) => doc.id === sharedId).mine, true);

  // A new document from the personal zone is private, not collaborative.
  const personal = page.locator("#docs .personal-zone");
  const collab = page.locator("#docs .collab-zone");
  await collab.locator(`.recent-room[data-room="${sharedId}"]`).waitFor({ state: "attached" });
  // On a phone the document list lives in a drawer.
  await page.locator("#top > button").first().click();
  await personal.waitFor({ state: "visible" });
  assert.equal(
    await personal.locator(":scope > .group > button:first-child svg.zone-icon-personal").count(),
    1,
    "the personal heading has a lock icon",
  );
  assert.equal(
    await collab.locator(":scope > .group > button:first-child svg.zone-icon-collab").count(),
    1,
    "the collaboration heading has a members icon",
  );
  await personal.locator(".group button").last().click();
  assert.equal(
    await page.locator("#dropdown").getByTitle("新建协作文档").count(),
    0,
  );
  const createPrivate = page
    .locator("#dropdown")
    .getByTitle("新建个人文档", { exact: true });
  assert(await createPrivate.isVisible());
  assert.equal(
    (await createPrivate.innerText()).trim(),
    "新建个人文档",
    "the phone action omits the redundant visibility suffix",
  );
  await createPrivate.click();
  await page.waitForFunction(
    (previous) => history.state?.room && history.state.room !== previous,
    sharedId,
  );
  const privateId = await page.evaluate(() => history.state.room);
  await rename(page, "手机私人");
  const privateBadge = page.locator("#top .member-count.personal-only");
  await privateBadge.locator("svg").waitFor({ state: "attached" });
  assert.equal((await privateBadge.innerText()).trim(), "");
  assert.equal(await privateBadge.getAttribute("title"), "个人文档（仅自己可见）");
  const privateBadgeBox = await privateBadge.boundingBox();
  assert(privateBadgeBox && privateBadgeBox.width <= 36, "private badge stays icon-sized on a phone");
  await personal.locator(`.recent-room[data-room="${privateId}"]`).waitFor({ state: "attached" });
  docs = (await state(page)).spaces.find((space) => space.owner).docs;
  assert.equal(docs.find((doc) => doc.id === privateId).zone, "personal");
  assert.equal(docs.find((doc) => doc.id === privateId).mine, true);

  // The mobile header keeps all visible primary actions in one compact row
  // and moves the formatting toolbar to a separate horizontal scroller.
  const layout = await page.evaluate(() => {
    const box = (el) => {
      const rect = el.getBoundingClientRect();
      return {
        left: Math.round(rect.left),
        right: Math.round(rect.right),
        top: Math.round(rect.top),
        bottom: Math.round(rect.bottom),
        width: Math.round(rect.width),
      };
    };
    const top = document.querySelector("#top");
    const bar = document.querySelector("main > #dock .ink-bar");
    const buttons = [...top.children]
      .filter(
        (el) =>
          el.tagName === "BUTTON" &&
          getComputedStyle(el).display !== "none" &&
          el.getBoundingClientRect().width > 0,
      )
      .map((el) => ({ title: el.title, ...box(el) }));
    return {
      viewport: innerWidth,
      pageWidth: document.documentElement.scrollWidth,
      top: box(top),
      buttons,
      bar: {
        ...box(bar),
        scrollWidth: bar.scrollWidth,
        clientWidth: bar.clientWidth,
        overflowX: getComputedStyle(bar).overflowX,
        className: bar.className,
        mask: getComputedStyle(bar).maskImage,
      },
    };
  });
  assert.equal(layout.pageWidth, layout.viewport);
  assert(layout.top.bottom <= 100, "header should use two compact rows");
  assert.equal(layout.buttons.length, 7, "all primary mobile actions stay visible");
  const rowTop = layout.buttons[0].top;
  for (const button of layout.buttons) {
    assert(Math.abs(button.top - rowTop) <= 2, `${button.title} shares one row`);
    assert(button.top >= 0 && button.bottom <= layout.bar.top + 1);
    assert(button.left >= 0 && button.right <= layout.viewport);
  }
  for (let i = 1; i < layout.buttons.length; i++) {
    assert(layout.buttons[i].left >= layout.buttons[i - 1].right);
  }
  assert(layout.buttons[1].left >= layout.buttons[0].right);
  assert(layout.bar.top >= rowTop + 30, "toolbar sits below header actions");
  assert(layout.bar.left > 0 && layout.bar.right < layout.viewport);
  assert.equal(layout.bar.overflowX, "auto");
  assert(layout.bar.scrollWidth > layout.bar.clientWidth);
  assert.match(layout.bar.className, /dock-fade-end/);
  assert.notEqual(layout.bar.mask, "none");
  assert(!(await page.locator("#room-search").isVisible()));
  assert(!(await page.locator("#top .room-star").isVisible()));
  assert(!(await page.locator("#top .room-role").isVisible()));

  // Secondary actions are available through 更多 on narrow screens.
  await page.locator("#top button[title='更多']").click();
  await page.locator("#dropdown").waitFor({ state: "attached" });
  const moreTitles = await page
    .locator("#dropdown button")
    .evaluateAll((els) => els.map((el) => el.title));
  for (const title of [
    "搜索正文",
    "添加收藏",
    "管理权限",
    "翻译文章",
    "撤销",
    "重做",
    "全宽显示",
    "添加封面",
    "保存为本地副本",
  ])
    assert(moreTitles.includes(title), `更多 should include ${title}`);
  await page.locator("#dropdown").getByTitle("搜索正文", { exact: true }).click();
  const roomSearch = page.locator(
    ".ink-shade:not([hidden]) .ink-modal input[placeholder='搜索协作正文']",
  );
  await roomSearch.waitFor();
  await page.keyboard.press("Escape");
  await roomSearch.waitFor({ state: "hidden" });

  // Reaching the end of the formatting toolbar removes the right-edge fade.
  const bar = page.locator("main > #dock .ink-bar");
  await bar.evaluate((el) => el.scrollTo({ left: el.scrollWidth }));
  await page.waitForTimeout(150);
  const end = await bar.evaluate((el) => ({
    left: el.scrollLeft,
    max: el.scrollWidth - el.clientWidth,
    className: el.className,
    mask: getComputedStyle(el).maskImage,
  }));
  assert(end.max > 0 && Math.abs(end.left - end.max) <= 1);
  assert.match(end.className, /dock-fade-start/);
  assert.doesNotMatch(end.className, /dock-fade-end/);
  assert.notEqual(end.mask, "none");
  console.log("mobile header, toolbar and zone creation regression passed");
} finally {
  await browser.close();
}

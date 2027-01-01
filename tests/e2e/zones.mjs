import { chromium } from "playwright";
import assert from "node:assert/strict";

const base = process.env.URL || "http://localhost:5173";
const browser = await chromium.launch({ channel: "chrome" });
const cacheTitle = "旧浏览器缓存绝不能自动出现";
const stamp = Date.now();

async function register(page, name) {
  await page.locator(".account-form").waitFor();
  const form = page.locator(".account-form");
  if (await form.getByTitle("注册").last().isVisible()) {
    await form.getByTitle("注册").first().click();
  }
  await form.getByPlaceholder("邮箱").fill(name + "@example.com");
  await form.getByPlaceholder("账号").fill(name);
  await form.locator("input[type=password]").fill("test-only-password");
  await form.getByTitle("注册").last().click();
}

async function rename(page, title) {
  await page.getByTitle("重命名文档", { exact: true }).click();
  await page.locator(".inline-rename").fill(title);
  await page.keyboard.press("Enter");
  await page.locator("#docs .recent-room").filter({ hasText: title }).waitFor();
}

try {
  const context = await browser.newContext({
    viewport: { width: 1166, height: 1008 },
  });
  const page = await context.newPage();
  page.setDefaultTimeout(8000);
  page.on("pageerror", (error) => console.log("pageerror:", error.message));
  await page.addInitScript(() => {
    localStorage.setItem("ink-language", "zh-CN");
    // Simulate an old build that left both an offline preference and cache.
    sessionStorage.setItem("explicit-local", "1");
    localStorage.setItem("ink-active-space", "");
  });
  await page.goto(base);
  await page.locator(".account-form").waitFor();
  await page.evaluate(
    (title) =>
      new Promise((resolve, reject) => {
        const request = indexedDB.open("ink-documents", 1);
        request.onupgradeneeded = () => request.result.createObjectStore("docs");
        request.onerror = () => reject(request.error);
        request.onsuccess = () => {
          const tx = request.result.transaction("docs", "readwrite");
          tx.objectStore("docs").put(
            { documentId: "old-browser-cache", title, revision: 7, blocks: [] },
            "old-browser-cache",
          );
          tx.oncomplete = () => resolve();
          tx.onerror = () => reject(tx.error);
        };
      }),
    cacheTitle,
  );
  await page.reload();
  await page.locator(".account-form").waitFor();
  assert(!(await page.locator("body").innerText()).includes(cacheTitle));
  assert.equal(await page.locator("#docs .recent-room").count(), 0);
  const cached = await page.evaluate(
    () =>
      new Promise((resolve, reject) => {
        const request = indexedDB.open("ink-documents", 1);
        request.onerror = () => reject(request.error);
        request.onsuccess = () => {
          const get = request.result
            .transaction("docs")
            .objectStore("docs")
            .get("old-browser-cache");
          get.onsuccess = () => resolve(get.result);
          get.onerror = () => reject(get.error);
        };
      }),
  );
  assert.equal(cached.title, cacheTitle);
  assert.equal(cached.revision, 7);

  const owner = "owner" + stamp;
  await register(page, owner);
  const modal = page.locator(".ink-modal");
  await modal.getByTitle("新建协作文档", { exact: true }).waitFor();
  assert.match(await modal.innerText(), /协作文档位于协作区.*个人文档仅自己可见/);
  await modal.getByTitle("新建协作文档", { exact: true }).click();
  await page.locator(".bn-editor[contenteditable=true]").waitFor();
  await page.waitForFunction(() => !!history.state?.room);
  const collabId = await page.evaluate(() => history.state.room);
  await rename(page, "团队周报");
  const personal = page.locator("#docs .personal-zone");
  const collab = page.locator("#docs .collab-zone");
  await collab.locator(`.recent-room[data-room="${collabId}"]`).waitFor();
  await collab.waitFor();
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
  assert(!(await page.locator("body").innerText()).includes(cacheTitle));

  // The primary new-document action and the collaboration zone create a
  // genuinely shared server document.
  let ownerState = await page.evaluate(() =>
    fetch("/collab/account", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "state" }),
    }).then((response) => response.json()),
  );
  const createdShared = ownerState.spaces
    .find((space) => space.owner)
    .docs.find((doc) => doc.id === collabId);
  assert.equal(createdShared.zone, "collab");
  assert.equal(createdShared.mine, true);
  assert.equal(await personal.locator(".recent-room").count(), 0);
  assert.equal(await collab.locator(".recent-room").count(), 1);

  // Creating from the personal zone always creates a private document. It
  // cannot silently create a shared collaboration document.
  await personal.locator(".group button").last().click();
  const newPrivate = page.getByTitle("新建个人文档", {
    exact: true,
  });
  await newPrivate.waitFor();
  assert.equal(
    (await newPrivate.innerText()).trim(),
    "新建个人文档",
    "the personal-document action has no redundant visibility suffix",
  );
  await page.evaluate(() => {
    window.__privateLoadingTexts = [];
    new MutationObserver(() => {
      const text = document.querySelector("#room-loading strong")?.textContent;
      if (text && !window.__privateLoadingTexts.includes(text))
        window.__privateLoadingTexts.push(text);
    }).observe(document.body, {
      childList: true,
      subtree: true,
      characterData: true,
    });
  });
  assert.equal(
    await page.locator("#dropdown").getByTitle("新建协作文档").count(),
    0,
  );
  assert.equal(
    await page.locator("#dropdown").getByTitle("新建文件夹").count(),
    1,
  );
  await newPrivate.click();
  await page.waitForFunction(
    (previous) => history.state?.room && history.state.room !== previous,
    collabId,
  );
  const privateId = await page.evaluate(() => history.state.room);
  await rename(page, "私人计划");
  await personal.locator(`.recent-room[data-room="${privateId}"]`).waitFor();
  assert.equal(await personal.locator(".recent-room").count(), 1);
  assert.equal(await collab.locator(".recent-room").count(), 1);
  const loadingTexts = await page.evaluate(() => window.__privateLoadingTexts);
  assert(loadingTexts.includes("正在加载文档…"), "private create shows a neutral loading label");
  assert(!loadingTexts.some((text) => text.includes("协作")), "private create never says it is loading a shared document");
  const privateBadge = page.locator("#top .member-count.personal-only");
  await privateBadge.locator("svg").waitFor({ state: "attached" });
  assert.equal(
    (await privateBadge.innerText()).trim(),
    "",
    "the private status is an icon instead of taking up room with text",
  );
  assert.equal(await privateBadge.locator("svg").count(), 1);
  assert.equal(await privateBadge.getAttribute("title"), "个人文档（仅自己可见）");

  // The collaboration zone also creates a shared document directly.
  await collab.locator(".group button").last().click();
  await page.locator("#dropdown").getByTitle("新建协作文档", { exact: true }).click();
  await page.waitForFunction(
    (previous) =>
      history.state?.room &&
      history.state.room !== previous,
    privateId,
  );
  const secondCollabId = await page.evaluate(() => history.state.room);
  await rename(page, "项目协作");
  await collab.locator(`.recent-room[data-room="${secondCollabId}"]`).waitFor();
  assert.equal(await personal.locator(".recent-room").count(), 1);
  assert.equal(await collab.locator(".recent-room").count(), 2);
  ownerState = await page.evaluate(() =>
    fetch("/collab/account", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "state" }),
    }).then((response) => response.json()),
  );
  const ownerDocs = ownerState.spaces.find((space) => space.owner).docs;
  const createdPrivate = ownerDocs.find((doc) => doc.id === privateId);
  const secondCollab = ownerDocs.find((doc) => doc.id === secondCollabId);
  assert.equal(createdPrivate.zone, "personal");
  assert.equal(createdPrivate.mine, true);
  assert.equal(secondCollab.zone, "collab");
  assert.equal(secondCollab.mine, true);

  // Keyboard creation follows the active document too: while a private
  // document is open, Ctrl+N must create another private document.
  await personal.locator(`.recent-room[data-room="${privateId}"]`).click();
  await page.waitForFunction(
    (expected) => history.state?.room === expected,
    privateId,
  );
  await page.waitForFunction(
    () => !!document.querySelector("#top .member-count.personal-only"),
  );
  await page.evaluate(() =>
    document.dispatchEvent(
      new KeyboardEvent("keydown", {
        key: "n",
        ctrlKey: true,
        bubbles: true,
        cancelable: true,
      }),
    ),
  );
  await page.waitForFunction(
    (previous) => history.state?.room && history.state.room !== previous,
    privateId,
  );
  const shortcutPrivateId = await page.evaluate(() => history.state.room);
  await rename(page, "快捷私人");
  await personal.locator(`.recent-room[data-room="${shortcutPrivateId}"]`).waitFor();
  assert.equal(await personal.locator(".recent-room").count(), 2);
  assert.equal(await collab.locator(".recent-room").count(), 2);
  const afterShortcut = await page.evaluate(() =>
    fetch("/collab/account", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "state" }),
    }).then((response) => response.json()),
  );
  const shortcutDoc = afterShortcut.spaces
    .find((space) => space.owner)
    .docs.find((doc) => doc.id === shortcutPrivateId);
  assert.equal(shortcutDoc.zone, "personal");
  assert.equal(shortcutDoc.mine, true);

  const privateRow = personal.locator(`.recent-room[data-room="${privateId}"]`);
  await privateRow.hover();
  await privateRow.getByTitle("文档操作", { exact: true }).click();
  await page.getByTitle("分享到协作区", { exact: true }).click();
  await collab.locator(`.recent-room[data-room="${privateId}"]`).waitFor();
  assert.equal(await personal.locator(`.recent-room[data-room="${privateId}"]`).count(), 0);
  assert.equal(await personal.locator(".recent-room").count(), 1);
  assert.equal(await collab.locator(".recent-room").count(), 3);
  assert(!(await page.locator("body").innerText()).includes(cacheTitle));

  const state = await page.evaluate(() =>
    fetch("/collab/account", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "state" }),
    }).then((response) => response.json()),
  );
  const sharedSpace = state.spaces.find(
    (space) => space.owner && space.edit && space.docs.some((doc) => doc.id === collabId),
  );
  assert(sharedSpace, "owner should have a shared workspace");
  assert(sharedSpace.docs.some((doc) => doc.id === privateId && doc.zone === "collab"));
  assert(!sharedSpace.docs.some((doc) => doc.title === cacheTitle));

  const bobContext = await browser.newContext({
    viewport: { width: 1166, height: 1008 },
  });
  const bob = await bobContext.newPage();
  bob.setDefaultTimeout(8000);
  bob.on("pageerror", (error) => console.log("bob pageerror:", error.message));
  await bob.addInitScript(() =>
    localStorage.setItem("ink-language", "zh-CN"),
  );
  await bob.goto(base);
  const bobName = "bob" + stamp;
  await register(bob, bobName);
  await bob.locator(".ink-modal").getByTitle("新建个人文档", { exact: true }).click();
  await bob.locator(".bn-editor[contenteditable=true]").waitFor();
  await page.evaluate(
    ({ space, name }) =>
      fetch("/collab/account", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "member",
          space,
          name,
          edit: true,
          manage: false,
        }),
      }).then((response) => {
        if (!response.ok) throw Error("add member failed");
      }),
    { space: sharedSpace.id, name: bobName },
  );
  await bob.reload();
  await bob.locator(".bn-editor[contenteditable=true]").waitFor();
  await bob.locator("footer .local").click();
  await bob
    .locator(".ink-modal .space-row")
    .filter({ hasText: sharedSpace.name })
    .locator("button")
    .first()
    .click();
  const bobCollab = bob.locator("#docs .collab-zone");
  const bobPersonal = bob.locator("#docs .personal-zone");
  await bobCollab.locator(`.recent-room[data-room="${collabId}"]`).waitFor();
  await bobCollab.locator(`.recent-room[data-room="${secondCollabId}"]`).waitFor();
  await bobCollab.locator(`.recent-room[data-room="${privateId}"]`).waitFor();
  assert.equal(await bobCollab.locator(".recent-room").count(), 3);
  assert(!(await bob.locator("#docs").innerText()).includes(cacheTitle));
  assert.equal(
    await bobPersonal.locator(`.recent-room[data-room="${privateId}"]`).count(),
    0,
  );
  await bobCollab.locator(`.recent-room[data-room="${privateId}"]`).locator("button").first().click();
  await bob.locator(".bn-editor[contenteditable=true]").waitFor();
  assert.equal(await bob.evaluate(() => history.state.room), privateId);
  await bobContext.close();
  console.log("zone sharing and old browser-cache isolation passed");
} finally {
  await browser.close();
}

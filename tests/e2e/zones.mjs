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
  await modal.getByTitle("新建个人文档", { exact: true }).click();
  await page.locator(".bn-editor[contenteditable=true]").waitFor();
  await page.waitForFunction(() => !!history.state?.room);
  const privateId = await page.evaluate(() => history.state.room);
  await rename(page, "私人计划");
  const personal = page.locator("#docs .personal-zone");
  const collab = page.locator("#docs .collab-zone");
  await personal.locator(`.recent-room[data-room="${privateId}"]`).waitFor();
  await collab.waitFor();
  assert(!(await page.locator("body").innerText()).includes(cacheTitle));

  // New documents start personal. Collaboration is opt-in by sharing an
  // existing personal document; the collab header only offers folders.
  assert.equal(
    await collab.getByTitle("新建协作文档", { exact: true }).count(),
    0,
  );
  await personal.locator(".group button").last().click();
  await page.getByText("新建文档", { exact: true }).last().click();
  await page.waitForFunction(
    (previous) => history.state?.room && history.state.room !== previous,
    privateId,
  );
  const collabId = await page.evaluate(() => history.state.room);
  await rename(page, "团队周报");
  const secondPersonalRow = personal.locator(
    `.recent-room[data-room="${collabId}"]`,
  );
  await secondPersonalRow.waitFor();
  assert.equal(await personal.locator(".recent-room").count(), 2);
  assert.equal(await collab.locator(".recent-room").count(), 0);
  await secondPersonalRow.hover();
  await secondPersonalRow.getByTitle("文档操作", { exact: true }).click();
  await page.getByTitle("分享到协作区", { exact: true }).click();
  await collab.locator(`.recent-room[data-room="${collabId}"]`).waitFor();
  assert.equal(await personal.locator(".recent-room").count(), 1);
  assert.equal(await collab.locator(".recent-room").count(), 1);

  const privateRow = personal.locator(`.recent-room[data-room="${privateId}"]`);
  await privateRow.hover();
  await privateRow.getByTitle("文档操作", { exact: true }).click();
  await page.getByTitle("分享到协作区", { exact: true }).click();
  await collab.locator(`.recent-room[data-room="${privateId}"]`).waitFor();
  assert.equal(await personal.locator(`.recent-room[data-room="${privateId}"]`).count(), 0);
  assert.equal(await collab.locator(".recent-room").count(), 2);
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
  await bobCollab.locator(`.recent-room[data-room="${privateId}"]`).waitFor();
  assert.equal(await bobCollab.locator(".recent-room").count(), 2);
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

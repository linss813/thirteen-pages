import assert from "node:assert/strict";
import { chromium } from "playwright";
import { strToU8, zipSync } from "fflate";

const base = process.env.URL || "http://localhost:5173";
const browser = await chromium.launch({ channel: "chrome" });
const stamp = Date.now();
const page = await browser.newPage({ viewport: { width: 1166, height: 1008 } });
page.setDefaultTimeout(10000);
page.on("pageerror", (error) => console.log("pageerror:", error.message));

async function state() {
  return page.evaluate(() =>
    fetch("/collab/account", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "state" }),
    }).then((response) => response.json()),
  );
}
async function until(check, timeout = 10000) {
  const deadline = Date.now() + timeout;
  while (Date.now() < deadline) {
    try {
      if (await check()) return;
    } catch {}
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  throw Error("condition did not become true before timeout");
}

try {
  await page.addInitScript(() => localStorage.setItem("ink-language", "zh-CN"));
  await page.goto(base);
  await page.locator(".account-form").waitFor();
  const form = page.locator(".account-form");
  if (await form.getByTitle("注册").last().isVisible())
    await form.getByTitle("注册").first().click();
  const owner = "fixes" + stamp;
  await form.getByPlaceholder("邮箱").fill(owner + "@example.org");
  await form.getByPlaceholder("账号").fill(owner);
  await form.locator("input[type=password]").fill("test-only-password");
  await form.getByTitle("注册").last().click();
  await page.locator(".ink-shade:not([hidden]) .ink-modal").getByTitle("新建个人文档", { exact: true }).click();
  await page.locator(".bn-editor[contenteditable=true]").waitFor();
  await page.waitForFunction(() => !!history.state?.room);

  // Find/replace and translation open as small floating panels inside the
  // document area; they neither enter the header nor increase its height.
  const headerHeight = await page.locator("#top").evaluate((el) => el.getBoundingClientRect().height);
  await page.keyboard.press("Control+f");
  await page.locator(".article-find.document-tools").waitFor();
  assert.equal(await page.locator(".document-tools:visible").count(), 1);
  assert.equal(await page.locator(".article-find").evaluate((el) => el.parentElement.id), "reading");
  assert.equal(await page.locator(".article-find").evaluate((el) => getComputedStyle(el).position), "absolute");
  assert.equal(await page.locator("#top").evaluate((el) => el.getBoundingClientRect().height), headerHeight);
  await page.locator(".article-find .tool-close").click();
  await page.locator(".article-find").waitFor({ state: "detached" });
  await page.getByTitle("更多", { exact: true }).click();
  await page.locator("#dropdown").getByTitle("翻译文章", { exact: true }).click();
  await page.locator(".article-translation.document-tools").waitFor();
  assert.equal(await page.locator(".document-tools:visible").count(), 1);
  assert.equal(await page.locator(".article-translation").evaluate((el) => el.parentElement.id), "reading");
  assert.equal(await page.locator(".article-translation").evaluate((el) => getComputedStyle(el).position), "absolute");
  assert.equal(await page.locator("#top").evaluate((el) => el.getBoundingClientRect().height), headerHeight);
  await page.locator(".article-translation .tool-close").click();
  await page.locator(".article-translation").waitFor({ state: "detached" });
  assert.equal(await page.locator("#top").evaluate((el) => el.classList.contains("tools-active")), false);

  // Import a nested archive: it must land in the personal zone with its folders.
  const chooser = page.waitForEvent("filechooser");
  await page.locator("footer button[title='导入文档']").click();
  await (await chooser).setFiles({
    name: "Course.zip",
    mimeType: "application/zip",
    buffer: Buffer.from(
      zipSync({
        "Course/Week 1/algebra.md": strToU8("# Algebra\n\nA squared plus B squared."),
        "Course/Week 1/geometry.md": strToU8("# Geometry\n\nTriangles and circles."),
        "Course/Week 2/reading.md": strToU8("# Reading\n\nChapter one."),
        "Root note.md": strToU8("# Root\n\nLives in the personal root."),
      }),
    ),
  });
  await until(async () => {
    const value = await state();
    return value.spaces?.some(
      (s) =>
        s.owner &&
        s.personalFolders?.length >= 3 &&
        s.docs?.filter((d) => d.title !== "无标题").length >= 4,
    );
  });
  let space = (await state()).spaces.find((s) => s.owner);
  const byTitle = Object.fromEntries(space.docs.map((doc) => [doc.title, doc]));
  const folderByTitle = Object.fromEntries(space.personalFolders.map((folder) => [folder.title, folder]));
  assert.equal(folderByTitle["Course"].parentId, undefined);
  assert.equal(folderByTitle["Week 1"].parentId, folderByTitle["Course"].id);
  assert.equal(folderByTitle["Week 2"].parentId, folderByTitle["Course"].id);
  for (const doc of space.docs) assert.equal(doc.zone, "personal");
  assert.equal(byTitle["algebra"].folderId, folderByTitle["Week 1"].id);
  assert.equal(byTitle["geometry"].folderId, folderByTitle["Week 1"].id);
  assert.equal(byTitle["reading"].folderId, folderByTitle["Week 2"].id);
  assert.equal(byTitle["Root note"].folderId, undefined);
  const personal = page.locator("#docs .personal-zone");
  await personal.locator(".folder-row").filter({ hasText: "Week 1" }).waitFor();
  assert.equal(await personal.locator(".recent-room .doc-icon").count(), 5);
  assert.deepEqual(
    await personal.locator(".recent-room .doc-icon").allTextContents(),
    ["📄", "📄", "📄", "📄", "📄"],
  );

  // The same emoji slot is rendered for collaboration documents.
  const collab = page.locator("#docs .collab-zone");
  const sharedSource = byTitle["Root note"];
  const sharedRow = personal.locator(
    `.recent-room[data-room="${sharedSource.id}"]`,
  );
  await sharedRow.hover();
  await sharedRow.getByTitle("文档操作", { exact: true }).click();
  await page.getByTitle("分享到协作区", { exact: true }).click();
  await collab.locator(`.recent-room[data-room="${sharedSource.id}"]`).waitFor();
  await collab.locator(".recent-room .doc-icon").first().waitFor();
  space = (await state()).spaces.find((s) => s.owner);
  const collabDoc = space.docs.find((doc) => doc.id === sharedSource.id);
  assert.equal(collabDoc.zone, "collab");
  assert.equal(await collab.locator(`.recent-room[data-room="${collabDoc.id}"] .doc-icon`).textContent(), collabDoc.emoji);
  for (const doc of space.docs) assert(doc.emoji && doc.zone);

  // Alt+wheel inside horizontally overflowing blocks scrolls them sideways.
  const scrollResult = await page.evaluate(() => {
    const wrapper = document.createElement("div");
    wrapper.className = "tableWrapper";
    wrapper.style.cssText = "position:fixed;left:-500px;top:0;width:100px;overflow:auto";
    const wide = document.createElement("div");
    wide.style.cssText = "width:400px;height:20px";
    wrapper.append(wide);
    document.body.append(wrapper);
    const plain = new WheelEvent("wheel", { deltaY: 72, bubbles: true, cancelable: true });
    wrapper.dispatchEvent(plain);
    const before = wrapper.scrollLeft;
    const alt = new WheelEvent("wheel", { deltaY: 42, altKey: true, bubbles: true, cancelable: true });
    wrapper.dispatchEvent(alt);
    const out = { before, after: wrapper.scrollLeft, prevented: alt.defaultPrevented };
    wrapper.remove();
    return out;
  });
  assert.deepEqual(scrollResult, { before: 0, after: 42, prevented: true });

  // The note composer's send action uses a white icon on a solid primary button.
  const sendStyle = await page.evaluate(() => {
    const box = document.createElement("section");
    box.className = "note-pop";
    box.innerHTML = '<form><input value="note"><button type="submit"></button></form>';
    document.body.append(box);
    const button = box.querySelector("button");
    const style = getComputedStyle(button);
    const out = { background: style.backgroundColor, color: style.color };
    box.remove();
    return out;
  });
  assert.equal(sendStyle.color, "rgb(255, 255, 255)");
  assert.equal(sendStyle.background, "rgb(37, 99, 235)");

  // Deleting the ancestor removes descendants and their documents, not other files.
  const courseRow = personal.locator(".folder-row").filter({ hasText: "Course" }).first();
  await courseRow.hover();
  await courseRow.getByTitle("文件夹操作", { exact: true }).click();
  await page.locator("#dropdown").getByTitle("删除文件夹", { exact: true }).click();
  await page.locator(".ink-shade:not([hidden]) .ink-modal").getByTitle("删除", { exact: true }).click();
  await page.waitForFunction(() => {
    const rows = [...document.querySelectorAll("#docs .personal-zone .folder-row")];
    return !rows.some((row) => row.textContent?.includes("Course"));
  });
  space = (await state()).spaces.find((s) => s.owner);
  assert.equal(space.personalFolders.length, 0);
  assert(!space.docs.some((doc) => ["algebra", "geometry", "reading"].includes(doc.title)));
  assert(space.docs.some((doc) => doc.title === "Root note"));
  assert(!(await personal.innerText()).includes("algebra"));
  console.log("workspace fixes browser regression passed");
} finally {
  await browser.close();
}

import { test, expect } from "vitest";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { Readable } from "node:stream";
import { accounts } from "../accounts.mjs";
import { accessControl } from "../access.mjs";

test("typed collections, all view definitions, diaries and deletion stay inside their permissions", async () => {
  const dir = mkdtempSync(tmpdir() + "/pages-collections-");
  try {
    const wss = { clients: [] };
    const acl = accessControl(dir, wss);
    const auth = accounts(dir, wss, acl, () => {});
    acl.connect(auth);
    function client() {
      const headers = { origin: "http://localhost" };
      async function post(action, body = {}) {
        const req = Readable.from([JSON.stringify({ action, ...body })]);
        req.headers = headers;
        let response;
        await auth.handle(req, {
          setHeader(k, v) {
            if (k === "Set-Cookie") headers.cookie = v.split(";")[0];
          },
          writeHead() { return this; },
          end(data) { response = JSON.parse(data); },
        });
        return response;
      }
      return { post, headers };
    }
    const owner = client(), bob = client(), stranger = client(), password = "testing account";
    const registered = await owner.post("register", { name: "Alice", email: "alice@example.org", password });
    expect(registered.error).toBeUndefined();
    const space = registered.spaces[0].id;
    const ownerId = auth.user(owner).id;
    await bob.post("register", { name: "Bob", email: "bob@example.org", password });
    const bobId = auth.user(bob).id;
    await stranger.post("register", { name: "Carol", email: "carol@example.org", password });
    const room = (n) => n.toString(16).padStart(2, "0").repeat(24);
    const doc = (n, title, name, uid, zone = "collab") => acl.create(room(n), false, space, title, name, uid, zone).id;
    const state = async (who) => who.post("state");
    const view = (st, id) => st.spaces?.find(s => s.id === space)?.collections?.find(c => c.id === id);
    const organize = (who, body) => who.post("collection", { space, ...body });
    let n = 1;
    const aliceTeam = doc(n++, "Alice 的团队文档", "Alice", ownerId);
    const bobTeam = doc(n++, "Bob 的团队文档", "Bob", bobId);
    const alicePrivate = doc(n++, "Alice 的私人文档", "Alice", ownerId, "personal");
    const bobPrivate = doc(n++, "Bob 的私人文档", "Bob", bobId, "personal");

    // Blank spaces start with useful typed fields, while personal collections are visible only to their creator.
    const created = await organize(owner, { op: "create", zone: "personal", title: "个人项目", template: "blank" });
    expect(created.error).toBeUndefined();
    const personalId = created.createdCollection;
    let ownerState = await state(owner), bobState = await state(bob);
    let personal = view(ownerState, personalId);
    expect(personal).toMatchObject({ zone: "personal", createdBy: ownerId, template: "blank", canEdit: true, canManage: true });
    expect(personal.fields.map(f => [f.title, f.type, f.role])).toEqual([
      ["状态", "select", undefined], ["日期", "date", "primaryDate"],
    ]);
    expect(personal.fields[0].options.map(o => [o.label, o.color])).toEqual([
      ["未开始", "gray"], ["进行中", "blue"], ["已完成", "green"],
    ]);
    expect(personal.views).toHaveLength(1);
    expect(personal.views[0].type).toBe("table");
    expect(view(bobState, personalId)).toBeUndefined();
    expect(view(await state(stranger), personalId)).toBeUndefined();
    expect((await organize(bob, { op: "value", id: personalId, doc: alicePrivate, values: {} })).error).toBeTruthy();

    // Joining a workspace exposes shared collections, never another member's personal collections.
    expect((await owner.post("member", { space, name: "Bob", edit: true })).error).toBeUndefined();
    const shared = (await organize(owner, { op: "create", zone: "collab", title: "团队进度", template: "blank" })).createdCollection;
    expect(view((await state(bob)), shared)).toMatchObject({ zone: "collab", canEdit: true, canManage: false });
    expect(view((await state(stranger)), shared)).toBeUndefined();
    expect((await organize(bob, { op: "create", zone: "collab", title: "Bob 的团队视图" })).error).toBeUndefined();

    // Every property type is validated and persisted. View definitions accept all six layout types.
    ownerState = await state(owner);
    personal = view(ownerState, personalId);
    const statusId = personal.fields[0].id, dateId = personal.fields[1].id;
    const added = [
      ...personal.fields,
      { id: "notes", title: "备注", type: "text" },
      { id: "hours", title: "工时", type: "number" },
      { id: "rating1", title: "评分", type: "rating", max: 5 },
      { id: "site", title: "链接", type: "url" },
      { id: "owner1", title: "负责人", type: "person" },
      { id: "labels", title: "标签", type: "multi", options: [{ id: "red", label: "重要", color: "red" }, { id: "blue", label: "跟进", color: "blue" }] },
      { id: "done", title: "已发布", type: "checkbox" },
    ];
    expect((await organize(owner, { op: "fields", id: personalId, fields: added })).error).toBeUndefined();
    expect((await organize(owner, { op: "add", id: personalId, doc: alicePrivate, values: { [statusId]: personal.fields[0].options[1].id, [dateId]: "2027-01-08", rating1: 4, site: "https://example.com/docs", owner1: ownerId, labels: ["red"], done: true, notes: "本周关键事项", hours: 12.5 } })).error).toBeUndefined();
    const bad = [
      [{ rating1: 6 }, "评分超出范围"],
      [{ rating1: 0 }, "评分超出范围"],
      [{ site: "javascript:alert(1)" }, "请输入完整的 HTTP 或 HTTPS 网址"],
      [{ owner1: "not-a-member" }, "人员必须是当前空间成员"],
      [{ labels: ["missing"] }, "选项不存在"],
      [{ [dateId]: "2027-02-30" }, "请输入有效日期"],
    ];
    for (const [values, message] of bad) expect((await organize(owner, { op: "value", id: personalId, doc: alicePrivate, values })).error).toBe(message);
    personal = view(await state(owner), personalId);
    expect(personal.items).toHaveLength(1);
    expect(personal.items[0].values).toMatchObject({ rating1: 4, site: "https://example.com/docs", owner1: ownerId, labels: ["red"], done: true, notes: "本周关键事项", hours: 12.5 });
    const viewTypes = ["table", "board", "gallery", "calendar", "timeline", "diary"];
    const savedViews = viewTypes.map((type, i) => ({ id: `view${i}`, name: `视图 ${i + 1}`, type, groupBy: type === "board" ? statusId : undefined, dateField: dateId, filters: [{ field: "rating1", op: "gt", value: "2" }], sorts: [{ field: "rating1", dir: "desc" }] }));
    expect((await organize(owner, { op: "views", id: personalId, views: savedViews, defaultViewId: "view1" })).error).toBeUndefined();
    personal = view(await state(owner), personalId);
    expect(personal.views.map(v => v.type)).toEqual(viewTypes);
    expect(personal.defaultViewId).toBe("view1");
    expect(personal.views.find(v => v.type === "board").groupBy).toBe(statusId);
    expect(personal.views.find(v => v.type === "table").filters).toEqual(savedViews[0].filters);

    // A collaborator can edit an ordinary collection, but never its schema or someone else's private document.
    expect((await organize(bob, { op: "add", id: shared, doc: bobTeam, values: {} })).error).toBeUndefined();
    expect((await organize(bob, { op: "add", id: shared, doc: alicePrivate, values: {} })).error).toBeTruthy();
    expect((await organize(bob, { op: "fields", id: shared, fields: [] })).error).toBeTruthy();
    expect((await organize(bob, { op: "title", id: personalId, title: "篡改" })).error).toBeTruthy();

    // Personal diaries are private. Personal writers get one entry per day and may reuse it, but not duplicate it.
    const personalDiary = (await organize(owner, { op: "create", zone: "personal", title: "我的日记", template: "diary" })).createdCollection;
    let pd = view(await state(owner), personalDiary);
    expect(pd).toMatchObject({ template: "diary", zone: "personal", emoji: "📔" });
    expect(pd.fields).toHaveLength(1);
    expect(pd.fields[0]).toMatchObject({ type: "date", role: "diaryDate" });
    expect(pd.views.map(v => v.type)).toEqual(["diary"]);
    expect(view(await state(bob), personalDiary)).toBeUndefined();
    const diaryDate = pd.fields[0].id, dp1 = doc(n++, "1月2日私密日记", "Alice", ownerId, "personal"), dp2 = doc(n++, "重复日记", "Alice", ownerId, "personal");
    expect((await organize(owner, { op: "add", id: personalDiary, doc: dp1, values: { [diaryDate]: "2027-01-02" } })).error).toBeUndefined();
    expect((await organize(owner, { op: "add", id: personalDiary, doc: dp2, values: { [diaryDate]: "2027-01-02" } })).error).toBe("当天已有日记，请直接打开已有日记");
    expect((await organize(owner, { op: "add", id: personalDiary, doc: dp2, values: { [diaryDate]: "2027-01-03" } })).error).toBeUndefined();
    expect((await organize(owner, { op: "fields", id: personalDiary, fields: [{ id: diaryDate, title: "日期", type: "text" }] })).error).toBeTruthy();

    // Shared diaries allow each member one entry per day; nobody can attach another member's private diary.
    const sharedDiary = (await organize(owner, { op: "create", zone: "collab", title: "团队日记", template: "diary" })).createdCollection;
    let sd = view(await state(bob), sharedDiary);
    expect(sd).toMatchObject({ template: "diary", zone: "collab", canEdit: true });
    expect(sd.fields.map(f => f.role)).toEqual(["diaryDate"]);
    const dateField = sd.fields[0].id, da1 = doc(n++, "Alice 1月2日", "Alice", ownerId), db1 = doc(n++, "Bob 1月2日", "Bob", bobId), da2 = doc(n++, "Alice 1月3日", "Alice", ownerId);
    expect((await organize(owner, { op: "add", id: sharedDiary, doc: da1, values: { [dateField]: "2027-01-02" } })).error).toBeUndefined();
    expect((await organize(bob, { op: "add", id: sharedDiary, doc: db1, values: { [dateField]: "2027-01-02" } })).error).toBeUndefined();
    expect((await organize(owner, { op: "add", id: sharedDiary, doc: da2, values: { [dateField]: "2027-01-02" } })).error).toBe("当天已有日记，请直接打开已有日记");
    expect((await organize(owner, { op: "add", id: sharedDiary, doc: da2, values: { [dateField]: "2027-01-03" } })).error).toBeUndefined();
    expect((await organize(bob, { op: "add", id: sharedDiary, doc: dp2, values: { [dateField]: "2027-01-04" } })).error).toBeTruthy();
    sd = view(await state(owner), sharedDiary);
    expect(sd.items.map(i => [i.doc, i.createdBy, i.values[dateField]]).sort((a, b) => a[0].localeCompare(b[0]))).toEqual([[da1, ownerId, "2027-01-02"], [db1, bobId, "2027-01-02"], [da2, ownerId, "2027-01-03"]]);
    expect(view(await state(bob), sharedDiary).items).toHaveLength(3);

    // Downgrading to viewer preserves reading, filters, and diary history, while refusing every mutation.
    await owner.post("member", { space, name: "Bob", edit: false });
    const beforeDenied = await state(owner);
    for (const [op, extra] of [["value", { id: sharedDiary, doc: db1, values: { [dateField]: "2027-01-05" } }], ["add", { id: shared, doc: bobPrivate, values: {} }], ["detach", { id: sharedDiary, doc: da1 }], ["views", { id: sharedDiary, views: savedViews, defaultViewId: "view0" }], ["delete", { id: sharedDiary, mode: "keep" }]]) {
      const response = await organize(bob, { op, ...extra });
      expect(response.error).toBeTruthy();
    }
    bobState = await state(bob);
    expect(view(bobState, sharedDiary)).toMatchObject({ canEdit: false, canManage: false });
    expect(view(bobState, sharedDiary).items).toHaveLength(3);
    expect(view(await state(owner), sharedDiary).items).toHaveLength(3);
    expect(beforeDenied.spaces.find(s => s.id === space).collections.find(c => c.id === sharedDiary).items).toHaveLength(3);

    // Deleting a collection defaults to keeping every document in its original zone.
    let beforeDelete = await state(owner);
    expect(beforeDelete.spaces.find(s => s.id === space).docs.some(d => d.id === alicePrivate)).toBe(true);
    expect((await organize(owner, { op: "delete", id: personalId, mode: "keep" })).error).toBeUndefined();
    ownerState = await state(owner);
    expect(ownerState.spaces.find(s => s.id === space).collections.some(c => c.id === personalId)).toBe(false);
    expect(ownerState.spaces.find(s => s.id === space).docs.find(d => d.id === alicePrivate)).toBeTruthy();

    // A creator who is not the workspace owner cannot purge another member's shared document with a collection.
    const bobCollection = Object.values((await state(bob)).spaces.find(s => s.id === space).collections).find(c => c.zone === "collab" && c.createdBy === bobId);
    const alicePending = doc(n++, "Alice 的待归档文档", "Alice", ownerId);
    const bobPending = doc(n++, "Bob 的待归档文档", "Bob", bobId);
    await owner.post("member", { space, name: "Bob", edit: true });
    expect((await organize(bob, { op: "add", id: bobCollection.id, doc: bobPending, values: {} })).error).toBeUndefined();
    expect((await organize(bob, { op: "add", id: bobCollection.id, doc: alicePending, values: {} })).error).toBeUndefined();
    const deniedPurge = await organize(bob, { op: "delete", id: bobCollection.id, mode: "purge" });
    expect(deniedPurge.error).toContain("只有空间所有者");
    expect((await state(owner)).spaces.find(s => s.id === space).docs.some(d => d.id === alicePending)).toBe(true);
    expect((await state(owner)).spaces.find(s => s.id === space).docs.some(d => d.id === bobPending)).toBe(true);
    expect((await state(owner)).spaces.find(s => s.id === space).collections.some(c => c.id === bobCollection.id)).toBe(true);

    // The workspace owner can explicitly purge a collection created by another member, including its documents.
    expect((await organize(owner, { op: "delete", id: bobCollection.id, mode: "purge" })).error).toBeUndefined();
    ownerState = await state(owner);
    const leftDocs = ownerState.spaces.find(s => s.id === space).docs.map(d => d.id);
    expect(leftDocs).not.toContain(alicePending);
    expect(leftDocs).not.toContain(bobPending);
    expect(leftDocs).toContain(aliceTeam);
    expect(leftDocs).toContain(bobTeam);
    expect(leftDocs).toContain(alicePrivate);
    expect((await state(bob)).spaces.find(s => s.id === space).docs.map(d => d.id)).toContain(bobPrivate);
    expect(ownerState.spaces.find(s => s.id === space).collections.some(c => c.id === bobCollection.id)).toBe(false);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

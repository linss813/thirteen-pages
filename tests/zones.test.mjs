import { test, expect } from "vitest";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { Readable } from "node:stream";
import { accounts } from "../accounts.mjs";
import { accessControl } from "../access.mjs";

test("personal documents stay private until shared to the workspace collaboration zone", async () => {
  const dir = mkdtempSync(tmpdir() + "/pages-zones-");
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
          writeHead() {
            return this;
          },
          end(data) {
            response = JSON.parse(data);
          },
        });
        return response;
      }
      return { post, headers };
    }
    const owner = client();
    const bob = client();
    const guest = { headers: {} };
    const password = "testing account";
    const registered = await owner.post("register", {
      name: "Alice",
      email: "alice@example.org",
      password,
    });
    expect(registered.error).toBeUndefined();
    const space = registered.spaces[0].id;
    const ownerId = auth.user(owner).id;
    await bob.post("register", {
      name: "Bob",
      email: "bob@example.org",
      password,
    });
    const bobId = auth.user(bob).id;

    const collab = acl.create(
      "1".repeat(48),
      false,
      space,
      "团队计划",
      "Alice",
      ownerId,
      "collab",
    ).id;
    const priv = acl.create(
      "2".repeat(48),
      false,
      space,
      "Alice 的私人草稿",
      "Alice",
      ownerId,
    ).id;
    // Older workspace rooms have no creator or visibility: keep them shared.
    const legacy = acl.create(
      "3".repeat(48),
      false,
      space,
      "历史共享文档",
      "Alice",
    ).id;

    const spaceView = (state) => state.spaces.find((s) => s.id === space);
    const titles = (state) =>
      spaceView(state).docs.map((d) => d.title).sort();

    expect((await bob.post("state")).spaces.some((s) => s.id === space)).toBe(
      false,
    );
    const ownerBefore = await owner.post("state");
    expect(titles(ownerBefore)).toEqual([
      "Alice 的私人草稿",
      "历史共享文档",
      "团队计划",
    ]);
    expect(
      spaceView(ownerBefore).docs.find((d) => d.id === priv),
    ).toMatchObject({ zone: "personal", mine: true });
    expect(
      spaceView(ownerBefore).docs.find((d) => d.id === collab),
    ).toMatchObject({ zone: "collab", mine: true });
    expect(
      spaceView(ownerBefore).docs.find((d) => d.id === legacy),
    ).toMatchObject({ zone: "collab", mine: false });
    expect(acl.resolve(priv, owner)).toMatchObject({
      role: "owner",
      manage: true,
      owner: true,
      visibility: "personal",
    });
    expect(acl.resolve(priv, bob)).toBeUndefined();
    expect(acl.resolve(collab, bob)).toBeUndefined();

    expect((await owner.post("member", { space, name: "Bob", edit: true })).error)
      .toBeUndefined();
    let bobState = await bob.post("state");
    expect(titles(bobState)).toEqual(["历史共享文档", "团队计划"]);
    expect(
      spaceView(bobState).docs.every(
        (d) => d.zone === "collab" && d.mine === false,
      ),
    ).toBe(true);
    expect(acl.resolve(priv, bob)).toBeUndefined();
    expect(acl.resolve(collab, bob)).toMatchObject({
      role: "editor",
      manage: false,
      owner: false,
      visibility: "collab",
      exportable: true,
    });
    expect(acl.resolve(legacy, bob)).toMatchObject({
      role: "editor",
      manage: false,
      visibility: "collab",
    });

    // Each member can keep their own private notes inside the same workspace.
    const bobPrivate = acl.create(
      "4".repeat(48),
      false,
      space,
      "Bob 的私人草稿",
      "Bob",
      bobId,
    ).id;
    bobState = await bob.post("state");
    expect(titles(bobState)).toEqual([
      "Bob 的私人草稿",
      "历史共享文档",
      "团队计划",
    ]);
    expect(
      spaceView(bobState).docs.find((d) => d.id === bobPrivate),
    ).toMatchObject({ zone: "personal", mine: true });
    expect(titles(await owner.post("state"))).not.toContain("Bob 的私人草稿");
    expect(acl.resolve(bobPrivate, owner)).toBeUndefined();
    expect(acl.resolve(bobPrivate, bob)).toMatchObject({
      role: "owner",
      manage: true,
      owner: true,
      visibility: "personal",
    });

    // An explicit invite works for a private document without exposing it to
    // workspace members who did not receive that invite.
    const invite = "a".repeat(48);
    acl.records[priv].links[invite] = {
      role: "viewer",
      label: "受邀访客",
      login: false,
    };
    acl.save();
    expect(acl.resolve(invite, guest)).toMatchObject({
      role: "viewer",
      manage: false,
      visibility: "personal",
      exportable: true,
    });
    expect(acl.resolve(priv, bob)).toBeUndefined();

    // Members cannot organize, favorite, or delete another member's private doc.
    const bobPersonalFolder = (await bob.post("folder", {
      space,
      zone: "personal",
      name: "Bob 的私人文件夹",
    })).spaces.find((s) => s.id === space).personalFolders[0].id;
    expect(
      (await bob.post("favorite", { space, doc: priv, enabled: true })).error,
    ).toBeTruthy();
    expect(
      (
        await bob.post("move", {
          space,
          doc: priv,
          folder: bobPersonalFolder,
        })
      ).error,
    ).toBeTruthy();
    expect((await bob.post("deleteDoc", { space, doc: priv })).error).toBeTruthy();
    expect(
      (await bob.post("zone", { space, doc: collab, zone: "personal" })).error,
    ).toBeTruthy();
    expect(titles(await bob.post("state"))).not.toContain("Alice 的私人草稿");
    expect(titles(await owner.post("state"))).toContain("Alice 的私人草稿");

    // Collaboration folders live on the workspace and are shared by all members.
    const collabFolder = (await bob.post("folder", {
      space,
      name: "协作文件夹",
    })).spaces.find((s) => s.id === space).folders[0].id;
    await bob.post("move", { space, doc: collab, folder: collabFolder });
    bobState = await bob.post("state");
    expect(
      spaceView(bobState).docs.find((d) => d.id === collab).folderId,
    ).toBe(collabFolder);
    expect(
      spaceView(await owner.post("state")).docs.find((d) => d.id === collab)
        .folderId,
    ).toBe(collabFolder);

    // Personal folders live only in the owner's layout.
    const aliceFolder = (await owner.post("folder", {
      space,
      zone: "personal",
      name: "Alice 的私人文件夹",
    })).spaces.find((s) => s.id === space).personalFolders[0].id;
    await owner.post("move", { space, doc: priv, folder: aliceFolder });
    expect(
      spaceView(await owner.post("state")).docs.find((d) => d.id === priv)
        .folderId,
    ).toBe(aliceFolder);
    expect(
      spaceView(bobState).personalFolders.map((f) => f.title),
    ).toEqual(["Bob 的私人文件夹"]);

    // Sharing promotes the document into the collaboration zone for everyone.
    let ownerState = await owner.post("zone", {
      space,
      doc: priv,
      zone: "collab",
    });
    expect(spaceView(ownerState).docs.find((d) => d.id === priv)).toMatchObject({
      zone: "collab",
      mine: true,
    });
    bobState = await bob.post("state");
    expect(spaceView(bobState).docs.find((d) => d.id === priv)).toMatchObject({
      zone: "collab",
      mine: false,
    });
    expect(acl.resolve(priv, bob)).toMatchObject({
      role: "editor",
      visibility: "collab",
    });
    expect(
      (await bob.post("favorite", { space, doc: priv, enabled: true })).spaces
        .find((s) => s.id === space)
        .docs.find((d) => d.id === priv).favorite,
    ).toBe(true);

    // Moving it back withdraws workspace access, but keeps the explicit invite.
    ownerState = await owner.post("zone", {
      space,
      doc: priv,
      zone: "personal",
    });
    expect(spaceView(ownerState).docs.find((d) => d.id === priv)).toMatchObject({
      zone: "personal",
      mine: true,
    });
    bobState = await bob.post("state");
    expect(bobState.spaces.some((s) => s.id === space)).toBe(true);
    expect(titles(bobState)).not.toContain("Alice 的私人草稿");
    expect(acl.resolve(priv, bob)).toBeUndefined();
    expect(acl.resolve(invite, guest)).toMatchObject({
      role: "viewer",
      visibility: "personal",
    });

    // Even a workspace manager cannot read another member's private document.
    await owner.post("member", { space, name: "Bob", edit: true, manage: true });
    expect(
      (await bob.post("favorite", { space, doc: priv, enabled: true })).error,
    ).toBeTruthy();
    expect((await bob.post("deleteDoc", { space, doc: priv })).error).toBeTruthy();
    expect(
      (await bob.post("zone", { space, doc: priv, zone: "collab" })).error,
    ).toBeTruthy();
    expect(acl.resolve(priv, bob)).toBeUndefined();
    expect(acl.resolve(bobPrivate, owner)).toBeUndefined();

    // Creating a document never bypasses the creator's current workspace rights.
    await owner.post("member", { space, name: "Bob", edit: true, manage: false });
    const bobCollab = acl.create(
      "5".repeat(48),
      false,
      space,
      "Bob 的协作草稿",
      "Bob",
      bobId,
      "collab",
    ).id;
    expect(acl.resolve(bobCollab, bob)).toMatchObject({
      role: "editor",
      manage: false,
      owner: true,
      visibility: "collab",
    });
    await owner.post("member", { space, name: "Bob", edit: false });
    expect(acl.resolve(bobCollab, bob)).toMatchObject({
      role: "viewer",
      manage: false,
      owner: true,
    });
    expect(acl.resolve(bobPrivate, bob)).toMatchObject({ role: "viewer" });
    expect(
      (await bob.post("deleteDoc", { space, doc: bobCollab })).error,
    ).toBeTruthy();
    expect(
      (await bob.post("zone", { space, doc: bobCollab, zone: "personal" }))
        .error,
    ).toBeTruthy();
    await owner.post("member", { space, name: "Bob", edit: true });
    expect(acl.resolve(bobCollab, bob)).toMatchObject({
      role: "editor",
      manage: false,
    });

    // Deleting the private document revokes both owner and invite access.
    ownerState = await owner.post("deleteDoc", { space, doc: priv });
    expect(titles(ownerState)).not.toContain("Alice 的私人草稿");
    expect(acl.resolve(priv, owner)).toBeUndefined();
    expect(acl.resolve(invite, guest)).toBeUndefined();
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

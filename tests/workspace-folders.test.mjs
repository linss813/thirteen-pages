import { test, expect } from "vitest";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { Readable } from "node:stream";
import { accounts } from "../accounts.mjs";
import { accessControl } from "../access.mjs";

test("nested personal/collaboration folders, emoji metadata and recursive deletion", async () => {
  const dir = mkdtempSync(tmpdir() + "/pages-folders-");
  try {
    const wss = { clients: [] };
    const acl = accessControl(dir, wss);
    const out = [];
    const auth = accounts(dir, wss, acl, (msg) => out.push(msg));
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
    const other = client();
    const password = "folder tests";
    const registered = await owner.post("register", {
      name: "Alice",
      email: "folders-alice@example.org",
      password,
    });
    const space = registered.spaces[0].id;
    await other.post("register", {
      name: "Bob",
      email: "folders-bob@example.org",
      password,
    });
    const ownerId = auth.user(owner).id;
    await owner.post("member", { space, name: "Bob", edit: true });
    const ids = (c) =>
      c.toString(16).padStart(48, "a");
    const personal1 = ids(1);
    const personal2 = ids(2);
    const collab1 = ids(3);
    const collab2 = ids(4);
    acl.create(personal1, false, space, "Private notes", "local-creator", ownerId, "personal");
    acl.create(personal2, false, space, "Private draft", "local-creator", ownerId, "personal");
    acl.create(collab1, false, space, "Team plan", "local-creator", ownerId, "collab");
    acl.create(collab2, false, space, "Team minutes", "local-creator", ownerId, "collab");
    acl.records[personal1].emoji = "📘";
    acl.records[collab1].emoji = "🧩";
    acl.save();

    const personalRoot = await owner.post("folder", {
      space,
      name: "课程",
      zone: "personal",
    });
    const personalA = personalRoot.createdFolder;
    const personalB = (
      await owner.post("folder", {
        space,
        name: "第一周",
        zone: "personal",
        parent: personalA,
      })
    ).createdFolder;
    await owner.post("move", { space, doc: personal1, folder: personalB });
    await owner.post("move", { space, doc: personal2, folder: personalA });
    const collabA = (
      await owner.post("folder", { space, name: "项目", zone: "collab" })
    ).createdFolder;
    const collabB = (
      await owner.post("folder", {
        space,
        name: "会议",
        zone: "collab",
        parent: collabA,
      })
    ).createdFolder;
    await owner.post("move", { space, doc: collab1, folder: collabB });

    const alice = (await owner.post("state")).spaces[0];
    expect(alice.personalFolders.find((f) => f.id === personalB)?.parentId).toBe(personalA);
    expect(alice.docs.map((d) => [d.id, d.emoji, d.folderId])).toEqual([
      [personal1, "📘", personalB],
      [personal2, "📄", personalA],
      [collab1, "🧩", collabB],
      [collab2, "📄", undefined],
    ]);
    const bob = (await other.post("state")).spaces.find((s) => s.id === space);
    expect(bob.docs.some((d) => d.id === personal1)).toBe(false);
    expect(bob.docs.find((d) => d.id === collab1)?.emoji).toBe("🧩");

    // An editor cannot wipe another creator's collaboration documents
    // by recursively deleting an ancestor folder.
    const denied = await other.post("folder", {
      space,
      zone: "collab",
      folder: collabA,
      remove: true,
    });
    expect(denied.error).toBeTruthy();
    expect(acl.resolve(collab1, owner)).toBeTruthy();
    expect(acl.resolve(personal1, owner)).toBeTruthy();

    const removedCollab = await owner.post("folder", {
      space,
      zone: "collab",
      folder: collabA,
      remove: true,
    });
    expect(removedCollab.error).toBeUndefined();
    expect(removedCollab.spaces[0].folders.map((f) => f.id)).toEqual([]);
    expect(removedCollab.spaces[0].docs.map((d) => d.id)).not.toContain(collab1);
    expect(removedCollab.spaces[0].docs.map((d) => d.id)).toContain(collab2);
    expect(acl.resolve(collab1, owner)).toBeUndefined();
    expect(acl.resolve(collab2, owner)).toBeTruthy();

    const removedPersonal = await owner.post("folder", {
      space,
      zone: "personal",
      folder: personalA,
      remove: true,
    });
    expect(removedPersonal.spaces[0].personalFolders.map((f) => f.id)).toEqual([]);
    expect(removedPersonal.spaces[0].docs.map((d) => d.id)).not.toContain(personal1);
    expect(removedPersonal.spaces[0].docs.map((d) => d.id)).not.toContain(personal2);
    expect(acl.resolve(personal1, owner)).toBeUndefined();
    expect(acl.resolve(personal2, owner)).toBeUndefined();
    expect(acl.resolve(collab2, owner)).toBeTruthy();
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

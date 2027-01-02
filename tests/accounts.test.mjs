import { test, expect } from "vitest";
import { mkdtempSync, rmSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { Readable } from "node:stream";
import { accounts } from "../accounts.mjs";
import { accessControl } from "../access.mjs";
test("membership, link scope, sender fallback, recovery and reset", async () => {
  const dir = mkdtempSync(tmpdir() + "/pages-");
  try {
    const wss = { clients: [] },
      acl = accessControl(dir, wss),
      out = [];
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
    const owner = client(),
      other = client(),
      guest = client(),
      password = "testing account";
    const {
      spaces: [{ id: space }],
    } = await owner.post("register", {
      name: "Alice",
      email: "alice@example.org",
      password,
    });
    await other.post("register", {
      name: "Bob",
      email: "bob@example.org",
      password,
    });
    let { id } = acl.create("a".repeat(48), false, space, "Demo");
    expect(Object.keys(acl.records[id].links)).toHaveLength(0);
    expect(
      (await other.post("folder", { space, name: "Not allowed" })).error,
    ).toBeTruthy();
    const folder = (await owner.post("folder", { space, name: "Notes" }))
      .spaces[0].folders[0].id;
    expect(
      (await owner.post("move", { space, folder, doc: id })).spaces[0].docs[0]
        .folderId,
    ).toBe(folder);
    expect(
      (await owner.post("favorite", { space, doc: id, enabled: true }))
        .spaces[0].docs[0].favorite,
    ).toBe(true);
    expect(
      (await owner.post("folder", { space, folder, remove: true })).spaces[0]
        .docs,
    ).toHaveLength(0);
    expect(acl.resolve(id, owner)).toBeUndefined();
    expect(acl.resolve(id, other)).toBeUndefined();
    id = acl.create("a".repeat(48), false, space, "Demo").id;
    const edit = "b".repeat(48);
    acl.records[id].links[edit] = { role: "editor" };
    expect(acl.resolve(edit, guest)).toBeUndefined();
    const local = acl.create(
      "c".repeat(48),
      false,
      undefined,
      "Local",
      "d".repeat(48),
    );
    expect(acl.resolve(local.edit, guest).role).toBe("editor");
    expect(acl.resolve(local.id, guest)).toBeUndefined();
    expect(acl.resolve(edit, other).role).toBe("editor");
    expect(acl.resolve(id, other)).toBeUndefined();
    expect(
      (await other.post("member", { space, name: "Bob", manage: true })).error,
    ).toBeTruthy();
    await owner.post("member", { space, name: "Bob", manage: true });
    expect(acl.resolve(edit, other)).toMatchObject({
      role: "viewer",
      manage: true,
    });
    expect((await other.post("state")).spaces[1].docs[0].title).toBe("Demo");
    const smtp = {
      host: "smtp.example.org",
      port: 465,
      name: "sender",
      password,
      email: "global@example.org",
      global: true,
    };
    expect((await other.post("mail", smtp)).error).toBeTruthy();
    await owner.post("mail", {
      ...smtp,
      admin: readFileSync(dir + "/admin.token", "utf8"),
    });
    const data = { room: edit, email: "bob@example.org" };
    expect(
      (await guest.post("code", { ...data, email: "wrong@example.org" })).error,
    ).toBeTruthy();
    await guest.post("code", data);
    expect(out[0].from).toBe(smtp.email);
    const code = out[0].text.match(/\d{6}/)[0];
    expect(
      (await guest.post("recover", { ...data, code: "000000" })).error,
    ).toBeTruthy();
    await guest.post("recover", { ...data, code });
    expect(acl.resolve(edit, guest).manage).toBe(true);
    expect(auth.user(guest)).toBeUndefined();
    expect((await guest.post("recover", { ...data, code })).error).toBeTruthy();
    await owner.post("member", { space, name: "Bob", edit: true });
    expect(acl.resolve(edit, guest)).toBeUndefined();
    expect(acl.resolve(id, other).role).toBe("editor");
    // One global sender; a space owner cannot override it per space.
    expect(
      (
        await owner.post("mail", {
          ...smtp,
          global: false,
          space,
          email: "space@example.org",
        })
      ).error,
    ).toBeTruthy();
    await guest.post("forgot", { email: "alice@example.org" });
    expect(out[1].to).toBe("alice@example.org");
    expect(out[1].from).toBe("global@example.org");
    const reset = {
      password: "new test password",
      token: out[1].text.split("#reset=")[1],
    };
    expect((await guest.post("reset", reset)).name).toBe("Alice");
    expect(auth.user(owner)).toBeUndefined();
    expect((await guest.post("reset", reset)).error).toBeTruthy();
    expect(
      (await owner.post("login", { name: "Alice", password })).error,
    ).toBeTruthy();
    expect(
      (
        await owner.post("login", {
          name: "alice@example.org",
          password: reset.password,
        })
      ).name,
    ).toBe("Alice");
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

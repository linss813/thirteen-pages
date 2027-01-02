import { test, expect } from "vitest";
import {
  mkdtempSync,
  mkdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { Readable } from "node:stream";
import { accounts } from "../accounts.mjs";
import { accessControl } from "../access.mjs";

test("system, global and space mailboxes are independent and inherit safely", async () => {
  const root = mkdtempSync(tmpdir() + "/pages-mail-scopes-");
  const dir = root + "/data";
  mkdirSync(dir);
  let clock = 1_800_000_000_000;
  const out = [];
  try {
    const wss = { clients: [] },
      acl = accessControl(dir, wss),
      auth = accounts(dir, wss, acl, (message) => out.push(message), () => clock);
    acl.connect(auth);
    function client() {
      const headers = { origin: "http://localhost" };
      return {
        async post(action, body = {}) {
          const req = Readable.from([JSON.stringify({ action, ...body })]);
          req.headers = headers;
          let result;
          await auth.handle(req, {
            setHeader(key, value) {
              if (key === "Set-Cookie") headers.cookie = value.split(";")[0];
            },
            writeHead() {
              return this;
            },
            end(data) {
              result = JSON.parse(data);
            },
          });
          return result;
        },
      };
    }
    const owner = client(),
      bob = client(),
      password = "testing account";
    const registered = await owner.post("register", {
      name: "Alice",
      email: "alice@example.org",
      password,
    });
    const space = registered.selected;
    expect(space).toMatch(/^[a-f0-9]{64}$/);
    await bob.post("register", {
      name: "Bob",
      email: "bob@example.org",
      password,
    });
    expect(
      (
        await owner.post("member", {
          space,
          name: "Bob",
          edit: true,
          manage: true,
        })
      ).error,
    ).toBeUndefined();
    const admin = readFileSync(dir + "/admin.token", "utf8").trim();
    const system = {
      host: "smtp.system.test",
      port: 465,
      name: "security",
      password: "system-only-secret",
      email: "security@example.org",
    };
    const global = {
      host: "smtp.shared.test",
      port: 587,
      name: "updates",
      password: "global-only-secret",
      email: "updates@example.org",
    };
    const team = {
      host: "smtp.team.test",
      port: 465,
      name: "team",
      password: "space-only-secret",
      email: "team@example.org",
    };
    const read = (who, scope) =>
      who.post("mail", { scope, space, admin, read: true });

    // A global mailbox can be configured before system mail, but it never
    // authorizes account-security mail.
    expect((await owner.post("mail", { scope: "global", ...global })).error).toBe(
      "管理令牌不正确",
    );
    expect((await owner.post("mail", { scope: "global", ...global, admin })).mail)
      .toMatchObject({ scope: "global", source: "saved", inherited: false });
    let sent = await owner.post("login-code", { email: "alice@example.org" });
    expect(sent.error).toBe("尚未配置系统发件邮箱");
    sent = await owner.post("forgot", { email: "alice@example.org" });
    expect(sent.error).toBe("尚未配置系统发件邮箱");
    expect(out.length).toBe(0);
    expect((await read(owner, "system")).mail).toBeNull();

    expect((await owner.post("mail", { scope: "system", ...system, admin })).mail)
      .toMatchObject({ from: "security@example.org", scope: "system", source: "saved" });
    clock += 60_000;
    sent = await owner.post("login-code", { email: "alice@example.org" });
    expect(sent.ok).toBe(true);
    expect(out.at(-1)).toMatchObject({
      from: "security@example.org",
      to: "alice@example.org",
    });
    clock += 60_000;
    await owner.post("forgot", { email: "alice@example.org" });
    expect(out.at(-1)).toMatchObject({
      from: "security@example.org",
      to: "alice@example.org",
    });
    expect(out.at(-1).subject).toContain("重置密码");

    // Global settings and clearing them do not mutate system mail.
    expect((await read(owner, "global")).mail).toMatchObject({
      from: "updates@example.org",
      source: "saved",
    });
    let tested = await owner.post("mailTest", {
      scope: "global",
      admin,
      ...global,
      password: "",
      testEmail: "bob@example.org",
    });
    expect(tested.error).toBeUndefined();
    expect(out.at(-1)).toMatchObject({
      from: "updates@example.org",
      to: "bob@example.org",
    });
    expect((await read(owner, "system")).mail).toMatchObject({
      from: "security@example.org",
      host: "smtp.system.test",
      source: "saved",
    });
    await owner.post("mail", { scope: "global", admin, clear: true });
    expect((await read(owner, "global")).mail).toMatchObject({
      from: "security@example.org",
      source: "system",
      inherited: true,
    });
    expect((await read(owner, "system")).mail).toMatchObject({
      from: "security@example.org",
      source: "saved",
    });

    // A new space uses the global sender when explicitly configured, then
    // falls back to system mail after the global override is cleared.
    expect((await read(owner, "space")).mail).toMatchObject({
      from: "security@example.org",
      source: "system",
      inherited: true,
    });
    const { admin: _unused, space: _space, ...globalSave } = global;
    await owner.post("mail", { scope: "global", ...globalSave, admin });
    expect((await read(owner, "space")).mail).toMatchObject({
      from: "updates@example.org",
      source: "global",
      inherited: true,
    });

    // A different SMTP endpoint cannot silently reuse inherited credentials,
    // and a failed save must not replace the effective mailbox.
    sent = await owner.post("mail", {
      scope: "space",
      space,
      ...team,
      password: "",
    });
    expect(sent.error).toBe("请填写 SMTP 密码或授权码");
    expect((await read(owner, "space")).mail).toMatchObject({
      from: "updates@example.org",
      source: "global",
    });
    sent = await owner.post("mail", { scope: "space", space, ...team });
    expect(sent.error).toBeUndefined();
    expect(sent.mail).toMatchObject({
      from: "team@example.org",
      scope: "space",
      source: "saved",
      inherited: false,
    });
    expect(sent.mail).not.toHaveProperty("password");
    expect((await read(owner, "system")).mail).toMatchObject({
      from: "security@example.org",
      source: "saved",
    });
    expect((await read(owner, "global")).mail).toMatchObject({
      from: "updates@example.org",
      source: "saved",
    });
    tested = await owner.post("mailTest", {
      scope: "space",
      space,
      ...team,
      password: "",
    });
    expect(tested.error).toBeUndefined();
    expect(tested.tested).toBe("alice@example.org");
    expect(out.at(-1)).toMatchObject({
      from: "team@example.org",
      to: "alice@example.org",
    });
    expect(out.at(-1).subject).toContain("空间邮箱测试");

    // Even a space manager who is not the owner cannot inspect or change its
    // mailbox, and only the server administrator can modify global mail.
    sent = await bob.post("mail", { scope: "space", space, ...team, read: true });
    expect(sent.error).toBe("只有空间所有者可以配置空间邮箱");
    sent = await bob.post("mail", { scope: "space", space, ...team });
    expect(sent.error).toBe("只有空间所有者可以配置空间邮箱");
    sent = await bob.post("mail", {
      scope: "space",
      space,
      ...team,
      testEmail: "bob@example.org",
    });
    expect(sent.error).toBe("只有空间所有者可以配置空间邮箱");
    sent = await bob.post("mail", { scope: "global", ...global });
    expect(sent.error).toBe("管理令牌不正确");
    // Clearing a space override restores global inheritance.
    await owner.post("mail", { scope: "space", space, clear: true });
    expect((await read(owner, "space")).mail).toMatchObject({
      from: "updates@example.org",
      source: "global",
      inherited: true,
    });

    // A deployment bootstrap file is system mail only. Its credentials are
    // inherited by an explicit global override only for the same endpoint.
    const bootstrap = {
      host: "smtp.bootstrap.test",
      port: 465,
      from: "bootstrap@example.org",
      login: "bootstrap",
      password: "bootstrap-only-secret",
      requireTLS: true,
    };
    writeFileSync(root + "/temporary-smtp.json", JSON.stringify(bootstrap));
    await owner.post("mail", { scope: "system", admin, clear: true });
    await owner.post("mail", { scope: "global", admin, clear: true });
    expect((await read(owner, "system")).mail).toMatchObject({
      from: "bootstrap@example.org",
      source: "bootstrap",
      inherited: true,
    });
    expect((await read(owner, "global")).mail).toMatchObject({
      from: "bootstrap@example.org",
      source: "bootstrap",
      inherited: true,
    });
    sent = await owner.post("mail", {
      scope: "global",
      admin,
      ...global,
      password: "",
    });
    expect(sent.error).toBe("请填写 SMTP 密码或授权码");
    sent = await owner.post("mail", {
      scope: "global",
      admin,
      host: bootstrap.host,
      port: bootstrap.port,
      name: bootstrap.login,
      email: "global@example.org",
      password: "",
    });
    expect(sent.error).toBeUndefined();
    expect(sent.mail).toMatchObject({
      from: "global@example.org",
      host: "smtp.bootstrap.test",
      hasPassword: true,
      scope: "global",
      source: "saved",
    });
    clock += 60_000;
    const before = out.length;
    await owner.post("forgot", { email: "alice@example.org" });
    expect(out.length).toBe(before + 1);
    expect(out.at(-1).from).toBe("bootstrap@example.org");
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

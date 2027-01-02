import { test, expect } from "vitest";
import {
  mkdtempSync,
  mkdirSync,
  readFileSync,
  rmSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { Readable } from "node:stream";
import { accounts } from "../accounts.mjs";
import { accessControl } from "../access.mjs";

test("global mail settings, email-code login and outbound mail budgets", async () => {
  const root = mkdtempSync(tmpdir() + "/pages-mail-");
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
        headers,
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
      visitor = client(),
      password = "testing account";
    const registered = await owner.post("register", {
      name: "Alice",
      email: "alice@example.org",
      password,
    });
    expect(registered.name).toBe("Alice");
    const admin = readFileSync(dir + "/admin.token", "utf8").trim();
    const smtp = {
      host: "smtp.example.org",
      port: 465,
      name: "sender",
      password: "smtp secret",
      email: "global@example.org",
    };
    expect((await owner.post("mail", smtp)).error).toBeTruthy();
    expect(
      (await owner.post("mail", { ...smtp, admin, password: "bad port", port: 25 }))
        .error,
    ).toBeTruthy();
    expect((await owner.post("mail", { ...smtp, admin })).error).toBeFalsy();
    let settings = await owner.post("mail", { admin, read: true });
    expect(settings.mail).toEqual({
      host: "smtp.example.org",
      port: 465,
      from: "global@example.org",
      login: "sender",
      hasPassword: true,
      scope: "system",
      source: "saved",
      inherited: false,
    });
    expect(settings.mail).not.toHaveProperty("password");
    // A blank password keeps the stored credential when other fields change.
    expect(
      (await owner.post("mail", { ...smtp, admin, password: "", port: 587 }))
        .mail,
    ).toMatchObject({ port: 587, hasPassword: true });
    const tested = await owner.post("mailTest", {
      ...smtp,
      admin,
      password: "",
      testEmail: "bob@example.org",
    });
    expect(tested.error).toBeUndefined();
    expect(tested.tested).toBe("bob@example.org");
    expect(out.at(-1)).toMatchObject({
      from: "global@example.org",
      to: "bob@example.org",
    });
    expect(out.at(-1).subject).toContain("系统邮件测试");

    const mailCount = () =>
      out.filter((message) => message.subject.includes("登录验证码")).length;
    clock = 1_800_000_100_000;
    let budget = await visitor.post("login-code", {
      email: "ALICE@example.org",
    });
    expect(budget).toMatchObject({ ok: true, retryAfter: 60 });
    expect(mailCount()).toBe(1);
    expect(out.at(-1).to).toBe("alice@example.org");
    expect(out.at(-1).text).toMatch(/登录验证码 \d{6}，10 分钟内有效/);
    budget = await visitor.post("login-code", { email: "alice@example.org" });
    expect(budget.error).toBeTruthy();
    expect(budget.retryAfter).toBe(60);
    expect(mailCount()).toBe(1);
    clock += 59_999;
    expect(
      (await visitor.post("login-code", { email: "alice@example.org" }))
        .retryAfter,
    ).toBe(1);
    // Unknown addresses look the same and consume mail budget without sending.
    let unknown = await visitor.post("login-code", {
      email: "nobody@example.org",
    });
    expect(unknown).toMatchObject({ ok: true, retryAfter: 60 });
    expect(mailCount()).toBe(1);
    expect(
      (await visitor.post("login-code", { email: "nobody@example.org" })).error,
    ).toBeTruthy();

    clock = 1_800_000_160_000;
    expect(
      (await visitor.post("login-code", { email: "alice@example.org" }))
        .retryAfter,
    ).toBe(60);
    for (let i = 0; i < 2; i++) {
      clock += 60_000;
      expect(
        (await visitor.post("login-code", { email: "alice@example.org" }))
          .retryAfter,
      ).toBe(60);
    }
    clock += 60_000;
    // Fifth consecutive send: accepted now, then fifteen minutes of silence.
    budget = await visitor.post("login-code", {
      email: "alice@example.org",
    });
    expect(budget).toMatchObject({ ok: true, retryAfter: 900 });
    expect(mailCount()).toBe(5);
    budget = await visitor.post("login-code", { email: "alice@example.org" });
    expect(budget.error).toBeTruthy();
    expect(budget.retryAfter).toBe(900);
    expect(mailCount()).toBe(5);

    const lastCode = out.at(-1).text.match(/\d{6}/)[0];
    expect(
      (
        await visitor.post("email-login", {
          email: "alice@example.org",
          code: "000000",
        })
      ).error,
    ).toBeTruthy();
    const signedIn = await visitor.post("email-login", {
      email: "alice@example.org",
      code: lastCode,
    });
    expect(signedIn.error).toBeUndefined();
    expect(auth.user(visitor)?.name).toBe("Alice");
    expect(
      (await visitor.post("email-login", {
        email: "alice@example.org",
        code: lastCode,
      })).error,
    ).toBeTruthy();
    // Signing in does not clear the address's outbound-mail cooldown.
    expect(
      (await visitor.post("login-code", { email: "alice@example.org" }))
        .retryAfter,
    ).toBe(900);
    clock += 899_999;
    expect(
      (await visitor.post("login-code", { email: "alice@example.org" }))
        .retryAfter,
    ).toBe(1);
    clock += 1;
    budget = await visitor.post("login-code", { email: "alice@example.org" });
    expect(budget).toMatchObject({ ok: true, retryAfter: 60 });
    expect(mailCount()).toBe(6);
    clock += 60_000;
    budget = await visitor.post("login-code", { email: "alice@example.org" });
    expect(budget).toMatchObject({ ok: true, retryAfter: 60 });
    expect(mailCount()).toBe(7);
    // Even after proving mailbox ownership, the one-minute interval still holds.
    const newestCode = out.at(-1).text.match(/\d{6}/)[0];
    expect(
      (
        await visitor.post("email-login", {
          email: "alice@example.org",
          code: newestCode,
        })
      ).error,
    ).toBeUndefined();
    expect(
      (await visitor.post("login-code", { email: "alice@example.org" }))
        .retryAfter,
    ).toBe(60);

    // Password resets use the same saved global sender.
    clock += 60_000;
    const beforeReset = out.length;
    await visitor.post("forgot", { email: "alice@example.org" });
    expect(out.length).toBe(beforeReset + 1);
    expect(out.at(-1)).toMatchObject({
      from: "global@example.org",
      to: "alice@example.org",
    });
    expect(out.at(-1).subject).toContain("重置密码");
    expect(out.at(-1).text).toContain("#reset=");

    const cleared = await owner.post("mail", { admin, clear: true });
    expect(cleared.error).toBeUndefined();
    expect(cleared.mail).toBeNull();
    const beforeUnconfigured = out.length;
    const unavailable = await visitor.post("forgot", {
      email: "alice@example.org",
    });
    expect(unavailable.error).toBeTruthy();
    expect(out.length).toBe(beforeUnconfigured);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

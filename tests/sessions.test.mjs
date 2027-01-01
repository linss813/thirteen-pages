import { test, expect } from "vitest";
import { createHash } from "node:crypto";
import {
  mkdtempSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { Readable } from "node:stream";
import { accounts } from "../accounts.mjs";
import { accessControl } from "../access.mjs";

test("login sessions survive a restart and logout revokes the persisted token", async () => {
  const dir = mkdtempSync(tmpdir() + "/pages-sessions-");
  try {
    function boot() {
      const wss = { clients: [] };
      const acl = accessControl(dir, wss);
      const auth = accounts(dir, wss, acl, () => {});
      acl.connect(auth);
      return { auth, acl };
    }
    async function post(auth, headers, action, body = {}) {
      const req = Readable.from([JSON.stringify({ action, ...body })]);
      req.headers = headers;
      let response;
      await auth.handle(req, {
        setHeader(key, value) {
          if (key === "Set-Cookie") headers.cookie = value.split(";")[0];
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
    function request(cookie = "") {
      return {
        headers: {
          origin: "http://localhost",
          ...(cookie ? { cookie } : {}),
        },
      };
    }
    const first = boot();
    const owner = request();
    const password = "testing account";
    expect(
      (
        await post(first.auth, owner.headers, "register", {
          name: "Alice",
          email: "alice@example.org",
          password,
        })
      ).name,
    ).toBe("Alice");
    const originalCookie = owner.headers.cookie;
    const token = originalCookie.split("=")[1];
    expect(token).toMatch(/^[a-f0-9]{64}$/);
    const sessionFile = dir + "/sessions.json";
    const stored = JSON.parse(readFileSync(sessionFile, "utf8"));
    const digest = createHash("sha256").update(token).digest("hex");
    expect(Object.keys(stored.sessions)).toEqual([digest]);
    expect(readFileSync(sessionFile, "utf8")).not.toContain(token);
    expect(stored.sessions[digest].until).toBeGreaterThan(
      Date.now() + 29 * 86400000,
    );
    expect(statSync(sessionFile).mode & 0o777).toBe(0o600);

    // A new accounts instance represents a fresh server process after restart.
    const second = boot();
    expect(second.auth.user(request(originalCookie))).toMatchObject({
      name: "Alice",
    });
    expect(
      (await post(second.auth, owner.headers, "state")).spaces[0].docs,
    ).toEqual([]);
    expect(owner.headers.cookie).toBe(originalCookie);

    await post(second.auth, owner.headers, "logout");
    expect(second.auth.user(request(originalCookie))).toBeUndefined();
    expect(JSON.parse(readFileSync(sessionFile, "utf8")).sessions).toEqual({});

    const third = boot();
    expect(third.auth.user(request(originalCookie))).toBeUndefined();
    expect(
      (await post(third.auth, request(originalCookie).headers, "state")).name,
    ).toBeUndefined();

    // A later login is durable too, until its recorded expiry.
    const relogin = request();
    expect(
      (await post(third.auth, relogin.headers, "login", {
        name: "Alice",
        password,
      })).name,
    ).toBe("Alice");
    const afterLogin = JSON.parse(readFileSync(sessionFile, "utf8")).sessions;
    for (const session of Object.values(afterLogin))
      session.until = Date.now() - 1;
    writeFileSync(
      sessionFile,
      JSON.stringify({ version: 1, sessions: afterLogin }),
    );
    const fourth = boot();
    expect(fourth.auth.user(request(relogin.headers.cookie))).toBeUndefined();
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

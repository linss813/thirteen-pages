import { describe, expect, test } from "vitest";
import {
  AccountRequestError,
  accountErrorMessage,
  postAccountAction,
} from "../apps/workspace/account-request";

const json = (value: object, status = 200) =>
  new Response(JSON.stringify(value), {
    status,
    headers: { "Content-Type": "application/json" },
  });

describe("account request resilience", () => {
  test("retries an interrupted password login and succeeds", async () => {
    let calls = 0;
    const retries: number[] = [];
    const result = await postAccountAction(
      "/collab/account",
      "login",
      { name: "member", password: "secret" },
      {
        retryDelayMs: 0,
        fetcher: (async () => {
          calls++;
          if (calls < 3) throw new TypeError("Failed to fetch");
          return json({ name: "member", spaces: [] });
        }) as typeof fetch,
        onRetry: (retry) => retries.push(retry),
      },
    );
    expect(result.name).toBe("member");
    expect(calls).toBe(3);
    expect(retries).toEqual([1, 2]);
  });

  test("never replays email delivery or one-time actions", async () => {
    let calls = 0;
    const fetcher = (async () => {
      calls++;
      throw new TypeError("Failed to fetch");
    }) as typeof fetch;
    for (const action of [
      "forgot",
      "register",
      "reset",
      "email-login",
      "login-code",
      "mailTest",
    ]) {
      calls = 0;
      const failure = await postAccountAction(
        "/collab/account",
        action,
        {},
        { fetcher, retryDelayMs: 0 },
      ).catch((error) => error);
      expect(failure).toBeInstanceOf(AccountRequestError);
      expect(failure.kind).toBe("network");
      expect(calls).toBe(1);
    }
  });

  test("shows the server's business error without retrying bad credentials", async () => {
    let calls = 0;
    const failure = await postAccountAction(
      "/collab/account",
      "login",
      { name: "member", password: "wrong" },
      {
        retryDelayMs: 0,
        fetcher: (async () => {
          calls++;
          return json({ error: "账号或密码错误" }, 400);
        }) as typeof fetch,
      },
    ).catch((error) => error);
    expect(calls).toBe(1);
    expect(failure.kind).toBe("business");
    expect(failure.message).toBe("账号或密码错误");
  });

  test("retries temporary gateway responses and reports them clearly", async () => {
    let calls = 0;
    const failure = await postAccountAction(
      "/collab/account",
      "login",
      {},
      {
        retryDelayMs: 0,
        fetcher: (async () => {
          calls++;
          return new Response("<html>gateway error</html>", {
            status: 503,
            headers: { "Content-Type": "text/html" },
          });
        }) as typeof fetch,
      },
    ).catch((error) => error);
    expect(calls).toBe(3);
    expect(failure.kind).toBe("gateway");
    expect(failure.message).toBe("服务暂时不可用，请稍后重试");
  });

  test("does not expose raw HTML or an English browser exception", async () => {
    const edge = await postAccountAction(
      "/collab/account",
      "state",
      {},
      {
        retries: 0,
        fetcher: (async () =>
          new Response("", { status: 403 })) as typeof fetch,
      },
    ).catch((error) => error);
    expect(edge.kind).toBe("invalid-response");
    expect(edge.message).toBe("服务响应异常，请稍后重试");
    expect(accountErrorMessage(new TypeError("Failed to fetch"))).toBe(
      "网络连接暂时中断，请检查网络后重试",
    );
  });

  test("aborts a stalled request and reports a timeout", async () => {
    const fetcher = ((_url: string, init: RequestInit) =>
      new Promise((_resolve, reject) => {
        init.signal?.addEventListener("abort", () =>
          reject(new DOMException("Aborted", "AbortError")),
        );
      })) as typeof fetch;
    const failure = await postAccountAction(
      "/collab/account",
      "state",
      {},
      { fetcher, retries: 0, timeoutMs: 5 },
    ).catch((error) => error);
    expect(failure.kind).toBe("timeout");
    expect(failure.message).toBe("服务器响应超时，请检查网络后重试");
  });
});

export type AccountRequestErrorKind =
  | "network"
  | "timeout"
  | "gateway"
  | "invalid-response"
  | "business";

export class AccountRequestError extends Error {
  kind: AccountRequestErrorKind;
  status?: number;
  retryAfter?: number;

  constructor(
    kind: AccountRequestErrorKind,
    message: string,
    details: { status?: number; retryAfter?: number } = {},
  ) {
    super(message);
    this.name = "AccountRequestError";
    this.kind = kind;
    this.status = details.status;
    this.retryAfter = details.retryAfter;
  }
}

export type AccountRequestOptions = {
  fetcher?: typeof fetch;
  timeoutMs?: number;
  /** Number of *additional* attempts after the first one. */
  retries?: number;
  retryDelayMs?: number;
  onRetry?: (retry: number, total: number) => void;
};

const wait = (ms: number) =>
  new Promise<void>((resolve) => setTimeout(resolve, ms));

/**
 * POST an account action and turn transport failures into typed, friendly
 * errors. Only explicitly replay-safe actions retry by default: a password
 * login and a state refresh can safely be sent again, while mail delivery,
 * one-time codes, registration and password reset must never be replayed.
 */
export async function postAccountAction(
  endpoint: string,
  action: string,
  data: object = {},
  options: AccountRequestOptions = {},
): Promise<any> {
  const fetcher = options.fetcher ?? fetch.bind(globalThis);
  const defaultRetries = action === "login" ? 2 : action === "state" ? 1 : 0;
  const retries = Math.max(0, options.retries ?? defaultRetries);
  const timeoutMs =
    options.timeoutMs ??
    (action === "mail" || action === "mailTest" ? 45_000 : 12_000);
  const baseDelay = options.retryDelayMs ?? 450;
  let lastError: AccountRequestError | undefined;

  for (let attempt = 0; attempt <= retries; attempt++) {
    const controller = new AbortController();
    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, timeoutMs);
    try {
      const response = await fetcher(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action, ...data }),
        signal: controller.signal,
      });
      const raw = await response.text();
      clearTimeout(timer);
      const gateway = [502, 503, 504].includes(response.status);
      if (!response.ok && gateway)
        throw new AccountRequestError(
          "gateway",
          "服务暂时不可用，请稍后重试",
          { status: response.status },
        );
      if (!response.ok && !raw)
        throw new AccountRequestError(
          "invalid-response",
          "服务响应异常，请稍后重试",
          { status: response.status },
        );
      let result: any;
      try {
        result = raw ? JSON.parse(raw) : {};
      } catch {
        throw new AccountRequestError(
          "invalid-response",
          "服务响应异常，请稍后重试",
          { status: response.status },
        );
      }
      if (!response.ok) {
        throw new AccountRequestError(
          "business",
          typeof result?.error === "string"
            ? result.error
            : "请求未成功，请稍后重试",
          {
            status: response.status,
            retryAfter:
              typeof result?.retryAfter === "number"
                ? result.retryAfter
                : undefined,
          },
        );
      }
      return result;
    } catch (caught) {
      clearTimeout(timer);
      const error =
        caught instanceof AccountRequestError
          ? caught
          : new AccountRequestError(
              timedOut ? "timeout" : "network",
              timedOut
                ? "服务器响应超时，请检查网络后重试"
                : "网络连接暂时中断，请检查网络后重试",
            );
      lastError = error;
      const retryable = error.kind === "network" || error.kind === "timeout" || error.kind === "gateway";
      if (!retryable || attempt >= retries) throw error;
      options.onRetry?.(attempt + 1, retries);
      await wait(baseDelay * Math.pow(2, attempt));
    }
  }
  throw (
    lastError ??
    new AccountRequestError("network", "网络连接暂时中断，请检查网络后重试")
  );
}

export function accountErrorMessage(error: unknown): string {
  if (error instanceof AccountRequestError) return error.message;
  if (error instanceof TypeError)
    return "网络连接暂时中断，请检查网络后重试";
  return error instanceof Error ? error.message : String(error);
}

// Only an explicit private interface can opt in to plaintext LAN access.
export function deployment(env) {
  const port = Number(env.PORT || 18141);
  const lan = env.INK_LAN_URL && new URL(env.INK_LAN_URL);
  const web = env.INK_PUBLIC_URL && new URL(env.INK_PUBLIC_URL);
  if (
    lan &&
    (lan.origin !== env.INK_LAN_URL ||
      lan.protocol !== "http:" ||
      !/^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)\d+(\.\d+){1,2}$/.test(
        lan.hostname,
      ) ||
      !/^\d+(\.\d+){3}$/.test(lan.hostname) ||
      Number(lan.port || 80) !== port)
  )
    throw Error(
      "INK_LAN_URL 必须是与 PORT 一致的内网 IPv4 HTTP 地址，不含路径",
    );
  if (web && (web.origin !== env.INK_PUBLIC_URL || web.protocol !== "https:"))
    throw Error("INK_PUBLIC_URL 必须是 HTTPS 域名地址，不含路径");
  return { port, lan, web, share: web?.origin || lan?.origin || "" };
}
export function allowAccount(req, config) {
  const origin = req.headers.origin;
  if (!origin) return false;
  if (config.web?.origin === origin) return true;
  if (req.socket?.inkProxy) return false;
  if (req.socket?.lan) return config.lan?.origin === origin;
  return /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin);
}

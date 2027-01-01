import { test, expect } from "vitest";
import { deployment, allowAccount } from "../deployment.mjs";
test("LAN HTTP is explicit, origin-bound and not available through FRP", () => {
  const lan = "http://192.168.1.20:18141",
    web = "https://docs.example.com";
  const check = (origin, socket, config) =>
    allowAccount({ headers: { origin }, socket }, config);
  expect(deployment({}).share).toBe("");
  expect(deployment({ INK_LAN_URL: lan }).share).toBe(lan);
  const config = deployment({ INK_LAN_URL: lan, INK_PUBLIC_URL: web });
  expect(config.share).toBe(web);
  expect(check(lan, { lan: true }, config)).toBe(true);
  expect(check(lan, { inkProxy: true }, config)).toBe(false);
  expect(check("http://localhost:5173", { inkProxy: true }, config)).toBe(
    false,
  );
  expect(check(web, { inkProxy: true }, config)).toBe(true);
  expect(check("http://localhost:5173", {}, config)).toBe(true);
  for (const url of [
    "http://8.8.8.8:18141",
    "http://0.0.0.0:18141",
    lan + "/path",
    lan + "0",
  ])
    expect(() => deployment({ INK_LAN_URL: url })).toThrow();
});

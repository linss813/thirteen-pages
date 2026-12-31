import { test, expect } from "vitest";
import {
  check,
  exportBundle,
  importBundle,
  valid,
  type Doc,
} from "../packages/io";
import { zipSync } from "fflate";
const doc: Doc = {
  schemaVersion: 1,
  documentId: "doc",
  title: "图文",
  blocks: [
    {
      id: "a",
      type: "paragraph",
      children: [{ id: "b", type: "image", props: { url: "asset:photo" } }],
    },
  ],
};
test("protocols", () => {
  for (const v of [
    "javascript:alert(1)",
    "data:text/html,1",
    "//invalid",
    "ftp://files",
    "file:///tmp",
  ])
    expect(valid(v)).toBe(false);
  expect(valid("mailto:a@example.org")).toBe(true);
  expect(valid("mailto:a@example.org", false)).toBe(false);
  expect(valid("https://example.org")).toBe(true);
});
test("reject duplicate IDs and unsupported schemas", () => {
  expect(() =>
    check({ ...doc, blocks: [...doc.blocks, { id: "b", type: "paragraph" }] }),
  ).toThrow();
  expect(() => check({ ...doc, schemaVersion: 2 } as any)).toThrow();
});
test("bundle carries nested images", async () => {
  const { doc: copy, resources } = importBundle(
    await exportBundle(
      doc,
      async () => new Blob(["test"], { type: "image/png" }),
    ),
  );
  expect(copy).toEqual(doc);
  expect(await resources.get("asset:photo")?.text()).toBe("test");
});
test("invalid archive", async () => {
  expect(() => importBundle(zipSync({ "../a": new Uint8Array() }))).toThrow();
  await expect(exportBundle(doc, async () => undefined)).rejects.toThrow();
});
test("bundle includes uploaded cover and validates remote cover", async () => {
  const d = { ...doc, blocks: [], cover: { url: "asset:header" } };
  const pack = importBundle(
    await exportBundle(
      d,
      async () => new Blob(["test"], { type: "image/png" }),
    ),
  );
  expect(pack.resources.has("asset:header")).toBe(true);
  expect(() =>
    check({ ...doc, cover: { url: "javascript:alert(1)" } }),
  ).toThrow();
});

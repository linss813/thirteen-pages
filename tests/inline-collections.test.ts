import { readFileSync } from "node:fs";
import { describe, expect, test } from "vitest";
import { exportBundle, importBundle, type Doc } from "../packages/io";

const docWithEmbed: Doc = {
  schemaVersion: 1,
  documentId: "notes-with-collection",
  title: "项目总览",
  blocks: [
    {
      id: "intro",
      type: "paragraph",
      content: [{ type: "text", text: "正文仍然保留", styles: {} }],
    },
    {
      id: "database",
      type: "collectionEmbed",
      props: { collectionId: "collection_123", viewId: "view_board" },
      children: [],
    },
    {
      id: "outro",
      type: "paragraph",
      content: [{ type: "text", text: "继续记录", styles: {} }],
    },
  ],
};

describe("inline collections in ordinary documents", () => {
  test("custom collection blocks keep their references and surrounding content in document bundles", async () => {
    const packed = await exportBundle(docWithEmbed, async () => undefined);
    const unpacked = importBundle(packed).doc;
    expect(unpacked).toEqual(docWithEmbed);
    expect(unpacked.blocks.map((block) => block.type)).toEqual([
      "paragraph",
      "collectionEmbed",
      "paragraph",
    ]);
    expect(unpacked.blocks[1].props).toEqual({
      collectionId: "collection_123",
      viewId: "view_board",
    });
  });

  test("the workspace wires one shared editor plugin into regular and collaborative documents", () => {
    const main = readFileSync("apps/workspace/main.ts", "utf8");
    const ui = readFileSync("packages/ui/index.ts", "utf8");
    const collections = readFileSync(
      "apps/workspace/collections.ts",
      "utf8",
    );
    expect(main).toContain('type: "collectionEmbed"');
    expect(main).toContain('aliases: ["jihe", "qianru", "collection", "database", "inline database"]');
    expect(main).toContain("collectionsUI.mountEmbedded(");
    expect(main).toContain("collectionsUI?.refreshEmbeds();");
    expect(main.match(/plugins: \[collectionEmbedPlugin\]/g)?.length).toBeGreaterThanOrEqual(3);
    expect(ui).toContain("plugin?.insert");
    expect(ui).toContain("plugin.aliases");
    expect(collections).toContain("mountEmbedded(host:");
    expect(collections).toContain("embeddedViews.set(host, entry)");
    // BlockNote calls a custom renderer before its returned element is connected.
    const start = collections.indexOf("function renderEmbed(");
    const end = collections.indexOf("function mountEmbedded(", start);
    expect(collections.slice(start, end)).not.toContain("host.isConnected");
    expect(collections).toContain("文档正文不会受到影响");
  });
});

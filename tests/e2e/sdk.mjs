import { chromium } from "playwright";
import assert from "node:assert/strict";
const browser = await chromium.launch({ channel: "chrome" }),
  p = await browser.newPage();
const errors = [];
p.on("pageerror", (e) => {
  errors.push(e);
  console.log(e.stack.slice(0, 350));
});
try {
  await p.goto("http://localhost:5173/apps/examples/");
  await p.locator("ink-editor .bn-editor").waitFor();
  const result = await p.evaluate(async () => {
    const { createEditor } = await import("/packages/core/index.ts");
    const host = document.createElement("div");
    document.body.prepend(host);
    let api = createEditor(host);
    const d = {
      schemaVersion: 1,
      documentId: "demo",
      title: "test",
      blocks: [
        {
          id: "one",
          type: "taskCard",
          props: { title: "foo" },
          children: [{ type: "paragraph", id: "two", content: "child" }],
        },
      ],
    };
    api.setJSON(d);
    const unknown = api.getJSON();
    api.importMarkdown(
      "# Heading\n\n- [x] check\n- [ ] todo\n\n[link](https://example.org)",
    );
    const md = api.exportMarkdown();
    api.destroy();
    let out = [];
    for (const n of [1000, 5000]) {
      const start = performance.now();
      api = createEditor(host, {
        defaultValue: {
          ...d,
          blocks: Array.from({ length: n }, (_, i) => ({
            type: "paragraph",
            content: "段落 " + i,
          })),
        },
        onChange: () => {},
      });
      api.focus();
      await new Promise(requestAnimationFrame);
      const mounted = performance.now() - start,
        delays = [];
      for (let i = 0; i < 20; i++) {
        const t = performance.now();
        api.editor.insertInlineContent("字");
        await new Promise(requestAnimationFrame);
        delays.push(performance.now() - t);
      }
      out.push([
        n,
        Math.round(mounted),
        Math.round(delays.sort((a, b) => a - b)[18]),
      ]);
      api.destroy();
    }
    return { unknown, md, out };
  });
  console.log(JSON.stringify(result));
  assert.equal(result.unknown.blocks[0].type, "taskCard");
  assert.match(result.md, /# Heading/);
  assert.equal(errors.length, 0);
} finally {
  await browser.close();
}

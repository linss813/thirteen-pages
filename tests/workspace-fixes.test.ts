import { describe, expect, test } from "vitest";
import { horizontalDelta } from "../apps/workspace/hscroll";
import {
  commentColors,
  highlighter,
  tuneCommentTheme,
} from "../packages/blocks/code";

const stored = new Map<string, string>();
Object.defineProperty(globalThis, "localStorage", {
  configurable: true,
  value: {
    getItem: (key: string) => stored.get(key) ?? null,
    setItem: (key: string, value: string) => stored.set(key, value),
    removeItem: (key: string) => stored.delete(key),
  },
});
const { decodeZipName, importDirectory, importFolders } = await import(
  "../apps/workspace/imports"
);

describe("hierarchical imports", () => {
  test("decodes UTF-8 and legacy GB18030 ZIP names instead of mojibake", () => {
    const utf8 = new TextEncoder().encode("src/notes/复习.md");
    const gbk = Uint8Array.from([
      115, 114, 99, 47, 112, 111, 115, 116, 115, 47, 49, 48, 161, 162, 195,
      230, 202, 212, 47, 77, 121, 115, 113, 108, 46, 109, 100,
    ]);
    expect(decodeZipName(utf8)).toBe("src/notes/复习.md");
    expect(decodeZipName(gbk)).toBe("src/posts/10、面试/Mysql.md");
  });

  test("recreates parents before children and ignores unsafe outside paths", () => {
    expect(
      importFolders([
        "Study/Week 2/math/notes.md",
        "Study/Week 2/reading.md",
        "Study/empty-looking/other.md",
        "top.md",
        "../outside.md",
        "/absolute.md",
        "Study\\Week 3\\plan.markdown",
      ]),
    ).toEqual([
      { path: "Study", title: "Study", parent: undefined },
      { path: "Study/Week 2", title: "Week 2", parent: "Study" },
      {
        path: "Study/Week 2/math",
        title: "math",
        parent: "Study/Week 2",
      },
      {
        path: "Study/empty-looking",
        title: "empty-looking",
        parent: "Study",
      },
      { path: "Study/Week 3", title: "Week 3", parent: "Study" },
    ]);
    expect(importDirectory("Study/Week 2/math/notes.md")).toBe(
      "Study/Week 2/math",
    );
    expect(importDirectory("notes.md")).toBe("");
  });
});

describe("Alt+wheel horizontal scrolling", () => {
  test("maps wheel down/up to right/left using pixel, line and page modes", () => {
    expect(horizontalDelta(0, 24, 0, 600)).toBe(24);
    expect(horizontalDelta(2, -12, 0, 600)).toBe(-12);
    expect(horizontalDelta(0, 3, 1, 600)).toBe(96);
    expect(horizontalDelta(0, -1, 2, 600)).toBe(-600);
    expect(horizontalDelta(0, 0, 0, 600)).toBe(0);
  });
});

describe("readable syntax comments", () => {
  test("tunes only comment rules and keeps both themes at readable contrast", () => {
    const original = {
      tokenColors: [
        { scope: "comment, punctuation.definition.comment", settings: { foreground: "#586069" } },
        { scope: "keyword.control", settings: { foreground: "#ff7b72" } },
      ],
    };
    const tuned = tuneCommentTheme(original, "#abcdef");
    expect(tuned.tokenColors[0].settings.foreground).toBe("#abcdef");
    expect(tuned.tokenColors[1]).toBe(original.tokenColors[1]);
    expect(original.tokenColors[0].settings.foreground).toBe("#586069");
    const luminance = (hex: string) => {
      const rgb = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
      return rgb
        .map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4))
        .reduce((sum, c, i) => sum + c * [0.2126, 0.7152, 0.0722][i], 0);
    };
    const contrast = (a: string, b: string) => {
      const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
      return (hi + 0.05) / (lo + 0.05);
    };
    expect(contrast(commentColors.dark, "#24292e")).toBeGreaterThan(7);
    expect(contrast(commentColors.light, "#ffffff")).toBeGreaterThan(4.5);
  });

  test("uses the tuned foreground when highlighting real code", async () => {
    const h = await highlighter();
    await h.loadLanguage("javascript");
    for (const [theme, color] of [
      ["github-dark", commentColors.dark],
      ["github-light", commentColors.light],
    ] as const) {
      const { tokens } = await h.codeToTokens("// explain this\nconst answer = 42", {
        lang: "javascript",
        theme,
      });
      const comment = tokens[0].find((t: any) => t.content.includes("explain"));
      expect(comment?.color?.toLowerCase()).toBe(color);
    }
  });
});

import { pasteGrid } from "../ui/tables";
import { tr, locale } from "../i18n";
import modalStyles from "../ui/modal.css?inline";
import { createId } from "./id";
import { BlockNoteEditor } from "@blocknote/core";
import { zh, en, zhTW } from "@blocknote/core/locales";
import { highlighter } from "../blocks/code";
import { SyntaxHighlightingExtension } from "@blocknote/core/extensions";
import { builtin, schemaFor, type Plugin } from "../blocks";
import { valid, clean, check, type Doc } from "../io";
import { controls } from "../ui";
import styles from "../ui/style.css?inline";
import base from "@blocknote/core/style.css?inline";
export type { Plugin, Doc };
export { exportBundle, importBundle } from "../io";
export type Options = {
  value?: Doc;
  defaultValue?: Doc;
  readOnly?: boolean;
  toolbar?: boolean;
  plugins?: Plugin[];
  uploadAudio?: (file: File) => Promise<string>;
  uploadImage?: (file: File) => Promise<string>;
  resolveAsset?: (url: string) => Promise<string>;
  resolveLink?: (
    url: string,
    ctx: { signal: AbortSignal },
  ) => Promise<{ title?: string; description?: string } | null>;
  onChange?: (doc: Doc, origin: string) => void;
  onConflict?: (doc: Doc) => void;
  collaboration?: any;
};
export function createEditor(host: HTMLElement | ShadowRoot, o: Options = {}) {
  let doc: Doc = o.value ||
    o.defaultValue || {
      documentId: createId(),
      title: "",
      blocks: [],
      schemaVersion: 1,
    };
  const plugins = [...builtin, ...(o.plugins || [])],
    schema = schemaFor(plugins, o);
  function prepare(blocks: any[]): any[] {
    return blocks.map((b) => {
      const children = prepare(b.children || []),
        p = plugins.find((x) => x.type === b.type);
      if (
        !Object.hasOwn(schema.blockSchema, b.type) ||
        (p && b.version > p.version)
      )
        return {
          id: b.id,
          type: "missing",
          props: { raw: JSON.stringify({ ...b, children: [] }) },
          children,
        };
      let props = b.props;
      if (p && b.version && b.version < p.version)
        props = p.migrate?.(props, b.version) ?? props;
      if (p?.validate && !p.validate(props))
        throw Error(tr("插件数据格式错误"));
      return { ...b, props, children };
    });
  }
  function snapshot(blocks: any[]): any[] {
    return blocks.map((b) => ({
      ...(b.type === "missing" ? JSON.parse(b.props.raw) : b),
      id: b.id,
      version:
        b.type === "missing"
          ? JSON.parse(b.props.raw).version
          : plugins.find((x) => x.type === b.type)?.version || 1,
      children: snapshot(b.children || []),
    }));
  }
  check(doc);
  const root = document.createElement("section"),
    style = document.createElement("style"),
    mount = document.createElement("div");
  style.textContent = base + "\n" + styles + "\n" + modalStyles;
  root.className = "ink bn-container";
  root.append(style, mount);
  let pending: Doc | undefined,
    composing = false,
    quiet = false,
    dead = false;
  const upload = async (file: File) => {
    if (!o.uploadImage) throw Error(tr("请配置图片上传"));
    const url = await o.uploadImage(file);
    check({ ...doc, blocks: [{ type: "image", props: { url } }] });
    return url;
  };
  const e: any = BlockNoteEditor.create({
    schema,
    tables: {
      splitCells: true,
      headers: true,
      cellBackgroundColor: true,
      cellTextColor: true,
    },
    dictionary: {
      ...(locale === "en" ? en : locale === "zh-TW" ? zhTW : zh),
      placeholders: {
        ...(locale === "en" ? en : locale === "zh-TW" ? zhTW : zh).placeholders,
        default: tr("输入文字，或用「/」插入内容"),
      },
    },
    initialContent:
      !o.collaboration && doc.blocks.length ? prepare(doc.blocks) : undefined,
    extensions: [
      SyntaxHighlightingExtension({ createHighlighter: highlighter }),
      ...(o.collaboration ? [o.collaboration] : []),
    ],
    uploadFile: o.uploadImage ? upload : undefined,
    resolveFileUrl: o.resolveAsset,
    links: {
      isValidLink: (u: string) => valid(u),
      onClick: (ev: MouseEvent) => {
        const a = (ev.target as Element).closest("a");
        if (a && valid(a.href))
          window.open(a.href, "_blank", "noopener,noreferrer");
        ev.preventDefault();
        return true;
      },
    },
    pasteHandler: ({ event, defaultPasteHandler }: any) => {
      const data = event.clipboardData,
        t = data.getData("text/plain").trim(),
        h = data.getData("text/html");
      if (composing) return true;
      if (data.files.length) return defaultPasteHandler();
      if (e.getTextCursorPosition().block.type === "codeBlock")
        return defaultPasteHandler({ plainTextAsMarkdown: false });
      // Preserve a copied card even when clipboard text concatenates both labels.
      if (h && /ink-card|data-content-type="linkCard"/.test(h)) {
        const template = document.createElement("template");
        template.innerHTML = h;
        const card = template.content.querySelector(
          '.ink-card a[href], [data-content-type="linkCard"] a[href]',
        );
        const url = card?.getAttribute("href");
        if (
          card &&
          url &&
          valid(url, false) &&
          template.content.textContent?.trim() === card.textContent?.trim()
        ) {
          const props = {
            url,
            title: card.firstChild?.textContent || "",
            description: card.querySelector("div")?.textContent || "",
          };
          const b = e.getTextCursorPosition().block;
          if (b.type === "paragraph" && !b.content.length)
            e.updateBlock(b, { type: "linkCard", props });
          else e.insertBlocks([{ type: "linkCard", props }], b, "after");
          return true;
        }
      }
      if (valid(t, false) && !/[\s]/.test(t)) {
        if (e.getSelectedText()) e.createLink(t);
        else {
          const b = e.getTextCursorPosition().block;
          if (b.type === "paragraph" && !b.content.length)
            e.updateBlock(b, { type: "linkCard", props: { url: t } });
          else e.insertInlineContent([{ type: "link", href: t, content: t }]);
        }
        return true;
      }
      if ((!h || /<table/i.test(h)) && pasteGrid(e, data.getData("text/plain")))
        return true;
      if (h) {
        const html = clean(h);
        const blocks = e.tryParseHTMLToBlocks(html);
        try {
          check({ ...doc, blocks });
        } catch {
          return true;
        }
        e.pasteHTML(html);
        return true;
      }
      if (t.includes("\n") || /^(#{1,6} |[-*>] |\d+\. |\x60{3})/.test(t)) {
        const blocks = e.tryParseMarkdownToBlocks(t);
        try {
          check({ ...doc, blocks });
        } catch {
          return true;
        }
        e.pasteMarkdown(t);
        return true;
      }
      return defaultPasteHandler();
    },
  } as any);
  let backquote = false;
  root.addEventListener(
    "keydown",
    (ev) => {
      backquote =
        ev.code === "Backquote" &&
        !ev.shiftKey &&
        !ev.metaKey &&
        !ev.ctrlKey &&
        !ev.altKey;
    },
    true,
  );
  root.addEventListener("keyup", () => (backquote = false), true);
  root.addEventListener("blur", () => (backquote = false), true);
  root.addEventListener(
    "beforeinput",
    (event) => {
      const ev = event as InputEvent;
      if (
        composing ||
        ev.isComposing ||
        !e.isEditable ||
        ev.inputType !== "insertText" ||
        !(ev.data === "\x60" || (backquote && ev.data === "\x60\x60"))
      )
        return;
      const { state, view } = e._tiptapEditor;
      const { empty, $from, from } = state.selection;
      if (!ev.cancelable || !$from.parent.isTextblock) return;
      // Handle the input once, even if the keyboard sent a paired delimiter.
      const literal = () => {
        ev.preventDefault();
        ev.stopImmediatePropagation();
        view.dispatch(state.tr.insertText("\x60").scrollIntoView());
      };
      if (!empty || $from.parent.type.name === "codeBlock") return literal();
      const prefix = $from.parent.textBetween(
        0,
        $from.parentOffset,
        "\n",
        "\ufffc",
      );
      const match = prefix.match(/(?<!\x60)\x60\x60([^\x60\n]+)\x60$/);
      if (!match || !match[1].trim() || !state.schema.marks.code) {
        // Let the existing inline rule consume a manually typed closing tick.
        if (ev.data === "\x60" && /(?<!\x60)\x60[^\x60\n]+$/.test(prefix))
          return;
        return literal();
      }
      const text = match[1].replace(/^ (.*) $/, "$1");
      const start = from - match[0].length;
      const tr = state.tr
        .insertText(text, start, from)
        .addMark(start, start + text.length, state.schema.marks.code.create())
        .removeStoredMark(state.schema.marks.code);
      ev.preventDefault();
      ev.stopImmediatePropagation();
      view.dispatch(tr);
    },
    true,
  );
  host.append(root);
  e.mount(mount);
  e.isEditable = !o.readOnly;
  const getJSON = (): Doc => ({ ...doc, blocks: snapshot(e.document) });
  function setJSON(next: Doc, external = false) {
    if (composing) {
      pending = next;
      return;
    }
    if (external && doc.documentId === next.documentId) {
      if ((next.revision ?? 0) < (doc.revision ?? 0)) {
        o.onConflict?.(next);
        return;
      }
      if (JSON.stringify(next.blocks) === JSON.stringify(getJSON().blocks)) {
        doc = next;
        return;
      }
    }
    check(next);
    const blocks = prepare(next.blocks);
    quiet = true;
    try {
      e.replaceBlocks(
        e.document,
        blocks.length ? blocks : [{ type: "paragraph" }],
      );
      doc = next;
    } finally {
      quiet = false;
    }
    if (!external) o.onChange?.(getJSON(), "import");
  }
  root.addEventListener("compositionstart", () => (composing = true), true);
  root.addEventListener(
    "compositionend",
    () => {
      composing = false;
      setTimeout(() => {
        if (pending && !dead) {
          const d = pending;
          pending = undefined;
          setJSON(d, true);
        }
      }, 0);
    },
    true,
  );
  const off = e.onChange((_: any, ctx: any) => {
    if (quiet || dead) return;
    doc = { ...doc, revision: (doc.revision || 0) + 1 };
    if (o.onChange) {
      const source = ctx.getChanges()[0]?.source?.type;
      o.onChange(
        getJSON(),
        source === "yjs-remote"
          ? "remote"
          : source === "undo" || source === "redo" || source === "undo-redo"
            ? "history"
            : "local",
      );
    }
  });
  const dispose = controls(root, e, o, upload);
  function md(blocks: any[]): any[] {
    return blocks.map((b) => {
      const p = plugins.find((p) => p.type === b.type);
      return {
        ...(["treeDiagram", "htmlEmbed"].includes(b.type)
          ? {
              type: "codeBlock",
              props: { language: b.type === "htmlEmbed" ? "html" : "text" },
              content: b.props.source,
            }
          : b.type === "callout"
            ? { type: "quote", content: b.content }
            : b.type === "linkCard"
              ? {
                  type: "paragraph",
                  content: [
                    {
                      type: "link",
                      href: b.props.url,
                      content: b.props.title || b.props.url,
                    },
                  ],
                }
              : p && (!p.inline || p.markdown)
                ? {
                    type: "paragraph",
                    content: p.markdown?.(b) || "[" + p.label + "]",
                  }
                : b),
        children: md(b.children || []),
      };
    });
  }
  return {
    editor: e,
    getJSON,
    setJSON,
    focus: () => e.focus(),
    undo: () => e.undo(),
    redo: () => e.redo(),
    setReadonly(v: boolean) {
      e.isEditable = !v;
      root.classList.toggle("reading", v);
    },
    insertBlock: (b: any) => {
      check({ ...doc, blocks: [b] });
      return e.insertBlocks(
        prepare([b]),
        e.getTextCursorPosition().block,
        "after",
      );
    },
    updateBlock: (id: string, b: any) => {
      check({ ...doc, blocks: [{ ...e.getBlock(id), ...b }] });
      return e.updateBlock(id, b);
    },
    removeBlock: (id: string) => e.removeBlocks([id]),
    importMarkdown: (s: string) =>
      setJSON({ ...doc, blocks: e.tryParseMarkdownToBlocks(s) }),
    exportMarkdown: () =>
      e.blocksToMarkdownLossy(md(e.document)).replace(/\\([\[\]])/g, "$1"),
    destroy() {
      dead = true;
      off();
      dispose();
      e.unmount();
      root.remove();
    },
  };
}

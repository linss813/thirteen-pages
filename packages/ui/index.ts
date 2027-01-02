import { formats, tree } from "../blocks/embeds";
import { grid, asTable, tableTools } from "./tables";
import { tr, locale, menuLabel } from "../i18n";
import { modal } from "./modal";
import { createId } from "../core/id";
import { computePosition, flip, shift, offset } from "@floating-ui/dom";
import { insertOrUpdateBlockForSlashMenu as rawInsert } from "@blocknote/core/extensions";
import {
  createElement,
  Plus,
  GripVertical,
  Headphones,
  Film,
  Bold,
  Italic,
  Underline,
  Strikethrough,
  Code,
  Link,
  Palette,
  Undo2,
  Redo2,
  ChevronDown,
  List,
  ListOrdered,
  ListTodo,
  TextQuote,
  AlignLeft,
  AlignCenter,
  AlignRight,
  AlignJustify,
  IndentIncrease,
  IndentDecrease,
  RemoveFormatting,
  PanelsTopLeft,
  Highlighter,
} from "lucide";
import { asset, valid } from "../io";
import type { Options } from "../core";
const insert = rawInsert as (editor: any, block: any) => any;
export function controls(
  root: HTMLElement,
  e: any,
  o: Options,
  upload: (file: File) => Promise<string>,
) {
  const ac = new AbortController(),
    signal = ac.signal;
  function el(cls: string) {
    const x = document.createElement("div");
    x.className = cls;
    root.append(x);
    return x;
  }
  const side = el("ink-side"),
    pop = el("ink-pop"),
    bar = el("ink-bar"),
    menu = e.getExtension("suggestionMenu"),
    sm = e.getExtension("sideMenu");
  root.classList.toggle("reading", !!o.readOnly);
  function button(host: HTMLElement, title: string, fn: () => any, icon?: any) {
    const b = document.createElement("button");
    b.type = "button";
    b.title = title;
    b.ariaLabel = title;
    if (icon) b.append(createElement(icon));
    else b.textContent = title;
    b.onmousedown = (ev) => ev.preventDefault();
    b.onclick = (ev) => {
      ev.stopPropagation();
      fn();
    };
    host.append(b);
    return b;
  }
  function show(x: HTMLElement, r: DOMRect, placement: any = "bottom-start") {
    x.hidden = false;
    computePosition({ getBoundingClientRect: () => r }, x, {
      strategy: "fixed",
      placement,
      middleware: [offset(5), flip(), shift({ padding: 6 })],
    }).then((p) =>
      Object.assign(x.style, { left: p.x + "px", top: p.y + "px" }),
    );
  }
  let active = 0,
    slash = false,
    id = "",
    range: string[] = [];
  const hide = () => {
    pop.hidden = true;
    slash = false;
  };
  function close() {
    hide();
    if (menu.shown()) menu.closeMenu();
  }
  hide();
  side.hidden = true;
  bar.hidden = !o.toolbar;
  if (o.toolbar) {
    root.prepend(bar);
    bar.classList.add("pinned");
  }
  function item(title: string, fn: () => any) {
    return button(pop, title, () => {
      if (slash) menu.clearQuery();
      close();
      fn();
    });
  }
  function editorPanel(label: string) {
    const tree = root.getRootNode();
    const panel = modal(
      tree instanceof ShadowRoot ? tree : root.ownerDocument.body,
      label,
    );
    const cleanup = () => panel.destroy();
    signal.addEventListener("abort", cleanup, { once: true });
    panel.addEventListener(
      "close",
      () => {
        signal.removeEventListener("abort", cleanup);
        panel.remove();
        panel.destroy();
      },
      { once: true },
    );
    return panel;
  }
  function address(asCard: boolean, existing?: any) {
    const label = asCard && !existing ? tr("插入链接卡片") : tr("编辑链接");
    const panel = editorPanel(label);
    panel.innerHTML = `<form novalidate><strong></strong><input class="ink-field" aria-label="${tr("链接地址")}" placeholder="https://example.com" autocomplete="off"><small role="alert"></small><div class="ink-actions"><button type="button">${tr("取消")}</button><button type="submit">${tr("应用")}</button></div></form>`;
    panel.querySelector("strong")!.textContent = label;
    const field = panel.querySelector("input")!;
    const selected = e.getSelectedText();
    field.value =
      existing?.props.url ||
      (asCard ? "" : e.getSelectedLinkUrl()) ||
      (valid(selected, !asCard) ? selected : "");
    panel.querySelector("button")!.onclick = () => panel.close();
    panel.querySelector("form")!.onsubmit = (ev) => {
      ev.preventDefault();
      const u = field.value.trim();
      if (!valid(u, !asCard)) {
        panel.querySelector("small")!.textContent = asCard
          ? tr("请输入完整的 HTTP 或 HTTPS 地址")
          : tr("仅支持 HTTP、HTTPS 和 mailto 链接");
        field.focus();
        return;
      }
      panel.close();
      if (!e.isEditable || signal.aborted) return;
      e.focus();
      if (existing)
        e.updateBlock(existing.id, {
          props: { url: u, title: "", description: "" },
        });
      else if (asCard) card(u);
      else e.createLink(u, selected || u);
    };
    panel.show();
    field.select();
  }
  function card(url?: string) {
    if (!url || !valid(url, false)) return address(true);
    insert(e, { type: "linkCard", props: { url } });
  }
  function link() {
    address(false);
  }
  bar.setAttribute("role", "toolbar");
  bar.ariaLabel = tr("文字格式");
  function pinned(name: string, fn: () => void, icon?: any) {
    const b = button(bar, name, fn, icon);
    b.classList.add("full-tool");
    return b;
  }
  function divider() {
    const line = document.createElement("i");
    line.className = "full-tool tool-rule";
    bar.append(line);
  }
  function selection() {
    return e.getSelection()?.blocks || [e.getTextCursorPosition().block];
  }
  function convert(type: string, props?: any, toggle = false) {
    const blocks = selection().filter(
      (b: any) => Array.isArray(b.content) && b.type !== "codeBlock",
    );
    const reset = toggle && blocks.every((b: any) => b.type === type);
    e.transact(() =>
      blocks.forEach((b: any) =>
        e.updateBlock(b.id, reset ? { type: "paragraph" } : { type, props }),
      ),
    );
    e.focus();
    refreshTools();
  }
  const addBtn = pinned(
    tr("插入"),
    () => list(addBtn.getBoundingClientRect()),
    Plus,
  );
  addBtn.append(tr("插入"));
  divider();
  const styleBtn = pinned(tr("段落样式"), () => {
    pop.replaceChildren();
    for (const [label, type, props] of entries.slice(0, 10)) {
      const b = item(label, () => convert(type, props));
      if (type === "heading") b.style.fontSize = 21 - props.level * 2 + "px";
    }
    show(pop, styleBtn.getBoundingClientRect());
  });
  const styleLabel = document.createElement("span");
  styleBtn.replaceChildren(styleLabel, createElement(ChevronDown));
  styleBtn.classList.add("style-tool");
  divider();
  const marks = new Map<string, HTMLButtonElement>();
  for (const [name, k, icon] of [
    [tr("粗体"), "bold", Bold],
    [tr("斜体"), "italic", Italic],
    [tr("下划线"), "underline", Underline],
    [tr("删除线"), "strike", Strikethrough],
    [tr("行内代码"), "code", Code],
  ] as const)
    marks.set(
      k,
      button(
        bar,
        name,
        () => {
          e.toggleStyles({ [k]: true });
          refreshTools();
          e.focus();
        },
        icon,
      ),
    );
  button(bar, tr("链接"), link, Link);
  const colorsBtn = button(
    bar,
    tr("颜色"),
    () => {
      pop.replaceChildren();
      for (const [key, label] of [
        ["textColor", tr("文字颜色")],
        ["backgroundColor", tr("背景颜色")],
      ]) {
        const group = document.createElement("div");
        group.className = "tool-colors";
        const title = document.createElement("span");
        title.textContent = label;
        group.append(title);
        for (const [color, cn, fg, bg] of [
          ["default", tr("默认"), "#354052", "#fff"],
          ["gray", tr("灰色"), "#687080", "#e9ebee"],
          ["red", tr("红色"), "#c33636", "#ffe3e0"],
          ["orange", tr("橙色"), "#bc5716", "#ffe5c8"],
          ["yellow", tr("黄色"), "#aa7804", "#fff2ad"],
          ["green", tr("绿色"), "#138452", "#cef3dc"],
          ["blue", tr("蓝色"), "#326ddd", "#daecff"],
          ["purple", tr("紫色"), "#864bc1", "#ecdbff"],
          ["pink", tr("粉色"), "#bc4382", "#ffdced"],
        ]) {
          const swatch = item(label + " · " + cn, () => {
            if (color === "default")
              e.removeStyles({ [key]: e.getActiveStyles()[key] || "default" });
            else e.addStyles({ [key]: color });
            e.focus();
            refreshTools();
          });
          swatch.textContent = "A";
          swatch.style.color = key === "textColor" ? fg : "#323a46";
          swatch.style.background = key === "backgroundColor" ? bg : "#fff";
          swatch.ariaPressed = String(
            (e.getActiveStyles()[key] || "default") === color,
          );
          group.append(swatch);
        }
        pop.append(group);
      }
      show(pop, colorsBtn.getBoundingClientRect());
    },
    Palette,
  );
  const highlight = pinned(
    tr("黄色高亮"),
    () => {
      e.toggleStyles({ backgroundColor: "yellow" });
      e.focus();
      refreshTools();
    },
    Highlighter,
  );
  pinned(
    tr("清除格式"),
    () => {
      e._tiptapEditor.chain().focus().unsetAllMarks().run();
      refreshTools();
    },
    RemoveFormatting,
  );
  divider();
  const toggles = new Map<string, HTMLButtonElement>();
  for (const [label, type, icon] of [
    [tr("无序列表"), "bulletListItem", List],
    [tr("有序列表"), "numberedListItem", ListOrdered],
    [tr("待办事项"), "checkListItem", ListTodo],
    [tr("引用"), "quote", TextQuote],
  ] as const) {
    toggles.set(
      type,
      pinned(label, () => convert(type, undefined, true), icon),
    );
  }
  const alignments = [
    [tr("左对齐"), "left", AlignLeft],
    [tr("居中对齐"), "center", AlignCenter],
    [tr("右对齐"), "right", AlignRight],
    [tr("两端对齐"), "justify", AlignJustify],
  ] as const;
  const align = pinned(
    tr("对齐方式"),
    () => {
      pop.replaceChildren();
      for (const [label, value, icon] of alignments) {
        const b = item(label, () => {
          if (e.getTextCursorPosition().block.type === "table") {
            e.getExtension("table-behavior")?.setCellSelectionTextAlignment(
              value,
            );
            e.focus();
            return;
          }
          const blocks = selection();
          e.transact(() =>
            blocks.forEach((b: any) => {
              if ("textAlignment" in b.props)
                e.updateBlock(b.id, { props: { textAlignment: value } });
            }),
          );
          e.focus();
          refreshTools();
        });
        b.prepend(createElement(icon));
      }
      show(pop, align.getBoundingClientRect());
    },
    AlignLeft,
  );
  const less = pinned(
    tr("减少缩进"),
    () => {
      if (e.canUnnestBlock()) e.unnestBlock();
      e.focus();
    },
    IndentDecrease,
  );
  const more = pinned(
    tr("增加缩进"),
    () => {
      if (e.canNestBlock()) e.nestBlock();
      e.focus();
    },
    IndentIncrease,
  );
  divider();
  const toCard = button(bar, tr("转为卡片"), () => {
    const url = e.getSelectedLinkUrl() || e.getSelectedText();
    if (valid(url, false)) {
      const b = e.getTextCursorPosition().block;
      const link = b.content?.find?.(
        (c: any) => c.type === "link" && c.href === url,
      );
      const label = link?.content?.map((s: any) => s.text).join("") || "";
      if (b.content?.length === 1 && (link || b.content[0].text === url))
        e.updateBlock(b, {
          type: "linkCard",
          props: { url, title: label },
          content: undefined,
        });
      else if (link) {
        e.transact(() => {
          e.updateBlock(b, {
            content: b.content.filter((i: any) => i !== link),
          });
          e.insertBlocks(
            [{ type: "linkCard", props: { url, title: label } }],
            b,
            "after",
          );
        });
      } else card(url);
    } else card();
  });
  toCard.replaceChildren(createElement(PanelsTopLeft));
  function refreshTools() {
    const b = e.getTextCursorPosition().block,
      styles = e.getActiveStyles();
    for (const [k, btn] of marks) btn.ariaPressed = String(!!styles[k]);
    for (const [type, btn] of toggles)
      btn.ariaPressed = String(b.type === type);
    highlight.ariaPressed = String(styles.backgroundColor === "yellow");
    styleLabel.textContent =
      b.type === "heading"
        ? tr("标题 ") + b.props.level
        : entries.find((x) => x[1] === b.type)?.[0] || tr("正文");
    const a = alignments.find((x) => x[1] === b.props.textAlignment);
    if (align.dataset.value !== a?.[1]) {
      align.dataset.value = a?.[1] || "";
      align.replaceChildren(createElement(a?.[2] || AlignLeft));
    }
    align.disabled = !a && b.type !== "table";
    less.disabled = !e.canUnnestBlock();
    more.disabled = !e.canNestBlock();
  }
  button(bar, tr("撤销"), () => e.undo(), Undo2).className = "history";
  button(bar, tr("重做"), () => e.redo(), Redo2).className = "history";
  const off = e.onSelectionChange(() => {
    refreshTools();
    if (e.isEditable && !moving && e.isFocused()) {
      const b = e.getTextCursorPosition().block;
      const row = root.querySelector<HTMLElement>(
        '.bn-block[data-id="' + CSS.escape(b.id) + '"] .bn-block-content',
      );
      if (row) placeHandle(row);
    }
    if (!bar.classList.contains("pinned")) {
      let r = e.getSelectedText() && e.getSelectionBoundingBox();
      if (r && e.isEditable) show(bar, r, "top");
      else bar.hidden = true;
    }
  });
  tableTools(root, e, signal);
  function sourcePanel(type: string, id?: string) {
    const csv = type === "csv";
    const [label, hint] = csv
      ? [tr("导入 CSV"), "Name,Value\nA,10\nB,20"]
      : formats[type];
    const panel = editorPanel(label);
    panel.innerHTML = `<form><strong></strong><textarea class="ink-field" maxlength="100000" spellcheck="false"></textarea><small role="alert"></small><div class="ink-actions"><button type="button">${tr("取消")}</button><button type="submit">${tr("应用")}</button></div></form>`;
    const field = panel.querySelector("textarea")!;
    field.placeholder = hint;
    field.ariaLabel = label;
    panel.querySelector("strong")!.textContent = label;
    const initial = id ? e.getBlock(id).props.source : "";
    field.value = initial;
    const error = panel.querySelector("small")!;
    const actions = panel.querySelector(".ink-actions")!;
    const audioFile =
      type === "audioEmbed" && o.uploadAudio
        ? document.createElement("input")
        : undefined;
    if (type === "audioEmbed" || type === "videoEmbed") {
      const audio = type === "audioEmbed";
      panel.classList.add("media-form");
      panel.querySelector("strong")!.prepend(createElement(audio ? Headphones : Film));
      field.classList.add("media-url");
      field.placeholder = "https://…";
      const help = document.createElement("div");
      help.className = "media-help";
      help.textContent = hint;
      field.after(help);
    }
    if (audioFile) {
      audioFile.type = "file";
      audioFile.accept = "audio/*,.m4a,.flac,.ogg,.opus";
      audioFile.ariaLabel = tr("上传音频");
      audioFile.onchange = () => {
        if (audioFile.files?.length) field.value = "";
      };
      field.oninput = () => {
        audioFile.value = "";
      };
      const upload = document.createElement("label");
      upload.className = "audio-upload";
      upload.append(tr("上传音频") + " · ≤ 10 MB", audioFile);
      field.nextElementSibling!.after(upload);
    }
    if (csv) {
      const file = document.createElement("input");
      file.type = "file";
      file.accept = ".csv,.tsv";
      file.onchange = async () => {
        const f = file.files?.[0];
        if (f) field.value = await f.text();
      };
      field.before(file);
    } else if (type === "treeDiagram" || type === "htmlEmbed") {
      const sample = document.createElement("button");
      sample.type = "button";
      sample.textContent = tr("填入示例");
      sample.onclick = () => {
        field.value = hint;
        field.focus();
      };
      actions.prepend(sample);
    }
    actions
      .querySelector("button:nth-last-child(2)")!
      .addEventListener("click", () => panel.close());
    panel.querySelector("form")!.onsubmit = async (ev) => {
      ev.preventDefault();
      if (!e.isEditable || signal.aborted) return;
      const submit = actions.querySelector<HTMLButtonElement>("[type=submit]")!;
      if (submit.disabled) return;
      submit.disabled = true;
      try {
        const file = audioFile?.files?.[0];
        const source = file
          ? await o.uploadAudio!(file)
          : csv
            ? field.value
            : field.value.trim();
        if (!panel.isConnected || signal.aborted || !e.isEditable) return;
        if (!source.trim() || source.length > 100000)
          throw Error(tr("请输入内容，最多 10 万字符"));
        if (type === "treeDiagram") tree(source);
        if (
          ["videoEmbed", "audioEmbed"].includes(type) &&
          !valid(source, false) &&
          !(
            type === "audioEmbed" &&
            asset(source) &&
            (file || initial === source)
          )
        )
          throw Error(tr("请输入完整的 HTTP 或 HTTPS 地址"));
        const block = csv ? asTable(grid(source)) : { type, props: { source } };
        if (id && e.getBlock(id)?.type !== type) return panel.close();
        if (id && e.getBlock(id).props.source !== initial)
          throw Error(tr("内容已更新，请复制草稿后重新打开"));
        panel.close();
        if (id) e.updateBlock(id, block);
        else insert(e, block);
      } catch (err) {
        error.textContent = err instanceof Error ? err.message : String(err);
      } finally {
        submit.disabled = false;
      }
    };
    panel.show();
    field.focus();
  }
  root.addEventListener(
    "ink-edit-embed",
    (ev) => {
      const b = e.getBlock((ev as CustomEvent).detail);
      if (e.isEditable && b && Object.hasOwn(formats, b.type))
        sourcePanel(b.type, b.id);
    },
    { signal },
  );
  root.addEventListener(
    "contextmenu",
    (ev) => {
      if (!e.isEditable) return;
      const target = (ev.target as Element).closest(".htmlEmbed,.ink-card");
      const id = target?.closest<HTMLElement>("[data-id]")?.dataset.id;
      if (!id) return;
      const block = e.getBlock(id);
      if (!block || !["htmlEmbed", "linkCard"].includes(block.type)) return;
      ev.preventDefault();
      ev.stopImmediatePropagation();
      close();
      pop.replaceChildren();
      if (block.type === "linkCard")
        item(tr("编辑链接"), () => address(true, block));
      else item(tr("编辑") + " HTML", () => sourcePanel(block.type, id));
      show(pop, new DOMRect(ev.clientX, ev.clientY, 1, 1));
    },
    { signal, capture: true },
  );
  const entries: any[] = [
    [tr("正文"), "paragraph"],
    [tr("一级标题"), "heading", { level: 1 }],
    [tr("二级标题"), "heading", { level: 2 }],
    [tr("三级标题"), "heading", { level: 3 }],
    [tr("待办事项"), "checkListItem"],
    [tr("无序列表"), "bulletListItem"],
    [tr("有序列表"), "numberedListItem"],
    [tr("引用"), "quote"],
    [tr("提示块"), "callout"],
    [tr("折叠块"), "toggleListItem"],
    [tr("代码块"), "codeBlock"],
    [tr("分割线"), "divider"],
    [tr("链接卡片"), "linkCard"],
    [tr("表格"), "table"],
    [tr("图片"), "image"],
    ...Object.entries(formats).map(([key, [label]]) => [label, key]),
    [tr("SQL 查询"), "sql"],
    [tr("导入 CSV"), "csv"],
    ...(o.plugins || []).map((p) => [p.label, p.type]),
  ];
  function add(type: string, props?: any) {
    const plugin = (o.plugins || []).find((p) => p.type === type);
    if (plugin?.insert) return plugin.insert();
    if (type === "csv" || Object.hasOwn(formats, type))
      return sourcePanel(type);
    if (type === "sql")
      return insert(e, { type: "codeBlock", props: { language: "sql" } });
    if (type === "linkCard") return card();
    if (type === "image") {
      const f = document.createElement("input");
      f.type = "file";
      f.accept = "image/*";
      f.onchange = async () => {
        try {
          const url = await upload(f.files![0]);
          if (!signal.aborted) insert(e, { type, props: { url } });
        } catch (err) {
          if (signal.aborted) return;
          const panel = editorPanel(tr("图片上传失败"));
          panel.innerHTML = `<strong>${tr("图片上传失败")}</strong><p></p><div class="ink-actions"></div>`;
          panel.querySelector("p")!.textContent =
            err instanceof Error ? err.message : tr("请重新选择图片");
          const row = panel.querySelector<HTMLElement>(".ink-actions")!;
          button(row, tr("取消"), () => panel.close());
          button(row, tr("重新选择"), () => {
            panel.close();
            add("image");
          });
          panel.show();
        }
      };
      f.click();
      return;
    }
    insert(e, {
      type,
      props,
      ...(type === "table"
        ? {
            content: {
              type: "tableContent",
              rows: Array.from({ length: 3 }, () => ({ cells: ["", "", ""] })),
            },
          }
        : {}),
    });
  }
  const aliases: Record<string, string[]> = {
    [tr("正文")]: ["zw", "duanluo", "dl", "zhengwen"],
    [tr("一级标题")]: ["bt", "bt1", "yjbt", "h1", "biaoti1", "yijibiaoti"],
    [tr("二级标题")]: ["bt2", "ejbt", "h2", "biaoti2", "erjibiaoti"],
    [tr("三级标题")]: ["bt3", "sjbt", "h3", "biaoti3", "sanjibiaoti"],
    [tr("待办事项")]: ["db", "dbsx", "daiban", "todo"],
    [tr("无序列表")]: ["wxlb", "wuxu", "lb"],
    [tr("有序列表")]: ["yxlb", "youxu"],
    [tr("引用")]: ["yy", "yinyong"],
    [tr("提示块")]: ["ts", "tsk", "tishi", "tishikuai"],
    [tr("折叠块")]: ["zd", "zdk", "zhedie", "zhediekuai"],
    [tr("代码块")]: ["dm", "dmk", "daima", "daimakuai"],
    [tr("分割线")]: ["fgx", "fengexian"],
    [tr("链接卡片")]: ["lj", "ljkp", "lianjie", "kp"],
    [tr("表格")]: ["bg", "biaoge"],
    [tr("嵌入视频")]: ["sp", "video", "shipin"],
    [tr("嵌入音频")]: ["yp", "audio", "au"],
    [tr("树状图")]: ["szt", "tree", "mindmap"],
    [tr("嵌入 HTML")]: ["html"],
    [tr("导入 CSV")]: ["csv", "excel", "tsv"],
    [tr("图片")]: ["tp", "tupian"],
  };
  const english: Record<string, string> = {
    paragraph: "paragraph",
    checkListItem: "todo",
    bulletListItem: "bullet",
    numberedListItem: "numbered",
    quote: "quote",
    callout: "callout",
    toggleListItem: "toggle",
    codeBlock: "code",
    divider: "divider",
    linkCard: "link",
    table: "table",
    image: "image",
    videoEmbed: "video",
    audioEmbed: "audio",
    treeDiagram: "tree",
    htmlEmbed: "html",
    sql: "sql",
    csv: "csv",
  };
  for (const [label, type, props] of entries) {
    const command = type === "heading" ? "h" + props.level : english[type];
    if (command) (aliases[label] ??= []).push(command);
  }
  for (const plugin of o.plugins || []) {
    if (plugin.aliases?.length)
      aliases[plugin.label] = [
        ...new Set([...(aliases[plugin.label] || []), ...plugin.aliases]),
      ];
  }
  function list(r: DOMRect, query = "") {
    pop.replaceChildren();
    active = 0;
    const needle = query.toLowerCase().trim();
    const rank = ([label, type]: any[]) => {
      if (!needle) return 1;
      const keys = [
        menuLabel(label).toLowerCase(),
        label,
        type.toLowerCase(),
        ...(aliases[label] || []),
      ];
      if (keys.includes(needle)) return 3;
      if (keys.some((k) => k.startsWith(needle))) return 2;
      return Number((label + type).toLowerCase().includes(needle));
    };
    for (const [label, type, props] of entries
      .filter(rank)
      .sort((a, b) => rank(b) - rank(a))) {
      const btn = item(menuLabel(label), () => add(type, props));
      if (aliases[label]) {
        const hint = document.createElement("small");
        hint.textContent =
          "/" +
          (locale === "zh-CN" ? aliases[label][0] : aliases[label].at(-1));
        btn.append(hint);
      }
    }
    if (!pop.childElementCount) {
      hide();
      return;
    }
    pop.firstElementChild?.classList.add("chosen");
    show(pop, r);
  }
  menu.addSuggestionMenu({ triggerCharacter: "/" });
  const unsub = menu.store.subscribe(({ currentVal: v }: any) => {
    if (v?.show) {
      slash = true;
      list(v.referencePos, v.query);
    } else if (slash) hide();
  });
  function blockMenu(ids: string[], r: DOMRect) {
    pop.replaceChildren();
    const blocks = ids.map((i) => e.getBlock(i)).filter(Boolean),
      b = blocks[0];
    if (!b) return;
    if (b.type === "linkCard")
      item(tr("转为行内链接"), () =>
        e.updateBlock(b, {
          type: "paragraph",
          content: [
            {
              type: "link",
              href: b.props.url,
              content: b.props.title || b.props.url,
            },
          ],
        }),
      );
    item(tr("复制块"), () => {
      const copy = (x: any): any => ({
        ...x,
        id: createId(),
        children: x.children.map(copy),
      });
      e.insertBlocks(blocks.map(copy), blocks.at(-1), "after");
    });
    item(tr("删除块"), () => e.removeBlocks(blocks));
    if (blocks.every((x) => Array.isArray(x.content)))
      for (const [label, type, props] of entries.slice(0, 10))
        item(tr("转为") + menuLabel(label), () =>
          e.transact(() =>
            blocks.forEach((x: any) => {
              if (Array.isArray(x.content)) e.updateBlock(x, { type, props });
            }),
          ),
        );
    show(pop, r);
  }
  button(
    side,
    tr("插入块"),
    () => {
      const r = side.getBoundingClientRect();
      const [b] = e.insertBlocks([{ type: "paragraph" }], id, "after");
      e.setTextCursorPosition(b, "start");
      e.focus();
      list(r);
    },
    Plus,
  );
  const grip = button(
    side,
    tr("块操作 · 拖动排序"),
    () => blockMenu([id], side.getBoundingClientRect()),
    GripVertical,
  );
  sm.setMenuElement(side);
  const line = el("ink-line");
  line.hidden = true;
  let moving = false;
  grip.onpointerdown = (ev) => {
    if (ev.button || !e.isEditable) return;
    const source = id,
      initial = e.getBlock(source);
    if (!initial) return;
    let target = "",
      place = "after";
    const blocked = new Set<string>();
    function mark(b: any) {
      blocked.add(b.id);
      b.children.forEach(mark);
    }
    mark(initial);
    function move(v: PointerEvent) {
      if (
        !moving &&
        Math.hypot(v.clientX - ev.clientX, v.clientY - ev.clientY) < 5
      )
        return;
      moving = true;
      root.classList.add("ink-dragging");
      target = "";
      line.hidden = true;
      const tree = root.getRootNode() as Document | ShadowRoot;
      const bounds = root.getBoundingClientRect();
      if (v.clientX < bounds.left - 24 || v.clientX > bounds.right + 24) return;
      // A straight vertical drag stays over the handle gutter. Probe inside the text column too.
      const probe = (x: number, y: number) =>
        tree.elementFromPoint(x, y)?.closest<HTMLElement>(".bn-block-content");
      const x = Math.min(
        bounds.right - 60,
        Math.max(bounds.left + 96, v.clientX),
      );
      const n =
        probe(v.clientX, v.clientY) ||
        probe(x, v.clientY) ||
        probe(x, v.clientY + 6) ||
        probe(x, v.clientY - 6);
      if (!n || !root.contains(n)) return;
      const next = n?.closest<HTMLElement>("[data-id]")?.dataset.id;
      if (!n || !next || blocked.has(next)) return;
      target = next;
      const r = n.getBoundingClientRect(),
        area = root.getBoundingClientRect();
      const child =
        v.clientX > r.left + 45 &&
        Math.abs(v.clientY - r.top - r.height / 2) < r.height * 0.29;
      place = child
        ? "last-child"
        : v.clientY < r.top + r.height / 2
          ? "before"
          : "after";
      const left = r.left - area.left + (child ? 32 : 0);
      Object.assign(line.style, {
        left: left + "px",
        top: (place === "before" ? r.top : r.bottom) - area.top + "px",
        width: r.right - area.left - left + "px",
      });
      line.textContent = child ? tr("嵌套") : "";
      line.hidden = false;
    }
    function end(v: PointerEvent) {
      document.removeEventListener("pointermove", move);
      document.removeEventListener("pointerup", end);
      document.removeEventListener("pointercancel", end);
      line.hidden = true;
      root.classList.remove("ink-dragging");
      if (moving) {
        setTimeout(() => (moving = false), 0);
        const b = e.getBlock(source);
        if (v.type === "pointerup" && target && b && e.getBlock(target))
          e.transact(() => {
            e.removeBlocks([source]);
            e.insertBlocks([b], target, place);
          });
      }
    }
    document.addEventListener("pointermove", move, { signal });
    document.addEventListener("pointerup", end, { signal });
    document.addEventListener("pointercancel", end, { signal });
  };
  grip.addEventListener(
    "click",
    (ev) => {
      if (moving) ev.stopImmediatePropagation();
    },
    true,
  );
  const unside = sm.store.subscribe(({ currentVal: v }: any) => {
    if (moving || side.matches(":hover")) return;
    if (!v?.show && e.isFocused() && e.isEditable) return;
    side.hidden = !v?.show || !e.isEditable;
    if (!side.hidden) {
      const row = root.querySelector<HTMLElement>(
        '.bn-block[data-id="' + CSS.escape(v.blockId) + '"] .bn-block-content',
      );
      if (row) placeHandle(row);
    }
  });
  root.addEventListener("pointermove", (ev) => {
    if (moving || !e.isEditable || ev.buttons) return;
    const row = (ev.target as Element).closest<HTMLElement>(
      ".bn-block-content",
    );
    if (row) placeHandle(row);
  });
  function placeHandle(row: HTMLElement) {
    const key = row.closest<HTMLElement>("[data-id]")?.dataset.id;
    if (!key || !row) return;
    id = key;
    side.hidden = false;
    const r = row.getBoundingClientRect(),
      box = root.getBoundingClientRect();
    side.style.left =
      (row.closest(".bn-toggle-frame")?.getBoundingClientRect().left ??
        r.left) -
      box.left -
      52 +
      "px";
    const first = row.querySelector<HTMLElement>(
      ".code-head,.bn-inline-content",
    );
    const line = first?.getBoundingClientRect();
    const height =
      first && line
        ? Math.min(
            line.height,
            parseFloat(getComputedStyle(first).lineHeight) || line.height,
          )
        : Math.min(r.height, 32);
    const center = first?.classList.contains("code-head")
      ? line!.top + line!.height / 2
      : (line?.top ?? r.top) + height / 2;
    side.style.top = center - box.top - side.offsetHeight / 2 + "px";
  }
  root.addEventListener(
    "keydown",
    (ev) => {
      if (ev.isComposing || !e.isEditable) return;
      const consume = () => {
        ev.preventDefault();
        ev.stopImmediatePropagation();
      };
      if (
        ev.key === "Enter" &&
        !slash &&
        !ev.shiftKey &&
        !ev.altKey &&
        !ev.metaKey &&
        !ev.ctrlKey &&
        e._tiptapEditor.state.selection.empty
      ) {
        const block = e.getTextCursorPosition().block;
        const sel = e._tiptapEditor.state.selection.$from;
        if (
          block.type === "toggleListItem" &&
          sel.parentOffset === sel.parent.content.size
        ) {
          consume();
          const toggle = root.querySelector<HTMLButtonElement>(
            '.bn-block[data-id="' +
              CSS.escape(block.id) +
              '"] .bn-toggle-button',
          );
          if (!sel.parentOffset && !block.children.length) {
            e.updateBlock(block, { type: "paragraph" });
            return;
          }
          const [added] = e.insertBlocks(
            [{ type: "paragraph" }],
            block,
            toggle?.ariaExpanded === "true" ? "first-child" : "after",
          );
          e.setTextCursorPosition(added, "start");
          return;
        }
      }
      if (ev.key === "Escape") {
        close();
        return;
      }
      if ((ev.ctrlKey || ev.metaKey) && ev.key === "k") {
        consume();
        link();
        return;
      }
      for (const p of o.plugins || [])
        if (p.shortcut && ev.key === p.shortcut && ev.altKey) {
          consume();
          add(p.type);
          return;
        }
      if (slash && ["ArrowDown", "ArrowUp", "Enter"].includes(ev.key)) {
        consume();
        const items = pop.querySelectorAll("button");
        if (ev.key === "Enter") return items[active]?.click();
        items[active]?.classList.remove("chosen");
        active =
          (active + (ev.key === "ArrowDown" ? 1 : -1) + items.length) %
          items.length;
        items[active]?.classList.add("chosen");
        items[active]?.scrollIntoView({ block: "nearest" });
      }
    },
    true,
  );
  const clearRange = () => {
    root
      .querySelectorAll(".ink-picked")
      .forEach((n) => n.classList.remove("ink-picked"));
    range = [];
  };
  document.addEventListener(
    "pointerdown",
    (ev) => {
      if (
        !ev.composedPath().includes(pop) &&
        !ev.composedPath().includes(bar)
      ) {
        close();
        clearRange();
        if (!bar.classList.contains("pinned")) bar.hidden = true;
      }
    },
    { signal, capture: true },
  );
  root.addEventListener("pointerdown", (ev) => {
    if (
      root.clientWidth <= 520 ||
      !e.isEditable ||
      ev.button ||
      ev.clientX > root.getBoundingClientRect().left + 48 ||
      side.contains(ev.target as Node) ||
      pop.contains(ev.target as Node) ||
      bar.contains(ev.target as Node)
    )
      return;
    ev.preventDefault();
    const y = ev.clientY;
    const move = (v: PointerEvent) => {
      clearRange();
      root.querySelectorAll<HTMLElement>(".bn-block-content").forEach((n) => {
        const r = n.getBoundingClientRect(),
          b = n.closest<HTMLElement>("[data-id]");
        if (
          b?.dataset.id &&
          r.bottom > Math.min(y, v.clientY) &&
          r.top < Math.max(y, v.clientY) &&
          !b.closest(".ink-picked")
        ) {
          b.classList.add("ink-picked");
          range.push(b.dataset.id);
        }
      });
    };
    document.addEventListener("pointermove", move, { signal });
    document.addEventListener(
      "pointerup",
      (v) => {
        document.removeEventListener("pointermove", move);
        if (range.length)
          blockMenu(range, new DOMRect(v.clientX, v.clientY, 1, 1));
      },
      { once: true, signal },
    );
  });
  if (matchMedia("(pointer:coarse)").matches || root.clientWidth <= 520) {
    bar.hidden = false;
    bar.classList.add("pinned");
    root.prepend(bar);

    if (matchMedia("(pointer:coarse)").matches) {
      const block = button(
        bar,
        tr("块操作"),
        () =>
          blockMenu(
            [e.getTextCursorPosition().block.id],
            block.getBoundingClientRect(),
          ),
        GripVertical,
      );
    }
  }
  refreshTools();
  const offFormat = e.onChange(refreshTools);
  return () => {
    offFormat();
    off();
    unsub();
    root.dispatchEvent(new Event("ink-dispose"));
    unside();
    ac.abort();
  };
}

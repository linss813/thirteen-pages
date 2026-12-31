import { documentHTML } from "./export-html";
import { tr, languages, locale, preference } from "../../packages/i18n";
import { inlineComments } from "./comments";
import { createId } from "../../packages/core/id";
import { createRoot } from "react-dom/client";
import { createElement as react } from "react";
import {
  createElement,
  Languages,
  X,
  Copy,
  PanelLeft,
  FolderPlus,
  Folder,
  FolderInput,
  Search,
  SquarePen,
  Plus,
  ChevronsLeft,
  CloudCheck,
  Star,
  Ellipsis,
  ChevronRight,
  ChevronDown,
  Download,
  Upload,
  Eye,
  Pencil,
  ArrowUp,
  ArrowDown,
  Trash2,
  FileText,
  Archive,
  FileJson,
  Undo2,
  Redo2,
  CircleHelp,
  HardDrive,
  Columns2,
  Image as Picture,
  Type,
  Pin,
  Check,
  Settings2,
} from "lucide";
import {
  createEditor,
  type Doc,
  exportBundle,
  importBundle,
} from "../../packages/core";
import { audioType, check, valid } from "../../packages/io";
import {
  list,
  remove,
  put,
  read,
  uploadAudio,
  uploadImage,
} from "../../packages/storage";
import { fresh, seeds } from "./seed";
import { landscape } from "./cover";
import "./style.css";
const logo =
  '<svg width="30" height="30" viewBox="0 0 32 32"><rect width="32" height="32" rx="9" fill="#346ee8"/><path fill="#fff" d="M6 9q6-1 9 2v14q-3-3-9-2zm11 2q4-3 9-2v14q-5-1-9 2z"/><path stroke="#346ee8" stroke-width="1.4" d="m20 15 4-1m-4 5 4-1"/></svg>';
const shell = `<aside><header><button id="workspace-brand" type="button">${logo}<strong>${tr("十三页")}</strong></button><span></span><div id="collapse"></div></header>
<div id="nav"></div><section id="docs"></section><footer></footer></aside>
<main><header id="top"></header><div id="dock" class="ink"></div><div id="reading"><div id="scroll"${routeId() || history.state?.room ? ' class="room-pending"' : ""}><article><div id="cover"></div><div class="title"><button id="emoji"></button><textarea rows="1" placeholder="${tr("无标题")}" aria-label="${tr("文档标题")}"></textarea></div><div id="edit"></div></article></div><nav id="outline" aria-label="${tr("章节目录")}" hidden></nav></div></main>
<div id="dropdown" hidden></div><div id="toast" hidden></div>`;
const $ = (s: string) => document.querySelector(s) as HTMLElement;
function button(
  parent: HTMLElement,
  icon: any,
  label: string,
  fn: () => any,
  only = false,
) {
  const b = document.createElement("button");
  b.type = "button";
  b.title = label;
  b.ariaLabel = label;
  if (icon) b.append(typeof icon === "string" ? icon : createElement(icon));
  if (!only) {
    const span = document.createElement("span");
    span.textContent = label;
    b.append(span);
  }
  b.onclick = (ev) => {
    ev.stopPropagation();
    if (dropdownAnchor !== b) $("#dropdown").hidden = true;
    Promise.resolve()
      .then(fn)
      .catch((err) => notify(err.message));
  };
  parent.append(b);
  return b;
}
let timer: any;
function notify(msg: string) {
  const t = $("#toast");
  t.hidden = false;
  t.textContent = msg;
  clearTimeout(timer);
  timer = setTimeout(() => (t.hidden = true), 4300);
}
let docs: Doc[] = [],
  current: Doc,
  api: ReturnType<typeof createEditor>,
  readonly = false,
  pinned = localStorage.getItem("ink-pinned") === "1",
  wide = false;
let serial = Promise.resolve(),
  saveTimer: any,
  dirty = false;
const name = (d: Doc) => d.title || tr("无标题");
function status(s: string) {
  const el = $("#state");
  if (el) el.textContent = s;
}
function flush() {
  clearTimeout(saveTimer);
  if (!dirty) return serial;
  dirty = false;
  const d = current;
  serial = serial
    .then(async () => {
      const rev = d.revision || 0,
        copy = { ...d, revision: rev + 1 };
      try {
        await put(copy, rev);
        d.revision = rev + 1;
        if (current === d && !dirty) status(tr("已保存"));
      } catch (err: any) {
        if (current === d) {
          dirty = true;
          status(tr("保存失败 · 重试"));
        }
        notify(err.message);
        throw err;
      }
    })
    .catch((err) => {
      serial = Promise.resolve();
      throw err;
    });
  return serial;
}
function change() {
  dirty = true;
  status(tr("保存中…"));
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => flush().catch(() => {}), 300);
}
const documentIcons = Array.from(
  "🗻📝🧭🌿🎨📚💡🚀📄📌📋📁🗂📅✅📊📈💼🛠💻🔬🧪💬💭🎯⭐🔥🎉🎵🎬📷🗺🏠☕🌱🌍🌙☀🔖🔑🔍🧩",
);
let dropdownAnchor: HTMLElement | DOMRect | undefined;
function menu(anchor: HTMLElement | DOMRect, items: any[][]) {
  const box = $("#dropdown");
  if (
    anchor instanceof HTMLElement &&
    dropdownAnchor === anchor &&
    !box.hidden
  ) {
    box.hidden = true;
    return;
  }
  dropdownAnchor = anchor;
  box.toggleAttribute("data-context", anchor instanceof DOMRect);
  box.classList.toggle(
    "emoji-grid",
    anchor instanceof HTMLElement && anchor.id === "emoji",
  );
  box.replaceChildren();
  box.hidden = false;
  for (const [icon, label, fn] of items) button(box, icon, label, fn);
  const r = anchor instanceof DOMRect ? anchor : anchor.getBoundingClientRect();
  box.style.left =
    Math.max(8, Math.min(innerWidth - box.offsetWidth - 12, r.left)) + "px";
  if (anchor instanceof DOMRect) {
    box.style.maxHeight = "";
    box.style.top =
      Math.max(8, Math.min(innerHeight - box.offsetHeight - 8, r.bottom + 6)) +
      "px";
  } else {
    const below = innerHeight - r.bottom - 14;
    const above = r.top - 14;
    const openAbove = box.scrollHeight > below && above > below;
    box.style.maxHeight = Math.max(32, openAbove ? above : below) + "px";
    box.style.top =
      (openAbove ? r.top - box.offsetHeight - 6 : r.bottom + 6) + "px";
  }
}
function toggle() {
  document.body.classList.toggle(innerWidth <= 760 ? "opened" : "closed");
}
const collapsed = new Set<string>();
type WorkspaceFolder = { id: string; title: string };
const folderKey = "ink-workspace-folders";
function readFolders(): WorkspaceFolder[] {
  try {
    return JSON.parse(localStorage.getItem(folderKey) || "[]");
  } catch {
    return [];
  }
}
function saveFolders(folders: WorkspaceFolder[]) {
  localStorage.setItem(folderKey, JSON.stringify(folders));
}
window.addEventListener("storage", (event) => {
  if (event.key === folderKey && current) draw();
});
function folderName(existing?: WorkspaceFolder) {
  const dlg = folderDialog(existing ? tr("重命名文件夹") : tr("新建文件夹"));
  const form = document.createElement("form");
  const input = document.createElement("input");
  input.placeholder = tr("文件夹名称");
  input.ariaLabel = tr("文件夹名称");
  input.value = existing?.title || "";
  input.required = true;
  input.maxLength = 80;
  const error = document.createElement("small");
  error.role = "alert";
  form.append(input, error);
  const submit = button(form, null, existing ? tr("保存") : tr("创建"), () =>
    form.requestSubmit(),
  );
  submit.className = "folder-primary";
  submit.type = "submit";
  submit.onclick = null;
  button(form, null, tr("取消"), () => dlg.close());
  dlg.append(form);
  form.onsubmit = (event) => {
    event.preventDefault();
    const title = input.value.trim();
    if (!title) {
      error.textContent = tr("请输入文件夹名称");
      return;
    }
    if (title === existing?.title) {
      dlg.close();
      return;
    }
    const folders = readFolders();
    if (folders.some((folder) => folder.title === title)) {
      error.textContent = tr("已存在同名文件夹");
      return;
    }
    saveFolders(
      existing
        ? folders.map((folder) =>
            folder.id === existing.id ? { ...folder, title } : folder,
          )
        : [...folders, { id: createId(), title }],
    );
    draw();
    topbar();
    dlg.close();
  };
  dlg.show();
  input.select();
}
function folderDialog(title: string) {
  const dlg = panel;
  const heading = document.createElement("strong");
  heading.textContent = title;
  dlg.replaceChildren(heading);
  return dlg;
}
let dragged: Doc | undefined;
function dropTarget(node: HTMLElement, folderId?: string) {
  node.ondragover = (event) => {
    if (!dragged) return;
    event.stopPropagation();
    if (dragged.folderId === folderId) return;
    event.preventDefault();
    event.dataTransfer!.dropEffect = "move";
    node.classList.add("folder-drop");
  };
  node.ondragleave = (event) => {
    if (!node.contains(event.relatedTarget as Node | null))
      node.classList.remove("folder-drop");
  };
  node.ondrop = (event) => {
    if (!dragged) return;
    event.stopPropagation();
    event.preventDefault();
    node.classList.remove("folder-drop");
    const doc = dragged;
    dragged = undefined;
    relocate(doc, folderId).catch((error) => notify(error.message));
  };
}
async function relocate(doc: Doc, folderId?: string) {
  if (doc.folderId === folderId) return;
  await flush();
  if (folderId && !readFolders().some((item) => item.id === folderId))
    throw Error(tr("该文件夹已删除"));
  const revision = doc.revision || 0;
  await put({ ...doc, folderId, revision: revision + 1 }, revision);
  doc.folderId = folderId;
  doc.revision = revision + 1;
  if (folderId) collapsed.delete(folderId);
  draw();
  topbar();
}
function moveDocument(doc: Doc) {
  const dlg = panel;
  dlg.replaceChildren();
  const heading = document.createElement("strong");
  heading.textContent =
    tr("移动「") + name(doc) + (locale === "en" ? "”" : "」");
  const choices = document.createElement("section");
  choices.className = "folder-choices";
  dlg.append(heading, choices);
  const folders = readFolders();
  for (const folder of [
    { id: undefined, title: tr("我的文档（根目录）") },
    ...folders,
  ]) {
    const move = button(choices, Folder, folder.title, async () => {
      await relocate(doc, folder.id);
      dlg.close();
    });
    move.disabled =
      folder.id ===
      (folders.some((item) => item.id === doc.folderId)
        ? doc.folderId
        : undefined);
  }
  button(dlg, null, tr("取消"), () => dlg.close());
  dlg.show();
}
function drawDocument(parent: HTMLElement, d: Doc) {
  const line = document.createElement("div");
  line.className = "doc" + (d === current ? " selected" : "");
  parent.append(line);
  line.draggable = true;
  line.ondragstart = (event) => {
    dragged = d;
    event.dataTransfer!.effectAllowed = "move";
    event.dataTransfer!.setData("application/x-inkleaf-document", d.documentId);
  };
  line.ondragend = () => {
    dragged = undefined;
    document
      .querySelectorAll(".folder-drop")
      .forEach((node) => node.classList.remove("folder-drop"));
  };
  const openButton = button(line, null, name(d), () => open(d));
  const icon = document.createElement("i");
  icon.className = "doc-icon";
  icon.setAttribute("aria-hidden", "true");
  icon.textContent = d.emoji || "📄";
  openButton.prepend(icon);
  const more = button(
    line,
    Ellipsis,
    tr("文档操作"),
    () => menu(more, actions(d)),
    true,
  );
}
function draw() {
  const box = $("#docs");
  box.replaceChildren();
  const folders = readFolders();
  const known = new Set(folders.map((folder) => folder.id));
  for (const [fav, label] of [
    [true, tr("收藏夹")],
    [false, tr("我的文档")],
  ] as const) {
    const arr = docs.filter((d) =>
      fav ? d.favorite : !known.has(d.folderId || ""),
    );
    if (fav && !arr.length) continue;
    const row = document.createElement("div");
    row.className = "group";
    const section = document.createElement("div");
    if (!fav) {
      section.className = "root-documents";
      dropTarget(section);
    }
    box.append(section);
    section.append(row);
    button(
      row,
      collapsed.has(label) ? ChevronRight : ChevronDown,
      label,
      () => {
        if (collapsed.has(label)) collapsed.delete(label);
        else collapsed.add(label);
        draw();
      },
    );
    if (!fav) {
      const add = button(
        row,
        Plus,
        tr("新建"),
        () =>
          menu(add, [
            [SquarePen, tr("新建文档"), () => create(fresh())],
            [FolderPlus, tr("新建文件夹"), () => folderName()],
          ]),
        true,
      );
      add.ariaHasPopup = "menu";
    }
    if (collapsed.has(label)) continue;
    if (!fav)
      for (const folder of folders) {
        const group = document.createElement("div");
        const header = document.createElement("div");
        header.className = "folder-row";
        group.className = "folder-group";
        dropTarget(group, folder.id);
        group.append(header);
        section.append(group);
        const expanded = !collapsed.has(folder.id);
        const label = button(
          header,
          expanded ? ChevronDown : ChevronRight,
          folder.title,
          () => {
            if (expanded) collapsed.add(folder.id);
            else collapsed.delete(folder.id);
            draw();
          },
        );
        label.ariaExpanded = String(expanded);
        label.querySelector("span")?.before(createElement(Folder));
        const more = button(
          header,
          Ellipsis,
          tr("文件夹操作"),
          () =>
            menu(more, [
              [
                Plus,
                tr("在此新建文档"),
                () => {
                  collapsed.delete(folder.id);
                  return create({ ...fresh(), folderId: folder.id });
                },
              ],
              [Pencil, tr("重命名文件夹"), () => folderName(folder)],
              [
                Trash2,
                tr("删除文件夹"),
                () => {
                  const dlg = folderDialog(
                    tr("删除「") +
                      folder.title +
                      (locale === "en" ? "”?" : "」？"),
                  );
                  const message = document.createElement("p");
                  message.textContent = tr("文件夹内的文档将回到根目录。");
                  dlg.append(message);
                  button(dlg, Trash2, tr("删除文件夹"), () => {
                    saveFolders(
                      readFolders().filter((item) => item.id !== folder.id),
                    );
                    dlg.close();
                    draw();
                    topbar();
                  });
                  button(dlg, null, tr("取消"), () => dlg.close());
                  dlg.show();
                },
              ],
            ]),
          true,
        );
        if (expanded) {
          const children = document.createElement("div");
          children.className = "folder-documents";
          group.append(children);
          for (const d of docs.filter((doc) => doc.folderId === folder.id))
            drawDocument(children, d);
        }
      }
    for (const d of arr) drawDocument(section, d);
  }
  const recent = Object.keys(localStorage).filter((k) =>
    /^joined:[a-f0-9]{48}$/.test(k),
  );
  recent.sort(
    (a, b) =>
      Number(!!localStorage.getItem("star:" + b)) -
      Number(!!localStorage.getItem("star:" + a)),
  );
  if (recent.length) {
    const group = document.createElement("div");
    group.className = "group";
    box.append(group);
    button(
      group,
      collapsed.has(tr("协作")) ? ChevronRight : ChevronDown,
      tr("协作文档"),
      () => {
        if (collapsed.has(tr("协作"))) collapsed.delete(tr("协作"));
        else collapsed.add(tr("协作"));
        draw();
      },
    );
    if (!collapsed.has(tr("协作")))
      for (const k of recent) {
        const row = document.createElement("div");
        row.className =
          "recent-room" + (activeRoom === k.slice(7) ? " selected" : "");
        row.dataset.room = k.slice(7);
        box.append(row);
        button(
          row,
          localStorage.getItem("star:" + k) ? Star : Users,
          localStorage.getItem(k) || tr("无标题"),
          async () => {
            if (activeRoom !== k.slice(7) || !api) await switchView(k.slice(7));
          },
        );
        button(
          row,
          Ellipsis,
          tr("管理记录"),
          () =>
            menu(row, [
              ...(localStorage.getItem("owner:" + k.slice(7))
                ? [
                    [
                      Settings2,
                      tr("管理权限"),
                      async () => {
                        const key = localStorage.getItem(
                          "owner:" + k.slice(7),
                        )!;
                        manage(key, await access(key));
                      },
                    ],
                  ]
                : []),
              [
                Trash2,
                tr("移除本机记录"),
                () => {
                  localStorage.removeItem(k);
                  localStorage.removeItem("star:" + k);
                  draw();
                },
              ],
            ]),
          true,
        );
      }
  }
}
function actions(d: Doc): any[][] {
  return [
    [FolderInput, tr("移动到文件夹"), () => moveDocument(d)],
    [
      Pencil,
      tr("重命名"),
      async () => {
        await open(d);
        readonly = false;
        api.setReadonly(false);
        topbar();
        const t = $("textarea") as HTMLTextAreaElement;
        t.readOnly = false;
        t.select();
      },
    ],
    [
      Star,
      d.favorite ? tr("取消收藏") : tr("添加收藏"),
      async () => {
        await flush();
        if (d === current) {
          d.favorite = !d.favorite;
          change();
          topbar();
        } else {
          const edited = {
            ...d,
            favorite: !d.favorite,
            revision: (d.revision || 0) + 1,
          };
          await put(edited, d.revision);
          Object.assign(d, edited);
        }
        draw();
      },
    ],
    [
      Trash2,
      tr("删除文档"),
      async () => {
        if (
          !(await ask(
            tr("删除文档"),
            tr("确定删除「") + name(d) + tr("」？删除后无法恢复。"),
            tr("确认删除"),
          ))
        )
          return;
        await flush();
        await remove(d.documentId);
        docs = docs.filter((x) => x !== d);
        if (current === d) {
          if (docs.length) await open(docs[0]);
          else await create(fresh());
        }
        draw();
      },
    ],
  ];
}
import { attachPanelResize } from "./resize";
import { attachOutline } from "./outline";
let outlineButton: HTMLButtonElement;
let roomTools:
  | {
      header: (top: HTMLElement) => void;
      read: typeof read;
      upload: typeof uploadImage;
      cover: () => void;
      copy: () => Promise<void>;
    }
  | undefined;
function renameFromHeader() {
  if (!current || readonly || viewer) return;
  const target = current;
  const dlg = folderDialog(tr("重命名文档"));
  const form = document.createElement("form");
  const field = document.createElement("input");
  field.className = "ink-field";
  field.ariaLabel = tr("文档标题");
  field.value = current.title;
  field.placeholder = tr("无标题");
  const save = document.createElement("button");
  save.type = "submit";
  save.textContent = tr("保存");
  const actions = document.createElement("div");
  actions.className = "ink-actions";
  button(actions, null, tr("取消"), () => dlg.close());
  actions.append(save);
  form.append(field, actions);
  dlg.append(form);
  form.onsubmit = (event) => {
    event.preventDefault();
    if (current !== target || readonly || viewer) return dlg.close();
    const title = $(".title textarea") as HTMLTextAreaElement;
    title.value = field.value.trim();
    title.dispatchEvent(new Event("input", { bubbles: true }));
    dlg.close();
  };
  dlg.show();
  field.select();
}
function appendHeaderTitle(top: HTMLElement, title: HTMLElement) {
  if (readonly || viewer) return top.append(title);
  const trigger = button(top, null, tr("重命名文档"), renameFromHeader, true);
  trigger.className = "header-rename";
  trigger.append(title, createElement(Pencil));
}
function topbar() {
  if (!current) return;
  $("#dock").hidden = readonly;
  $("main").classList.toggle("preview", readonly);
  const t = $("#top");
  t.replaceChildren();
  button(t, PanelLeft, tr("切换侧栏"), toggle, true);
  if (roomTools) roomTools.header(t);
  else {
    const folder = button(
      t,
      null,
      readFolders().find((folder) => folder.id === current.folderId)?.title ||
        (current.favorite ? tr("收藏夹") : tr("我的文档")),
      search,
    );
    folder.className = "crumb";
    t.append(createElement(ChevronRight));
    const title = document.createElement("b");
    title.textContent = name(current);
    appendHeaderTitle(t, title);
    const space = document.createElement("span");
    space.className = "spacer";
    t.append(space);
    const save = button(
      t,
      CloudCheck,
      dirty ? tr("保存中…") : tr("已保存"),
      flush,
    );
    save.className = "save";
    button(t, Users, tr("多人协作"), share, true);
    save.querySelector("span")!.id = "state";
    const fav = button(
      t,
      Star,
      current.favorite ? tr("取消收藏") : tr("添加收藏"),
      actions(current)[2][2],
      true,
    );
    fav.classList.toggle("gold", !!current.favorite);
  }
  if (!viewer)
    button(
      t,
      readonly ? Pencil : Eye,
      readonly ? tr("编辑") : tr("预览"),
      () => {
        readonly = !readonly;
        api.setReadonly(readonly);
        ($("textarea") as HTMLTextAreaElement).readOnly = readonly;
        topbar();
      },
      true,
    );
  t.append(outlineButton);
  const ex = button(t, Download, tr("导出"), () =>
    menu(ex, [
      [FileText, "Markdown (.md)", () => download("md")],
      [FileJson, tr("文档结构 (.json)"), () => download("json")],
      [Archive, tr("完整文档包 (.zip)"), () => download("zip")],
      [FileText, "HTML (.html)", () => download("html")],
      [Archive, tr("HTML 网页包 (.zip)"), () => download("html-zip")],
    ]),
  );
  ex.className = "export";
  const more = button(
    t,
    Ellipsis,
    tr("更多"),
    () =>
      menu(more, [
        ...(viewer
          ? []
          : [
              [Undo2, tr("撤销"), () => !readonly && api.undo()],
              [Redo2, tr("重做"), () => !readonly && api.redo()],
              [
                Type,
                pinned ? tr("隐藏常驻工具栏") : tr("显示常驻工具栏"),
                () => {
                  pinned = !pinned;
                  localStorage.setItem("ink-pinned", pinned ? "1" : "0");
                  const bar = $("main .ink-bar");
                  bar.classList.toggle("pinned", pinned);
                  bar.hidden = !pinned;
                  bar.style.left = bar.style.top = "";
                  if (pinned) $("#dock").append(bar);
                  else $("#edit .ink").append(bar);
                },
              ],
            ]),
        [
          Columns2,
          wide ? tr("标准宽度") : tr("全宽显示"),
          () => {
            wide = !wide;
            $("article").classList.toggle("wide", wide);
          },
        ],
        ...(viewer
          ? []
          : [
              [
                Picture,
                current.cover ? tr("更换封面") : tr("添加封面"),
                chooseCover,
              ],
            ]),
        ...(roomTools
          ? [[Download, tr("保存为本地副本"), roomTools.copy]]
          : actions(current)),
      ]),
    true,
  );
}
const art = landscape();
function cover() {
  const host = $("#cover"),
    source = current.cover;
  host.hidden = !source;
  host.innerHTML = source === true ? art : "";
  if (!source) return;
  if (typeof source === "object") {
    const img = document.createElement("img");
    img.alt = tr("文档封面");
    img.referrerPolicy = "no-referrer";
    host.append(img);
    img.onerror = () => {
      img.remove();
      host.insertAdjacentText("afterbegin", tr("图片无法显示，请更换封面"));
    };
    if (source.url.startsWith("asset:"))
      (roomTools?.read ?? read)(source.url).then((blob) => {
        if (!img.isConnected) return;
        if (!blob) {
          img.dispatchEvent(new Event("error"));
          return;
        }
        img.src = URL.createObjectURL(blob);
        urls.push(img.src);
      });
    else if (valid(source.url, false)) img.src = source.url;
  }
  const b = button(host, Picture, tr("更换封面"), chooseCover);
  b.className = "change-cover";
}
function chooseCover() {
  if (readonly) return;
  const d = current,
    dlg = panel;
  dlg.innerHTML = `<form class="covers"><strong>${tr("文档封面")}</strong><input type="url" aria-label="${tr("封面图片链接")}" placeholder="${tr("粘贴 https:// 图片链接")}" required><small role="alert"></small><div></div></form>`;
  const form = dlg.querySelector("form")!,
    row = form.querySelector("div")!,
    field = form.querySelector("input")!,
    msg = form.querySelector("small")!;
  const apply = (v: Doc["cover"]) => {
    if (d !== current || !dlg.isOpen() || !form.isConnected) return;
    d.cover = v;
    if (roomTools) roomTools.cover();
    else {
      cover();
      change();
    }
    dlg.close();
  };
  async function load(url: string, file?: File) {
    try {
      if (!file && !valid(url, false))
        throw Error(tr("仅支持 HTTP 或 HTTPS 图片地址"));
      msg.textContent = tr("正在载入…");
      const img = new Image();
      img.referrerPolicy = "no-referrer";
      img.src = url;
      await img.decode();
      if (!form.isConnected || !dlg.isOpen()) return;
      apply({
        url: file ? await (roomTools?.upload ?? uploadImage)(file) : url,
      });
    } catch {
      msg.textContent = tr("无法加载图片，请检查图片格式或链接。");
    } finally {
      if (file) URL.revokeObjectURL(url);
    }
  }
  form.onsubmit = (ev) => {
    ev.preventDefault();
    load(field.value.trim());
  };
  button(row, null, tr("应用链接"), () => form.requestSubmit());
  button(row, Upload, tr("上传图片"), () => {
    const f = document.createElement("input");
    f.type = "file";
    f.accept = "image/png,image/jpeg,image/webp,image/gif,image/avif";
    f.onchange = () => {
      const file = f.files?.[0];
      if (file) load(URL.createObjectURL(file), file);
    };
    f.click();
  });
  button(row, null, tr("默认插画"), () => apply(true));
  if (d.cover) button(row, null, tr("移除封面"), () => apply(false));
  button(row, null, tr("取消"), () => dlg.close());
  dlg.show();
}
let urls: string[] = [];
async function open(d: Doc) {
  if (roomActive) {
    await switchView("", true, d);
    return;
  }
  await flush();
  api?.destroy();
  $("#dock").replaceChildren();
  urls.forEach((u) => URL.revokeObjectURL(u));
  urls = [];
  current = d;
  localStorage.setItem("last", d.documentId);
  document.body.classList.remove("opened");
  draw();
  topbar();
  cover();
  $("#scroll").scrollTop = 0;
  const t = $("textarea") as HTMLTextAreaElement;
  t.value = d.title;
  t.readOnly = readonly;
  const resize = () => {
    t.style.height = "auto";
    t.style.height = t.scrollHeight + "px";
  };
  resize();
  t.oninput = () => {
    resize();
    d.title = t.value;
    draw();
    $("#top b").textContent = name(d);
    change();
  };
  t.onkeydown = (ev) => {
    if (!ev.isComposing && ev.key === "Enter") {
      ev.preventDefault();
      api.focus();
    }
  };
  const emoji = $("#emoji");
  emoji.textContent = d.emoji || "📄";
  emoji.onclick = (ev) => {
    ev.stopPropagation();
    if (!readonly)
      menu(
        emoji,
        documentIcons.map((x) => [
          x,
          "",
          () => {
            d.emoji = x;
            emoji.textContent = x;
            draw();
            change();
          },
        ]),
      );
  };
  api = createEditor($("#edit"), {
    defaultValue: d,
    readOnly: readonly,
    toolbar: pinned,
    uploadImage,
    uploadAudio,
    resolveAsset: async (u) => {
      if (!u.startsWith("asset:")) return u;
      const blob = await read(u);
      if (!blob) return "";
      const src = URL.createObjectURL(blob);
      urls.push(src);
      return src;
    },
    onChange: (next) => {
      d.blocks = next.blocks;
      change();
    },
  });
  const bar = $("#edit .ink-bar.pinned");
  if (bar) $("#dock").append(bar);
}
let creating: Promise<void> | undefined;
function create(d: Doc) {
  if (creating) return creating;
  creating = (async () => {
    await flush();
    const blank = (doc: Doc) =>
      !doc.title.trim() &&
      !doc.cover &&
      !doc.favorite &&
      doc.blocks.every(
        (block) =>
          block.type === "paragraph" &&
          !block.children?.length &&
          (!block.content || block.content.length === 0),
      );
    const isNewDraft = !d.title && !d.blocks.length;
    const folders = readFolders();
    const folderOf = (doc: Doc) =>
      folders.some((folder) => folder.id === doc.folderId)
        ? doc.folderId
        : undefined;
    const reusable = isNewDraft
      ? docs.find((doc) => folderOf(doc) === folderOf(d) && blank(doc))
      : undefined;
    if (!reusable) {
      await put(d);
      docs.unshift(d);
    }
    readonly = false;
    await open(reusable || d);
    if (isNewDraft) $("textarea").focus();
  })().finally(() => {
    creating = undefined;
  });
  return creating;
}
function search() {
  const dlg = panel;
  dlg.innerHTML = `<input placeholder="${tr("搜索文档标题或内容…")}" aria-label="${tr("搜索文档")}"><section></section>`;
  const q = dlg.querySelector("input")!,
    results = dlg.querySelector("section")!;
  function filter() {
    results.replaceChildren();
    const query = q.value.trim().toLowerCase();
    function text(v: any): string {
      if (typeof v === "string") return v;
      if (Array.isArray(v)) return v.map(text).join("");
      return v ? text(v.text ?? v.content ?? v.rows ?? v.cells) : "";
    }
    for (const d of docs) {
      const hits: { path: number[]; value: string; index: number }[] = [];
      function walk(items: any[], path: number[]) {
        items.forEach((b, i) => {
          const value = [
            text(b.content),
            b.props?.title,
            b.props?.description,
            b.props?.caption,
            b.props?.url,
          ]
            .filter(Boolean)
            .join(" ");
          const index = value.toLowerCase().indexOf(query);
          if (index >= 0) hits.push({ value, index, path: [...path, i] });
          if (b.children) walk(b.children, [...path, i]);
        });
      }
      if (query) walk(d.blocks, []);
      if (!hits.length && name(d).toLowerCase().includes(query))
        hits.push({ path: [], value: "", index: 0 });
      for (const hit of hits) {
        const btn = button(results, d.emoji, name(d), async () => {
          dlg.close();
          if (d !== current) await open(d);
          let blocks = api.editor.document;
          for (const [i, n] of hit.path.entries()) {
            const block = blocks[n];
            if (!block) break;
            const node = document.querySelector<HTMLElement>(
              '#edit .bn-block[data-id="' + CSS.escape(block.id) + '"]',
            );
            if (!node) break;
            if (i < hit.path.length - 1)
              node
                .querySelector<HTMLButtonElement>(
                  ":scope > .bn-toggle-frame > button[aria-expanded=false]",
                )
                ?.click();
            else {
              node.scrollIntoView({ block: "center" });
              node.classList.add("found");
              setTimeout(() => node.classList.remove("found"), 2200);
            }
            blocks = block.children;
          }
          if (!hit.path.length) $("#scroll").scrollTop = 0;
        });
        if (hit.value) {
          const preview = document.createElement("small"),
            mark = document.createElement("mark"),
            { value, index } = hit;
          mark.textContent = value.slice(index, index + query.length);
          preview.append(
            (index > 18 ? "…" : "") +
              value.slice(Math.max(0, index - 18), index),
            mark,
            value.slice(index + query.length, index + query.length + 38),
          );
          btn.querySelector("span")!.append(preview);
        }
      }
    }
    if (!results.childElementCount) results.textContent = tr("没有匹配的文档");
  }
  q.oninput = filter;
  q.onkeydown = (ev) => {
    if (ev.key === "Enter" && !ev.isComposing)
      results.querySelector("button")?.click();
  };
  filter();
  dlg.show();
  q.focus();
}
async function download(ext: string) {
  const d = { ...current, blocks: api.getJSON().blocks };
  if (ext === "md")
    notify(tr("Markdown 会简化嵌套和扩展块，本地图片请用完整文档包迁移"));
  if (ext === "json")
    notify(tr("JSON 只保存资源引用，携带图片请导出完整文档包"));
  const file =
    ext === "zip"
      ? new Blob([
          new Uint8Array(await exportBundle(d, roomTools?.read ?? read)),
        ])
      : ext === "html" || ext === "html-zip"
        ? await documentHTML(
            d,
            name(d),
            $("#edit .bn-editor"),
            document.querySelector<HTMLImageElement>("#cover img"),
            roomTools?.read ?? read,
            ext === "html-zip",
          )
        : new Blob([
            ext === "md" ? api.exportMarkdown() : JSON.stringify(d, null, 2),
          ]);
  const a = document.createElement("a");
  a.href = URL.createObjectURL(file);
  a.download = name(d) + (ext === "html-zip" ? "-html.zip" : "." + ext);
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 30000);
}
function load() {
  const f = document.createElement("input");
  f.type = "file";
  f.accept = ".md,.json,.zip,.txt";
  f.onchange = async () => {
    try {
      const file = f.files![0];
      let d: Doc;
      if (file.name.endsWith(".zip")) {
        const { doc, resources } = importBundle(
          new Uint8Array(await file.arrayBuffer()),
        );
        d = doc;
        const map = new Map<string, string>();
        for (const [id, b] of resources)
          map.set(
            id,
            await (audioType.test(b.type) ? uploadAudio : uploadImage)(b),
          );
        d = JSON.parse(JSON.stringify(d, (_, v) => map.get(v) || v));
      } else if (file.name.endsWith(".json")) d = JSON.parse(await file.text());
      else
        d = fresh(
          file.name.replace(/\.\w+$/, ""),
          "📄",
          api.editor.tryParseMarkdownToBlocks(await file.text()),
        );
      check(d);
      const test = createEditor(document.createElement("div"), {
        defaultValue: d,
      });
      d = test.getJSON();
      test.destroy();
      await create({
        ...d,
        documentId: createId(),
        folderId: undefined,
        revision: 0,
      });
    } catch (err: any) {
      notify(tr("无法导入 · ") + err.message);
    }
  };
  f.click();
}
import { modal } from "../../packages/ui/modal";
import "../../packages/ui/modal.css";
let panel: ReturnType<typeof modal>;
function ask(title: string, message: string, action: string) {
  return new Promise<boolean>((resolve) => {
    const dlg = folderDialog(title);
    const p = document.createElement("p");
    p.textContent = message;
    const row = document.createElement("div");
    row.className = "ink-actions";
    dlg.append(p, row);
    button(row, null, tr("取消"), () => dlg.close());
    button(row, null, action, () => {
      resolve(true);
      dlg.close();
    }).className = "danger";
    dlg.addEventListener("close", () => resolve(false), { once: true });
    dlg.show();
  });
}
type Role = "owner" | "editor" | "viewer";
type Access = {
  role: Role;
  id?: string;
  links?: Record<string, { role: Role; label: string }>;
};
const roles = { owner: tr("所有者"), editor: tr("可编辑"), viewer: tr("只读") };
async function access(
  key: string,
  action = "",
  link = "",
  role = "",
  label = "",
): Promise<Access> {
  const res = await fetch("/collab/access", {
    method: "POST",
    headers: {
      "X-Room-Key": key,
      "X-Room-Action": action,
      "X-Link": link,
      "X-Role": role,
      "X-Label": encodeURIComponent(label),
    },
  });
  if (!res.ok)
    throw Error(
      res.status === 403
        ? tr("邀请已撤销或没有访问权限")
        : tr("操作失败，请稍后重试"),
    );
  return res.json();
}
function restoreOwner(room: string) {
  const dlg = folderDialog(tr("恢复管理权限"));
  const msg = document.createElement("p");
  msg.textContent = tr(
    "仅限服务器管理员。请从服务器取得本房间的管理密钥，不要将密钥作为邀请链接分享。",
  );
  const field = document.createElement("input");
  field.type = "password";
  field.placeholder = tr("管理密钥");
  field.autocomplete = "off";
  dlg.append(msg, field);
  button(dlg, null, tr("验证并管理"), async () => {
    const key = field.value.trim();
    if (!/^[a-f0-9]{48}$/.test(key)) return notify(tr("密钥格式错误"));
    const data = await access(key);
    if (data.role !== "owner" || data.id !== room)
      return notify(tr("管理密钥与房间不匹配"));
    localStorage.setItem("owner:" + room, key);
    await switchView(room, false);
  });
  dlg.show();
}
function manage(key: string, data: Access) {
  const dlg = folderDialog(tr("管理协作权限"));
  const notice = document.createElement("p");
  notice.textContent = tr(
    "持有链接即可访问。只读成员仍可复制和导出。点权限可更改角色，撤销会立即断开该链接的连接。",
  );
  const list = document.createElement("section");
  list.className = "access-list";
  dlg.append(notice, list);
  function render(info: Access) {
    list.replaceChildren();
    for (const [id, v] of Object.entries(info.links || {})) {
      const row = document.createElement("div"),
        name = document.createElement("strong");
      name.textContent = ["默认编辑链接", "原编辑链接", "邀请链接"].includes(
        v.label,
      )
        ? tr(v.label)
        : v.label;
      row.append(name);
      button(row, null, roles[v.role] + " ▾", () => menuRole()).className =
        "role-choice";
      function menuRole() {
        const next = v.role === "viewer" ? "editor" : "viewer";
        row.replaceChildren(name);
        button(row, null, tr("取消"), () => render(info));
        button(row, null, tr("改为") + roles[next], async () =>
          render(await access(key, "change", id, next)),
        );
      }
      button(
        row,
        Copy,
        tr("复制链接"),
        async () => {
          const url = location.origin + "/#room=" + id;
          if (navigator.clipboard) await navigator.clipboard.writeText(url);
          else {
            const input = document.createElement("input");
            input.value = url;
            row.append(input);
            input.select();
            if (!document.execCommand("copy")) return;
            input.remove();
          }
          notify(
            locale === "en"
              ? "Invitation link copied"
              : tr("已复制") + roles[v.role] + tr("链接"),
          );
        },
        true,
      );
      button(
        row,
        Trash2,
        tr("撤销链接"),
        () => {
          row.replaceChildren(tr("撤销后该链接将立即失效。"));
          button(row, null, tr("取消"), () => render(info));
          button(row, null, tr("确认撤销"), async () =>
            render(await access(key, "remove", id)),
          );
        },
        true,
      );
      list.append(row);
    }
  }
  const form = document.createElement("div");
  form.className = "access-create";
  const label = document.createElement("input");
  label.placeholder = tr("备注，如「设计评审组」");
  label.maxLength = 40;
  form.append(label);
  for (const role of ["viewer", "editor"] as const)
    button(
      form,
      Plus,
      role === "viewer" ? tr("新建只读链接") : tr("新建编辑链接"),
      async () => {
        render(await access(key, "create", "", role, label.value));
        label.value = "";
      },
    );
  dlg.append(form);
  render(data);
  dlg.show();
}
let session = new AbortController(),
  roomActive = false,
  viewer = false;
let disconnect: (() => void) | undefined;
let routing = 0;
const initialTitle = document.title;
let activeRoom = "",
  isOffline = () => false;
function routeId() {
  return /^#room=([a-f0-9]{48})$/.exec(location.hash)?.[1] || "";
}
async function switchView(id: string, push = true, local?: Doc) {
  if (
    push &&
    roomActive &&
    isOffline() &&
    !(await ask(
      tr("尚未同步"),
      tr("连接已断开，请先保存本地副本，避免未同步的修改丢失。"),
      tr("仍然切换"),
    ))
  )
    throw Error(tr("已取消切换"));

  const turn = ++routing;
  await flush();
  if (turn !== routing) return;
  if (push)
    history.replaceState({ room: id }, "", location.pathname + location.search);
  activeRoom = id;
  isOffline = () => false;
  panel.close();
  panel.replaceChildren();
  session.abort();
  session = new AbortController();
  api?.destroy();
  api = undefined!;
  disconnect?.();
  disconnect = undefined;
  urls.forEach((u) => URL.revokeObjectURL(u));
  urls = [];
  roomActive = !!id;
  roomTools = undefined;
  readonly = viewer = false;
  current = undefined!;
  document.title = initialTitle;
  document.body.classList.remove("opened", "room");
  $("main").classList.remove("preview");
  $("#dropdown").hidden = true;
  $("#team")?.remove();
  $("#room-loading")?.remove();
  $("#scroll").classList.remove("room-pending");
  $("#room-search")?.remove();
  for (const s of ["#top", "#dock", "#edit", "#cover"]) $(s).replaceChildren();
  $(".title").innerHTML =
    `<button id="emoji"></button><textarea rows="1" placeholder="${tr("无标题")}" aria-label="${tr("文档标题")}"></textarea>`;
  $("#scroll").scrollTop = 0;
  if (id) {
    if ($("#docs").childElementCount === 0) draw();
    else {
      document
        .querySelectorAll("#docs .selected")
        .forEach((n) => n.classList.remove("selected"));
      document
        .querySelectorAll<HTMLElement>(".recent-room")
        .forEach((n) => n.classList.toggle("selected", n.dataset.room === id));
    }
    return joinRoom(id, session.signal);
  }
  await open(
    local ||
      docs.find((d) => d.documentId === localStorage.getItem("last")) ||
      docs[0],
  );
}
async function boot() {
  panel = modal($(".shell"), tr("十三页"));
  const brand = $("#workspace-brand");
  const brandKey = "ink-workspace-brand";
  let branding: { title?: string; icon?: string; image?: string } = {};
  try {
    branding = JSON.parse(localStorage.getItem(brandKey) || "{}") || {};
  } catch {}
  function drawBrand() {
    brand.innerHTML = logo + "<strong></strong>";
    brand.querySelector("strong")!.textContent = branding.title || tr("十三页");
    if (branding.image) {
      const image = document.createElement("img");
      image.className = "workspace-custom-image";
      image.alt = "";
      image.referrerPolicy = "no-referrer";
      image.onerror = () => {
        const fallback = document.createElement("span");
        fallback.innerHTML = logo;
        image.replaceWith(fallback);
      };
      image.src = branding.image;
      brand.firstElementChild?.replaceWith(image);
    } else if (branding.icon) {
      const icon = document.createElement("span");
      icon.className = "workspace-custom-icon";
      icon.textContent = branding.icon;
      brand.firstElementChild?.replaceWith(icon);
    }
    brand.title = tr("自定义工作区");
  }
  drawBrand();
  brand.onclick = (event) => {
    event.stopPropagation();
    const dialog = folderDialog(tr("自定义工作区"));
    const form = document.createElement("form");
    form.className = "workspace-brand-form";
    const title = document.createElement("input");
    for (const [field, label, value, max] of [
      [title, tr("工作区名称"), branding.title, 36],
    ] as const) {
      const wrapper = document.createElement("label");
      wrapper.textContent = label;
      field.className = "ink-field";
      field.value = value || "";
      field.maxLength = max;
      wrapper.append(field);
      form.append(wrapper);
    }
    title.placeholder = tr("十三页");
    const url = document.createElement("input");
    url.type = "url";
    url.className = "ink-field";
    url.placeholder = "https://…";
    url.ariaLabel = tr("图标链接");
    url.value = branding.image?.startsWith("data:") ? "" : branding.image || "";
    const file = document.createElement("input");
    file.type = "file";
    file.accept = "image/png,image/jpeg,image/webp,image/gif,image/avif";
    file.ariaLabel = tr("上传图标");
    let upload = branding.image?.startsWith("data:") ? branding.image : "";
    const error = document.createElement("small");
    error.role = "alert";
    let mode = upload ? "file" : "url";
    const label = document.createElement("label");
    label.textContent = tr("工作区图标");
    const options = document.createElement("div");
    options.className = "workspace-icon-options";
    const modes = [
      ["url", tr("图标链接")],
      ["file", tr("上传图标")],
    ] as const;
    const selections = modes.map(([kind, label]) =>
      button(options, null, label, () => {
        mode = kind;
        sync();
      }),
    );
    function sync() {
      url.hidden = url.disabled = mode !== "url";
      file.hidden = file.disabled = mode !== "file";
      selections.forEach(
        (control, i) => (control.ariaPressed = String(modes[i][0] === mode)),
      );
      error.textContent = "";
    }
    form.append(label, options, url, file, error);
    sync();
    file.onchange = async () => {
      const selected = file.files?.[0];
      if (!selected) return;
      save.disabled = true;
      try {
        if (!imageType.test(selected.type) || selected.size > 5000000)
          throw Error(tr("请选择 5 MB 以内的图片"));
        const bitmap = await createImageBitmap(selected);
        const canvas = document.createElement("canvas");
        const scale = Math.min(1, 128 / Math.max(bitmap.width, bitmap.height));
        canvas.width = Math.max(1, Math.round(bitmap.width * scale));
        canvas.height = Math.max(1, Math.round(bitmap.height * scale));
        canvas
          .getContext("2d")!
          .drawImage(bitmap, 0, 0, canvas.width, canvas.height);
        bitmap.close();
        upload = canvas.toDataURL("image/png");
        error.textContent = "";
      } catch {
        error.textContent = tr("请选择 5 MB 以内的图片");
      } finally {
        save.disabled = false;
      }
    };
    const save = document.createElement("button");
    save.type = "submit";
    save.textContent = tr("保存");
    const reset = button(form, null, tr("恢复默认"), () => {
      branding = {};
      localStorage.removeItem(brandKey);
      drawBrand();
      dialog.close();
    });
    const actions = document.createElement("div");
    actions.className = "ink-actions";
    actions.append(reset, save);
    form.append(actions);
    form.onsubmit = (event) => {
      event.preventDefault();
      const remote = mode === "url" ? url.value.trim() : "";
      if (remote && !valid(remote, false)) {
        error.textContent = tr("请输入完整的 HTTP 或 HTTPS 地址");
        return;
      }
      branding = {
        title: title.value.trim(),
        icon: remote || (mode === "file" && upload) ? undefined : branding.icon,
        image: mode === "file" ? upload : remote,
      };
      localStorage.setItem(brandKey, JSON.stringify(branding));
      drawBrand();
      dialog.close();
    };
    dialog.append(form);
    dialog.show();
  };
  outlineButton = attachOutline($("#scroll"), $("#outline"));
  attachPanelResize($(".shell > aside"), tr("调整侧栏宽度"), "right", 175, 400);
  attachPanelResize($("#outline"), tr("调整目录宽度"), "left", 155, 390);
  button($("#collapse"), ChevronsLeft, tr("收起侧栏"), toggle, true);
  window.addEventListener("popstate", () =>
    switchView(routeId(), false).catch((err) => notify(err.message)),
  );
  window.addEventListener("pagehide", flush);
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) flush();
  });
  document.addEventListener("click", (ev) => {
    if (!$("#dropdown").contains(ev.target as Node))
      $("#dropdown").hidden = true;
    if ((ev.target as Element).closest("main"))
      document.body.classList.remove("opened");
  });
  document.addEventListener("keydown", (ev) => {
    if (ev.key === "Escape" && panel.isOpen() && !ev.isComposing) panel.close();
    if (ev.key === "Escape") $("#dropdown").hidden = true;
  });
  await localView();
  await switchView(routeId() || history.state?.room || "", false);
}
async function localView() {
  docs = await list();
  if (!docs.length) {
    docs = localStorage.getItem("last") ? [fresh()] : structuredClone(seeds);
    await Promise.all(docs.map((d) => put(d)));
  }
  const sb = button($("#nav"), Search, tr("搜索"), search);
  sb.insertAdjacentHTML("beforeend", "<kbd>⌘ K</kbd>");

  button($("footer"), Upload, tr("导入文档"), load);
  button($("footer"), CircleHelp, tr("使用帮助"), () => {
    const guide =
      docs.find((x) => x.title === tr("使用指南")) ||
      docs.find(
        (x) =>
          ["使用指南", "Getting started"].includes(x.title) && x.emoji === "👋",
      );
    return guide
      ? open(guide)
      : create(fresh(tr("使用指南"), "👋", seeds.at(-1)!.blocks));
  });
  const languageButton = button($("footer"), Languages, tr("语言"), () => {
    menu(
      languageButton,
      Object.entries({ auto: tr("自动"), ...languages }).map(
        ([value, label]) => [
          preference === value ? Check : null,
          label,
          async () => {
            if (value === preference) return;
            if (isOffline()) return notify(tr("尚未同步"));
            await flush();
            localStorage.setItem("ink-language", value);
            location.reload();
          },
        ],
      ),
    );
  });
  languageButton.id = "language";
  const languageName = document.createElement("small");
  languageName.textContent = languages[locale];
  languageButton.append(languageName);
  const local = button($("footer"), HardDrive, tr("本地工作区"), () =>
    notify(tr("数据仅保存在当前浏览器，请定期导出完整文档包")),
  );
  local.className = "local";
  document.addEventListener("keydown", (ev) => {
    if (ev.key === "Escape") $("#dropdown").hidden = true;
    if (roomActive && ev.key === "k") return;
    if ((ev.metaKey || ev.ctrlKey) && !ev.defaultPrevented && !ev.isComposing) {
      if (ev.key === "k") {
        ev.preventDefault();
        search();
      }
      if (ev.key === "n") {
        ev.preventDefault();
        create(fresh());
      }
    }
  });
}
createRoot($("#root")).render(
  react("div", {
    className: "shell",
    dangerouslySetInnerHTML: { __html: shell },
    ref: (node: HTMLElement | null) => {
      if (node)
        boot().catch((e) => {
          console.error(e);
          notify(e.message);
        });
    },
  }),
);
import { onlineRoom } from "../../packages/collab";
import { blocksToYDoc } from "@blocknote/core/yjs";
import { encodeStateAsUpdate } from "yjs";
import { Users, ArrowLeft } from "lucide";

function share() {
  const dialog = panel;
  dialog.replaceChildren();
  const msg = document.createElement("p");
  dialog.append(msg);
  const key = "room:" + current.documentId;
  const existing = localStorage.getItem(key);
  msg.textContent = tr(
    "创建当前文档（含图片和封面）的协作副本，本地原文保持独立。任何持有链接的人均可编辑。请勿通过 HTTP 分享敏感信息。",
  );
  async function invite(id: string) {
    const secret = localStorage.getItem("owner:" + id);
    const info = secret ? await access(secret) : undefined;
    if (!dialog.contains(msg)) return;
    const shareId = info
      ? Object.keys(info.links || {}).find(
          (k) => info.links![k].role === "editor",
        )
      : id;
    dialog.replaceChildren(msg);
    msg.textContent = tr("任何持有链接的人均可编辑此协作副本。");
    if (shareId) {
      const input = document.createElement("input");
      input.readOnly = true;
      input.value = location.origin + "/#room=" + shareId;
      input.onclick = () => input.select();
      dialog.append(input);
      button(dialog, null, tr("复制邀请链接"), async () => {
        input.select();
        if (navigator.clipboard)
          await navigator.clipboard.writeText(input.value);
        else if (!document.execCommand("copy"))
          return notify(tr("请手动复制选中的链接"));
        notify(tr("已复制邀请链接"));
      });
    } else msg.textContent = tr("当前没有可编辑的邀请链接");
    button(dialog, Users, tr("进入协作"), () => switchView(id));
    if (info && secret)
      button(dialog, Settings2, tr("管理权限"), () => manage(secret, info));
  }
  if (existing)
    invite(existing).catch((err) => (msg.textContent = err.message));
  else {
    const source = current;
    const start = button(dialog, Users, tr("创建协作副本"), async () => {
      start.disabled = true;
      try {
        await flush();

        if (source !== current || !dialog.contains(start)) return;
        const doc = blocksToYDoc(api.editor, api.editor.document, "document");
        doc.getText("title").insert(0, current.title);
        doc.getMap("meta").set("emoji", current.emoji || "📄");
        doc.getMap("meta").set("cover", current.cover || false);
        for (const key of check(current)) {
          const blob = await read(key);
          if (!blob) throw Error(tr("本地图片缺失"));
          await addAsset(doc, key, blob);
        }
        const response = await fetch("/collab", {
          method: "POST",
          headers: { "Content-Type": "application/octet-stream" },
          body: new Uint8Array(encodeStateAsUpdate(doc)),
        });
        doc.destroy();
        if (!response.ok) throw Error(tr("创建失败，请检查协作服务或文档大小"));
        const { id, owner } = await response.json();
        localStorage.setItem("owner:" + id, owner);
        localStorage.setItem("joined:" + id, name(source));
        localStorage.setItem(key, id);
        if (dialog.isOpen() && dialog.contains(start)) await invite(id);
      } catch (err: any) {
        msg.textContent = err.message;
        start.disabled = false;
      }
    });
  }
  dialog.show();
}
import type { Doc as SharedDoc } from "yjs";
import { MessageSquare, MapPin, UserRoundPen } from "lucide";
const imageType = /^image\/(png|jpeg|webp|gif|avif)$/;
async function addAsset(doc: SharedDoc, key: string, file: Blob) {
  if (
    !imageType.test(file.type) &&
    !(audioType.test(file.type) && file.size <= 3000000)
  )
    throw Error(tr("请使用常见图片格式"));
  const data = new Uint8Array(await file.arrayBuffer());
  if (encodeStateAsUpdate(doc).length + data.length > 3800000)
    throw Error(tr("协作文档超出图片容量，请压缩或使用图片链接"));
  doc.getMap("images").set(key, { type: file.type, data });
  return key;
}
async function joinRoom(id: string, signal: AbortSignal) {
  document.body.classList.add("room");

  const team = document.createElement("section");
  team.id = "team";
  team.hidden = true;
  team.innerHTML = `<header><strong>${tr("协作与讨论")}</strong></header><div id="team-list"></div><div id="team-compose"></div>`;
  $("#reading").append(team);
  attachPanelResize(team, tr("调整讨论宽度"), "left", 230, 520);
  function teamOpen(show: boolean) {
    team.hidden = !show;
    if (show) outlineButton.ariaExpanded = "false";
    else outlineButton.ariaExpanded = String(!$("#outline").hidden);
    $("#team-toggle")?.setAttribute("aria-expanded", String(show));
  }
  outlineButton.addEventListener(
    "click",
    (ev) => {
      if (!team.hidden) {
        teamOpen(false);
        if (!$("#outline").hidden) ev.stopImmediatePropagation();
      }
    },
    { signal, capture: true },
  );
  button(
    team.querySelector("header")!,
    X,
    tr("关闭讨论"),
    () => teamOpen(false),
    true,
  );
  document.addEventListener(
    "keydown",
    (ev) => {
      if (ev.key === "Escape" && !panel.isOpen() && !ev.isComposing)
        teamOpen(false);
    },
    { signal },
  );
  const loading = document.createElement("section");
  loading.id = "room-loading";
  loading.role = "status";
  const loadingText = document.createElement("strong");
  loadingText.textContent = tr("正在加载协作文档…");
  loading.append(loadingText);
  $("#scroll").classList.add("room-pending");
  $("#scroll").append(loading);
  const t = $(".title textarea") as HTMLTextAreaElement;
  t.disabled = true;
  const key = localStorage.getItem("owner:" + id) || id;
  let info: Access;
  try {
    info = await access(key);
  } catch (err: any) {
    if (signal.aborted) return;
    loadingText.textContent = err.message;
    loading.classList.add("failed");
    button($("#top"), ArrowLeft, tr("返回工作区"), () => switchView(""));
    button($("#top"), Settings2, tr("恢复管理权限"), () => restoreOwner(id));
    return;
  }
  if (signal.aborted) return;
  viewer = readonly = info.role === "viewer";
  t.readOnly = viewer;
  const n = crypto.getRandomValues(new Uint16Array(1))[0];
  const colors = [
    "#2563eb",
    "#dc2626",
    "#059669",
    "#9333ea",
    "#c2410c",
    "#0891b2",
    "#0f766e",
    "#4d7c0f",
    "#a16207",
    "#be185d",
    "#be123c",
    "#4338ca",
    "#0369a1",
    "#7c3aed",
    "#475569",
    "#374151",
  ];
  const user = {
    name: localStorage.getItem("ink-name") || tr("访客") + n,
    color: localStorage.getItem("ink-color") || colors[n % colors.length],
  };
  const { provider, doc, extension, destroy } = onlineRoom(
    location.origin.replace(/^http/, "ws") + "/collab",
    key,
    user,
    info.role,
  );
  disconnect = destroy;
  isOffline = () => !!api && !provider.synced;
  provider.on("connection-close", (event: CloseEvent | null) => {
    if (signal.aborted) return;
    if (event?.code === 4003) {
      provider.disconnect();
      void switchView(id, false);
    }
  });
  const awareness = provider.awareness;
  const members = document.createElement("section"),
    thread = document.createElement("section");
  $("#team-list").append(members, thread);
  const state = document.createElement("b");
  const jump = (block: string) => {
    const el =
      block &&
      $("#edit").querySelector<HTMLElement>(
        '.bn-block[data-id="' + CSS.escape(block) + '"]',
      );
    if (el) {
      let node = el.parentElement?.closest(".bn-block");
      while (node) {
        node
          .querySelector<HTMLButtonElement>(
            ":scope > .bn-toggle-frame > button[aria-expanded=false]",
          )
          ?.click();
        node = node.parentElement?.closest(".bn-block");
      }
    }
    if (!el || !el.getClientRects().length)
      return notify(tr("段落已折叠、已删除或尚未选中"));
    document.body.classList.remove("opened");
    if (innerWidth < 1100) teamOpen(false);
    el.scrollIntoView({ block: "center" });
    el.animate(
      [{ background: "#cfe2ff" }, { background: "transparent" }],
      matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : 1400,
    );
  };
  function presence() {
    const people = [...awareness.getStates()].filter(([, p]) => p.user);
    const label = document.createElement("h4");
    label.textContent = tr("在线成员");
    members.replaceChildren(label);
    for (const [client, p] of people) {
      const me = client === doc.clientID;
      const dot = document.createElement("i");
      dot.style.backgroundColor = p.user.color;
      const row = button(
        members,
        null,
        String(p.user.name).slice(0, 16) + (me ? tr("（我）") : ""),
        () => (me ? profile() : jump(String(p.block || ""))),
      );
      row.prepend(dot);
      row.title = me
        ? tr("修改我的昵称和颜色")
        : tr("定位到成员正在编辑的段落");
      row.append(createElement(me ? UserRoundPen : MapPin));
    }
    state.textContent = provider.synced
      ? people.length + tr(" 人在线")
      : tr("正在重连…");
  }
  function profile() {
    const dlg = panel;
    dlg.innerHTML = `<form class="identity"><strong>${tr("我的协作身份")}</strong><input aria-label="${tr("昵称")}" maxlength="16" required><div></div><button type="submit">${tr("保存身份")}</button></form>`;
    const field = dlg.querySelector("input")!;
    field.value = user.name;
    let selected = user.color;
    const row = dlg.querySelector("div")!;
    for (const c of colors) {
      const b = button(
        row,
        null,
        c,
        () => {
          selected = c;
          row
            .querySelectorAll("button")
            .forEach((x) => (x.ariaPressed = String(x === b)));
        },
        true,
      );
      b.style.backgroundColor = c;
      b.ariaPressed = String(selected === c);
    }
    dlg.querySelector("form")!.onsubmit = (e) => {
      e.preventDefault();
      if (!field.value.trim()) {
        let hint = dlg.querySelector("small");
        if (!hint) {
          hint = document.createElement("small");
          hint.role = "alert";
          field.after(hint);
        }
        hint.textContent = tr("请输入昵称");
        field.focus();
        return;
      }
      user.name = field.value.trim();
      user.color = selected;
      localStorage.setItem("ink-name", user.name);
      localStorage.setItem("ink-color", selected);
      awareness.setLocalStateField("user", { ...user });
      dlg.close();
    };
    dlg.show();
    field.select();
  }
  awareness.on("change", presence);
  provider.on("status", ({ status }: any) => {
    if (status !== "connected") {
      state.textContent = tr("正在重连…");
      if (!api)
        loadingText.textContent = tr("连接失败，正在重试，请检查邀请链接");
    } else if (!api) {
      loadingText.textContent = tr("正在加载协作文档…");
    }
  });
  provider.on("sync", (ready: boolean) => {
    if (!ready) return;
    presence();
    if (api || signal.aborted) return;
    current = fresh();
    const meta = doc.getMap<any>("meta");
    const sharedRead = async (key: string) => {
      const image = doc.getMap<any>("images").get(key);
      if (
        image?.data instanceof Uint8Array &&
        (imageType.test(image.type) || audioType.test(image.type))
      )
        return new Blob([new Uint8Array(image.data)], { type: image.type });
    };
    const upload = (file: Blob) => addAsset(doc, "asset:" + createId(), file);
    roomTools = {
      header(top) {
        const accessMembers = button(
          top,
          null,
          tr("在线成员"),
          () => teamOpen(!!team.hidden),
          true,
        );
        accessMembers.append(state);
        accessMembers.className = "member-count";
        const roomTitle = document.createElement("b");
        roomTitle.className = "room-name";
        roomTitle.textContent = name(current);
        appendHeaderTitle(top, roomTitle);
        const space = document.createElement("span");
        space.className = "spacer";
        top.append(space);
        button(top, Search, tr("搜索正文"), find, true).id = "room-search";
        const starKey = "star:joined:" + id;
        const starred = !!localStorage.getItem(starKey);
        const star = button(
          top,
          Star,
          starred ? tr("取消收藏") : tr("添加收藏"),
          () => {
            if (starred) localStorage.removeItem(starKey);
            else localStorage.setItem(starKey, "1");
            topbar();
            draw();
            notify(starred ? tr("已取消收藏") : tr("已置顶到本机协作文档"));
          },
          true,
        );
        star.classList.toggle("gold", starred);
        const toggleTeam = button(
          top,
          MessageSquare,
          tr("段落讨论"),
          () => {
            teamOpen(!!team.hidden);
            if (team.hidden) return;
            if (!compose.value.trim() && !parent) selectTarget();
            thread.scrollIntoView({ block: "nearest" });
            if (!readonly) compose.focus({ preventScroll: true });
          },
          true,
        );
        toggleTeam.id = "team-toggle";
        const badge = document.createElement("span");
        badge.className = "team-comment-count";
        badge.textContent = String(
          [...comments.values()].filter((item) => item && !item.done).length,
        );
        badge.ariaLabel = tr("进行中") + " · " + badge.textContent;
        toggleTeam.append(badge);
        toggleTeam.ariaExpanded = String(!team.hidden);
        const role = button(
          top,
          Users,
          info.role === "owner" ? tr("管理权限") : roles[info.role],
          async () => {
            if (info.role === "owner") manage(key, await access(key));
            else
              menu(role, [
                [
                  Users,
                  tr("当前权限 · ") + roles[info.role],
                  () => notify(tr("只有所有者可以管理邀请链接")),
                ],
                [Settings2, tr("恢复管理权限"), () => restoreOwner(id)],
              ]);
          },
        );
        role.className = "room-role";
      },
      read: sharedRead,
      upload,
      cover: () => meta.set("cover", current.cover),
      async copy() {
        const d = {
          ...current,
          documentId: createId(),
          blocks: api.getJSON().blocks,
          revision: 1,
        };
        const map = new Map<string, string>();
        for (const key of check(d)) {
          const blob = await sharedRead(key);
          if (!blob) throw Error(tr("图片缺失"));
          map.set(
            key,
            await (audioType.test(blob.type) ? uploadAudio : uploadImage)(blob),
          );
        }
        const copy = JSON.parse(JSON.stringify(d, (_, v) => map.get(v) || v));
        await put(copy);
        docs.unshift(copy);
        draw();
        notify(tr("已保存至本地工作区"));
      },
    };
    api = createEditor($("#edit"), {
      collaboration: extension,
      readOnly: viewer,
      toolbar: pinned,
      uploadImage: upload,
      uploadAudio: async (file) => {
        if (!audioType.test(file.type) || file.size > 3000000)
          throw Error(tr("请选择 3 MB 以内的音频文件"));
        return upload(file);
      },
      resolveAsset: async (u) => {
        if (!u.startsWith("asset:")) return u;
        const blob = await sharedRead(u);
        if (!blob) return "";
        const src = URL.createObjectURL(blob);
        urls.push(src);
        return src;
      },
    });
    const bar = $("#edit .ink-bar.pinned");
    if (bar) $("#dock").append(bar);
    const emoji = $("#emoji");
    function renderMeta() {
      emoji.textContent = String(meta.get("emoji") || "📄").slice(0, 12);
      const v = meta.get("cover");
      current.emoji = emoji.textContent;
      current.cover = v === true || typeof v?.url === "string" ? v : false;
      cover();
    }
    meta.observe(renderMeta);
    renderMeta();
    emoji.onclick = (ev) => {
      ev.stopPropagation();
      if (!readonly)
        menu(
          emoji,
          documentIcons.map((x) => [x, "", () => meta.set("emoji", x)]),
        );
    };
    function sendPosition() {
      const block = api.editor.getTextCursorPosition().block.id;
      if (awareness.getLocalState()?.block !== block)
        awareness.setLocalStateField("block", block);
    }

    const comments = doc.getMap<{
      name: string;
      body: string;
      block: string;
      time: number;
      done: boolean;
      quote?: string;
    }>("discussion");
    const replies = doc.getMap<{
      thread: string;
      body: string;
      name: string;
      time: number;
    }>("replies");
    const targetHint = document.createElement("button");
    targetHint.className = "target-hint";
    targetHint.title = tr("定位评论段落");
    $("#team-compose").append(targetHint);
    let anchor = "",
      quote = "";
    function excerpt(block: string) {
      const node = $("#edit").querySelector<HTMLElement>(
        '.bn-block[data-id="' + CSS.escape(block) + '"] .bn-block-content',
      );
      if (!node) return tr("原段落已删除");
      const copy = node.cloneNode(true) as HTMLElement;
      copy
        .querySelectorAll("button,.code-head,.bn-collaboration-cursor__base")
        .forEach((n) => n.remove());
      return (
        copy.textContent?.trim().replace(/\s+/g, " ").slice(0, 72) ||
        (node.querySelector("img") ? tr("图片") : tr("空白段落"))
      );
    }
    function selectTarget() {
      targetHint.title = tr("定位评论段落");
      anchor = api.editor.getTextCursorPosition().block.id;
      quote =
        api.editor.getSelectedText().trim().slice(0, 72) || excerpt(anchor);
      targetHint.textContent = tr("引用 · ") + quote;
    }
    targetHint.onclick = () => jump(anchor);
    const replyTo = document.createElement("div");
    $("#team-compose").append(replyTo);
    let parent = "";
    function reply(key: string) {
      if (parent && key && parent !== key && compose.value.trim())
        return notify(tr("请先发送或取消当前回复"));
      if (!parent && key) draft = compose.value;
      if (key !== parent) compose.value = key ? "" : draft;
      parent = key;
      targetHint.hidden = !!key;
      compose.placeholder = key ? tr("输入回复…") : tr("评论当前段落…");
      replyTo.replaceChildren();
      if (key)
        button(
          replyTo,
          null,
          tr("回复 ") + comments.get(key)?.name + tr(" · 取消"),
          () => reply(""),
        );
      compose.focus();
    }
    const compose = document.createElement("input");
    let draft = "";
    compose.placeholder = tr("评论当前段落…");
    api.editor.onSelectionChange(() => {
      sendPosition();
      if (
        document.activeElement !== compose &&
        !parent &&
        !compose.value.trim()
      )
        selectTarget();
    });
    sendPosition();
    selectTarget();
    compose.onfocus = () => {
      if (!parent && !compose.value.trim()) selectTarget();
    };
    compose.oninput = () => {
      if (!parent && !compose.value) selectTarget();
    };
    compose.onkeydown = (ev) => {
      if (ev.key === "Escape") {
        if (parent) reply("");
        else {
          if (!compose.value.trim()) selectTarget();
          api.focus();
        }
      }
      if (ev.key === "Enter" && ev.isComposing) ev.stopPropagation();
    };
    const editor = $("#edit .bn-editor");
    const showComment = inlineComments(
      editor,
      comments,
      replies,
      user,
      () => readonly,
      notify,
      signal,
    );
    const dropdown = $("#dropdown");
    function selectionMenu(ev: MouseEvent, tableActions?: HTMLElement) {
      if (
        !tableActions &&
        (ev.defaultPrevented || (ev.target as Element).closest("td, th"))
      )
        return;
      if (readonly || !api.editor.isEditable) return;
      const selection = window.getSelection();
      if (!selection?.rangeCount || selection.isCollapsed) return;
      const range = selection.getRangeAt(0).cloneRange();
      if (!editor.contains(range.commonAncestorContainer)) return;
      const point = range.startContainer;
      const block = (
        point instanceof Element ? point : point.parentElement
      )?.closest<HTMLElement>(".bn-block")?.dataset.id;
      const text = api.editor.getSelectedText();
      if (!block || !text.trim()) return;
      const keyboard = !ev.clientX && !ev.clientY;
      if (
        !keyboard &&
        !Array.from(range.getClientRects()).some(
          (r) =>
            ev.clientX >= r.left - 2 &&
            ev.clientX <= r.right + 2 &&
            ev.clientY >= r.top - 2 &&
            ev.clientY <= r.bottom + 2,
        )
      )
        return;
      ev.preventDefault();
      const at = keyboard
        ? range.getBoundingClientRect()
        : new DOMRect(ev.clientX, ev.clientY);
      const actions: any[][] = [
        [
          MessageSquare,
          tr("评论"),
          () => {
            if (readonly) return;
            showComment(block, text.trim(), range);
          },
        ],
        [
          Copy,
          tr("复制"),
          async () => {
            if (navigator.clipboard) await navigator.clipboard.writeText(text);
            else {
              selection.removeAllRanges();
              selection.addRange(range);
              if (!document.execCommand("copy"))
                notify(tr("请使用键盘快捷键复制"));
            }
          },
        ],
      ];
      if (tableActions) {
        for (const [icon, label, action] of actions)
          button(tableActions, icon, label, action);
        return;
      }
      menu(at, actions);
      dropdown
        .querySelectorAll("button")
        .forEach((btn) => (btn.onmousedown = (e) => e.preventDefault()));
      if (keyboard) dropdown.querySelector("button")?.focus();
    }
    editor.addEventListener("contextmenu", (event) => selectionMenu(event), {
      signal,
    });
    $("#edit").addEventListener(
      "ink-table-context",
      (event) => {
        const { mouse, actions } = (event as CustomEvent).detail;
        dropdown.hidden = true;
        selectionMenu(mouse, actions);
      },
      { signal },
    );
    $("#scroll").addEventListener(
      "scroll",
      () => {
        if (dropdown.hasAttribute("data-context")) dropdown.hidden = true;
      },
      { signal },
    );
    compose.maxLength = 400;
    compose.ariaLabel = tr("段落评论");
    const form = document.createElement("form");
    form.append(compose);
    $("#team-compose").append(form);
    const submit = document.createElement("button");
    submit.textContent = tr("发送");
    form.append(submit);
    form.onsubmit = (e) => {
      e.preventDefault();
      if (!compose.value.trim() || readonly) return;
      if (parent) {
        if (!comments.has(parent) || comments.get(parent)?.done)
          return notify(tr("讨论已解决，请先重新打开"));
        replies.set(createId(), {
          thread: parent,
          body: compose.value.trim(),
          name: user.name,
          time: Date.now(),
        });
        const replied = parent;
        reply("");
        thread
          .querySelector<HTMLElement>(
            '[data-thread="' + CSS.escape(replied) + '"]',
          )
          ?.scrollIntoView({ block: "nearest" });
        return;
      } else {
        if (!api.editor.getBlock(anchor))
          return notify(tr("引用段落已删除，请清空评论并重新选择段落"));
        resolved = false;
        comments.set(createId(), {
          name: user.name,
          body: compose.value.trim(),
          time: Date.now(),
          block: anchor,
          quote,
          done: false,
        });
      }
      compose.value = "";
      selectTarget();
      thread.querySelector(".remark")?.scrollIntoView({ block: "nearest" });
    };
    let resolved = false;
    const filter = document.createElement("input");
    filter.type = "search";
    filter.placeholder = filter.ariaLabel = tr("搜索讨论");
    let oldestFirst = false;
    const filters = document.createElement("div");
    filters.className = "discussion-filters";
    const count = document.createElement("output");
    count.className = "discussion-count";
    const sort = button(
      filters,
      ArrowDown,
      tr("最新优先"),
      () => {
        oldestFirst = !oldestFirst;
        discussion();
      },
      true,
    );
    const statusTabs = document.createElement("div");
    statusTabs.className = "discussion-status";
    const statusButtons = [false, true].map((done) =>
      button(statusTabs, null, tr(done ? "已解决" : "进行中"), () => {
        resolved = done;
        discussion();
      }),
    );
    filters.append(statusTabs);
    filters.prepend(filter);
    filters.append(count);
    const results = document.createElement("div");
    thread.append(filters, results);
    filter.oninput = discussion;
    function discussion() {
      const term = filter.value.trim().toLowerCase();
      const entries = [...comments]
        .filter(
          ([key, v]) =>
            v &&
            v.done === resolved &&
            (!term ||
              [
                v.name,
                v.body,
                v.quote || excerpt(v.block),
                ...[...replies.values()]
                  .filter((r) => r?.thread === key)
                  .map((r) => r.name + " " + r.body),
              ].some((text) => text?.toLowerCase().includes(term))),
        )
        .sort((a, b) => (oldestFirst ? 1 : -1) * (a[1].time - b[1].time));
      count.value = String(entries.length);
      count.ariaLabel = tr("评论数量");
      statusButtons.forEach(
        (control, index) =>
          (control.ariaPressed = String(Boolean(index) === resolved)),
      );
      sort.replaceChildren(createElement(oldestFirst ? ArrowUp : ArrowDown));
      sort.title = sort.ariaLabel = tr(oldestFirst ? "最早优先" : "最新优先");
      sort.ariaPressed = String(oldestFirst);
      const badge = $("#team-toggle .team-comment-count");
      if (badge) {
        badge.textContent = String(
          [...comments.values()].filter((item) => item && !item.done).length,
        );
        badge.ariaLabel = tr("进行中") + " · " + badge.textContent;
      }
      results.replaceChildren();
      if (!entries.length)
        results.append(
          term
            ? tr("没有匹配的讨论")
            : resolved
              ? tr("暂时没有已解决的讨论")
              : tr("选中正文段落，在下方留言。"),
        );
      for (const [key, item] of entries) {
        const card = document.createElement("div"),
          body = document.createElement("p");
        card.className = "remark";
        card.dataset.thread = key;
        const source = button(
          card,
          null,
          item.quote || excerpt(String(item.block)),
          () => jump(String(item.block)),
        );
        source.className = "quote";
        source.title = tr("跳转至原段落");
        body.textContent = String(item.body);
        button(
          card,
          MapPin,
          String(item.name) +
            " · " +
            new Date(item.time).toLocaleTimeString(locale, {
              hour: "2-digit",
              minute: "2-digit",
            }),
          () => jump(String(item.block)),
        );
        card.append(body);
        for (const r of [...replies.values()]
          .filter((r) => r?.thread === key)
          .sort((a, b) => a.time - b.time)) {
          const line = document.createElement("p");
          line.className = "reply";
          line.textContent = r.name + "：" + r.body;
          card.append(line);
        }
        if (!resolved)
          button(card, null, tr("回复"), () => reply(key)).className = "answer";
        button(card, Check, resolved ? tr("重新打开") : tr("解决"), () => {
          if (!readonly) {
            if (parent === key && compose.value.trim())
              return notify(tr("请先发送或取消正在编辑的回复"));
            if (parent === key) reply("");
            comments.set(key, { ...item, done: !item.done });
          }
        });
        results.append(card);
      }
    }
    replies.observe(discussion);
    comments.observe(discussion);
    const find = () => {
      const dlg = panel;
      if (dlg.isOpen()) return;
      const query = document.createElement("input"),
        results = document.createElement("section");
      query.placeholder = tr("搜索协作正文");
      dlg.replaceChildren(query, results);
      query.oninput = () => {
        results.replaceChildren();
        const term = query.value.trim().toLowerCase();
        if (!term) return;
        for (const node of $("#edit").querySelectorAll<HTMLElement>(
          ".bn-block-content",
        )) {
          const copy = node.cloneNode(true) as HTMLElement;
          copy
            .querySelectorAll(
              "button,.code-head,.bn-collaboration-cursor__base",
            )
            .forEach((n) => n.remove());
          const text = copy.textContent || "";
          const at = text.toLowerCase().indexOf(term);
          if (at < 0) continue;
          button(
            results,
            Search,
            text.slice(Math.max(0, at - 12), at + 45),
            () => {
              dlg.close();
              jump(node.closest<HTMLElement>(".bn-block")!.dataset.id!);
            },
          );
        }
        if (!results.childElementCount)
          results.textContent = tr("未找到匹配段落");
      };
      dlg.show();
      query.focus();
    };

    document.addEventListener(
      "keydown",
      (ev) => {
        if (
          (ev.metaKey || ev.ctrlKey) &&
          ev.key === "k" &&
          !ev.isComposing &&
          !ev.defaultPrevented
        ) {
          ev.preventDefault();
          find();
        }
      },
      { signal },
    );
    discussion();
    topbar();
    const title = doc.getText("title");
    const render = () => {
      if (t.value !== title.toString()) t.value = title.toString();
      current.title = t.value;
      localStorage.setItem("joined:" + id, name(current));
      const row = $(".recent-room.selected button:first-child");
      if (!row) draw();
      else {
        row.title = row.ariaLabel = name(current);
        row.querySelector("span")!.textContent = name(current);
      }
      $("#top .room-name").textContent = name(current);
      document.title = name(current) + tr(" · 多人协作");
      t.style.height = "auto";
      t.style.height = t.scrollHeight + "px";
    };
    t.disabled = false;
    title.observe(render);
    $("#scroll").classList.remove("room-pending");
    loading.remove();
    render();
    $(".recent-room.selected")?.scrollIntoView({ block: "nearest" });
    t.oninput = () => {
      const next = t.value,
        old = title.toString();
      let a = 0,
        b = 0;
      while (a < Math.min(old.length, next.length) && old[a] === next[a]) a++;
      while (
        b < Math.min(old.length, next.length) - a &&
        old.at(-1 - b) === next.at(-1 - b)
      )
        b++;
      doc.transact(() => {
        title.delete(a, old.length - a - b);
        title.insert(a, next.slice(a, next.length - b));
      });
    };
    t.onkeydown = (e) => {
      if (!e.isComposing && e.key === "Enter") {
        e.preventDefault();
        api.focus();
      }
    };
  });
}

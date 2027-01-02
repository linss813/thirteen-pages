import {
  restoreWorkspace,
  locationFor,
  migrate,
  pickFolder,
  reconnect,
  syncFolder,
} from "./directory";
import { migrateSamples, space as spaceId } from "../../packages/storage";
import {
  markdown,
  dropped,
  importFolders,
  importDirectory,
  type Entry,
} from "./imports";
import { crop, prepare } from "./pictures";
import { documentHTML } from "./export-html";
import { findBar } from "./find";
import { translateArticle } from "./translate";
import {
  changeLanguage,
  tr,
  languages,
  locale,
  preference,
} from "../../packages/i18n";
import { inlineComments } from "./comments";
import {
  createCollectionsUI,
  type Collection,
  type CollectionSpace,
} from "./collections";
import {
  AccountRequestError,
  accountErrorMessage,
  postAccountAction,
} from "./account-request";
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
  Lock,
  ChevronsLeft,
  Cloud,
  CloudCheck,
  Star,
  Ellipsis,
  ChevronRight,
  ChevronDown,
  ChevronLeft,
  ChevronUp,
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
  Mail,
  MailCheck,
  ShieldCheck,
  KeyRound,
  CircleAlert,
  CheckCircle2,
  Send,
  Info,
  LogIn,
  EyeOff,
} from "lucide";
import {
  createEditor,
  type Doc,
  type Plugin,
  exportBundle,
  importBundle,
} from "../../packages/core";
import { audioType, check, valid } from "../../packages/io";
import {
  list,
  remove,
  put,
  putImported,
  read,
  uploadAudio,
  uploadImage,
} from "../../packages/storage";
import { fresh, collaborationGuide, guide as makeGuide } from "./seed";
import { landscape } from "./cover";
import "./style.css";
const accountEnabled =
  window.isSecureContext ||
  document.documentElement.dataset.lan === location.origin;
const invitation = (id: string) =>
  (account.shareOrigin ||
    document.documentElement.dataset.share ||
    location.origin) +
  "/#room=" +
  id;
const logo =
  '<svg width="30" height="30" viewBox="0 0 32 32"><rect width="32" height="32" rx="9" fill="#346ee8"/><path fill="#fff" d="M6 9q6-1 9 2v14q-3-3-9-2zm11 2q4-3 9-2v14q-5-1-9 2z"/><path stroke="#346ee8" stroke-width="1.4" d="m20 15 4-1m-4 5 4-1"/></svg>';
const shell = `<aside><header><button id="workspace-brand" type="button">${logo}<strong>${tr("十三页")}</strong></button><span></span><div id="collapse"></div></header>
<div id="nav"></div><section id="docs"></section><footer></footer></aside>
<main><header id="top"></header><div id="dock" class="ink"></div><div id="reading"><div id="scroll"${routeId() ? ' class="room-pending"' : ""}><article><div id="cover"></div><div class="title"><button id="emoji"></button><textarea rows="1" placeholder="${tr("无标题")}" aria-label="${tr("文档标题")}"></textarea></div><div id="edit"></div></article></div><div id="collection-page" hidden></div><nav id="outline" aria-label="${tr("章节目录")}" hidden></nav></div></main>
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
  pinned = true,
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
        await saveToFolder();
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
  if (document.body.classList.contains("link-reader") && innerWidth > 760) {
    document.body.classList.remove("closed");
    document.body.classList.toggle("reader-expanded");
    return;
  }
  document.body.classList.toggle(innerWidth <= 760 ? "opened" : "closed");
}
const collapsed = new Set<string>();
type WorkspaceFolder = { id: string; title: string; parentId?: string };
const folderKey = "ink-workspace-folders" + spaceId;
function readFolders(): WorkspaceFolder[] {
  try {
    return JSON.parse(localStorage.getItem(folderKey) || "[]");
  } catch {
    return [];
  }
}
async function saveToFolder() {
  try {
    await syncFolder();
    document.body.classList.remove("folder-offline");
  } catch {
    document.body.classList.add("folder-offline");
    notify(tr("已保存在浏览器，请在工作区重新授权文件夹"));
  }
}
function saveFolders(folders: WorkspaceFolder[]) {
  localStorage.setItem(folderKey, JSON.stringify(folders));
  void saveToFolder();
}
window.addEventListener("storage", (event) => {
  if (
    current &&
    (event.key === folderKey ||
      event.key?.startsWith(spaceId + "joined:") ||
      event.key?.startsWith(spaceId + "star:joined:"))
  )
    draw();
});
function folderName(
  existing?: WorkspaceFolder,
  space?: Space,
  zone: "personal" | "collab" = "collab",
  parent?: string,
) {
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
  form.onsubmit = async (event) => {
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
    const folders = space
      ? (zone === "personal" ? space.personalFolders : space.folders) || []
      : readFolders();
    const parentId = existing ? existing.parentId : parent;
    if (
      folders.some(
        (folder) =>
          folder.id !== existing?.id &&
          folder.title === title &&
          (folder.parentId || undefined) === (parentId || undefined),
      )
    ) {
      error.textContent = tr("已存在同名文件夹");
      return;
    }
    if (space) {
      submit.disabled = true;
      try {
        await organize(space, "folder", {
          name: title,
          folder: existing?.id,
          parent: parentId,
          zone,
        });
        dlg.close();
      } catch (e: any) {
        error.textContent = e.message;
        submit.disabled = false;
      }
      return;
    }
    saveFolders(
      existing
        ? folders.map((folder) =>
            folder.id === existing.id ? { ...folder, title } : folder,
          )
        : [...folders, { id: createId(), title, parentId }],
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
  dlg.className = "ink-modal";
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
  await saveToFolder();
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
  document.body.classList.toggle("empty-online", onlineSelected && !roomActive);
  const box = $("#docs");
  $("#nav .manage-docs")?.remove();
  box.replaceChildren();
  const localButton =
    document.querySelector<HTMLButtonElement>("footer .local");
  if (localButton) {
    const label = accountEnabled
      ? cloud?.name || tr("工作区")
      : localButton.dataset.localName || tr("离线本地工作区");
    localButton
      .querySelector("svg")
      ?.replaceWith(
        createElement(
          accountEnabled ? (cloud?.team ? Users : Cloud) : HardDrive,
        ),
      );
    localButton.querySelector("span")!.textContent = label;
    localButton.title = localButton.ariaLabel = label;
  }
  document.body.classList.toggle(
    "guest-room",
    roomActive && !account.name && !localManager,
  );
  if (roomActive && !account.name && !localManager) return;
  if (onlineSelected && cloud) {
    button($("#nav"), Folder, tr("文档管理"), manageDocuments).className = "manage-docs";
    cloudList(box);
    return;
  }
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
    if (!fav) {
      const visitedFolders = new Set<string>();
      const drawFolder = (folder: WorkspaceFolder, parent: HTMLElement) => {
        if (visitedFolders.has(folder.id)) return;
        visitedFolders.add(folder.id);
        const group = document.createElement("div");
        const header = document.createElement("div");
        header.className = "folder-row";
        group.className = "folder-group";
        dropTarget(group, folder.id);
        group.append(header);
        parent.append(group);
        const expanded = !collapsed.has(folder.id);
        const folderToggle = button(
          header,
          expanded ? ChevronDown : ChevronRight,
          folder.title,
          () => {
            if (expanded) collapsed.add(folder.id);
            else collapsed.delete(folder.id);
            draw();
          },
        );
        folderToggle.ariaExpanded = String(expanded);
        folderToggle.querySelector("span")?.before(createElement(Folder));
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
                FolderPlus,
                tr("新建子文件夹"),
                () => folderName(undefined, undefined, "collab", folder.id),
              ],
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
                  message.textContent = tr(
                    "文件夹及其中的所有子文件夹、文档都会被永久删除，无法恢复。",
                  );
                  dlg.append(message);
                  button(dlg, Trash2, tr("删除文件夹"), async () => {
                    const currentFolders = readFolders();
                    const doomed = new Set([folder.id]);
                    let changed = true;
                    while (changed) {
                      changed = false;
                      for (const item of currentFolders)
                        if (
                          !doomed.has(item.id) &&
                          doomed.has(item.parentId || "")
                        ) {
                          doomed.add(item.id);
                          changed = true;
                        }
                    }
                    const affected = docs.filter(
                      (doc) => doc.folderId && doomed.has(doc.folderId),
                    );
                    saveFolders(
                      currentFolders.filter((item) => !doomed.has(item.id)),
                    );
                    await flush();
                    for (const doc of affected) await remove(doc.documentId);
                    docs = docs.filter((doc) => !affected.includes(doc));
                    if (current && affected.includes(current)) {
                      if (docs.length) await open(docs[0]);
                      else await create(fresh());
                    }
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
          for (const child of folders.filter(
            (item) => item.parentId === folder.id,
          ))
            drawFolder(child, children);
          for (const d of docs.filter((doc) => doc.folderId === folder.id))
            drawDocument(children, d);
        }
      };
      for (const folder of folders.filter((item) => !item.parentId))
        drawFolder(folder, section);
      for (const folder of folders.filter(
        (item) => !visitedFolders.has(item.id),
      ))
        drawFolder(folder, section);
    }
    for (const d of arr) drawDocument(section, d);
  }
  const recent = Object.keys(localStorage)
    .filter((k) => k.startsWith(spaceId))
    .map((k) => k.slice(spaceId.length))
    .filter((k) => /^joined:[a-f0-9]{48}$/.test(k));
  recent.sort(
    (a, b) =>
      Number(!!localStorage.getItem(spaceId + "star:" + b)) -
      Number(!!localStorage.getItem(spaceId + "star:" + a)),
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
          localStorage.getItem(spaceId + "star:" + k) ? Star : Users,
          localStorage.getItem(spaceId + k) || tr("无标题"),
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
              ...(localStorage.getItem(spaceId + "owner:" + k.slice(7))
                ? [
                    [
                      Settings2,
                      tr("管理权限"),
                      async () => {
                        const key = localStorage.getItem(
                          spaceId + "owner:" + k.slice(7),
                        )!;
                        restoreOwner(k.slice(7));
                      },
                    ],
                  ]
                : []),
              [
                Trash2,
                tr("移除本机记录"),
                () => {
                  localStorage.removeItem(spaceId + k);
                  localStorage.removeItem(spaceId + "star:" + k);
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
          await saveToFolder();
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
        await saveToFolder();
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
import { installHorizontalScroll } from "./hscroll";
let outlineButton: HTMLButtonElement;
let roomTools:
  | {
      header: (top: HTMLElement) => void;
      more?: () => any[][];
      read: typeof read;
      upload: typeof uploadImage;
      cover: () => void;
      copy: () => Promise<void>;
    }
  | undefined;
let translatedEditor: ReturnType<typeof createEditor> | undefined;
function clearTools() {
  document
    .querySelector<HTMLButtonElement>(".article-translation button:last-child")
    ?.click();
  document
    .querySelector<HTMLButtonElement>(".article-find button:last-child")
    ?.click();
}
window.addEventListener(
  "keydown",
  (ev) => {
    if (
      (ev.metaKey || ev.ctrlKey) &&
      ev.key.toLowerCase() === "f" &&
      !ev.isComposing &&
      api &&
      !panel.isOpen() &&
      !document.body.classList.contains("empty-online")
    ) {
      ev.preventDefault();
      ev.stopPropagation();
      findBar((translatedEditor || api).editor, readonly || !!translatedEditor);
    }
  },
  true,
);
function articleTranslation() {
  clearTools();
  const original = api,
    reader = roomTools?.read || read;
  const source = { ...current, blocks: api.getJSON().blocks };
  translateArticle(
    source,
    (copy) => {
      const host = document.createElement("div");
      host.className = "translated-content";
      const heading = document.createElement("h1");
      heading.textContent = copy.title || tr("无标题");
      host.append(heading);
      $("#edit").before(host);
      const preview = document.createElement("div");
      host.append(preview);
      translatedEditor = createEditor(preview, {
        defaultValue: copy,
        readOnly: true,
        plugins: [collectionEmbedPlugin],
        resolveAsset: async (key) => {
          if (!key.startsWith("asset:")) return key;
          const data = await reader(key);
          if (!data) return "";
          const url = URL.createObjectURL(data);
          urls.push(url);
          return url;
        },
      });
      document.body.classList.add("translated");
      return () => {
        document
          .querySelector<HTMLButtonElement>(".article-find button:last-child")
          ?.click();
        translatedEditor?.destroy();
        translatedEditor = undefined;
        host.remove();
        document.body.classList.remove("translated");
      };
    },
    exportable
      ? async (copy) => {
          if (api !== original) return;
          const d = {
            ...copy,
            documentId: createId(),
            title: (copy.title || tr("无标题")) + " · " + tr("译文"),
            favorite: false,
            revision: 1,
          };
          if (onlineSelected && cloud?.edit) {
            const space = cloud.id;
            const y = blocksToYDoc(api.editor, d.blocks, "document");
            y.getText("title").insert(0, d.title);
            y.getMap("meta").set("emoji", d.emoji || "📄");
            y.getMap("meta").set("cover", d.cover || false);
            for (const key of check(d)) {
              const blob = await reader(key);
              if (!blob) throw Error(tr("图片缺失"));
              await addAsset(y, key, blob);
            }
            const res = await fetch("/collab", {
              method: "POST",
              headers: {
                "X-Space": space,
                "Content-Type": "application/octet-stream",
              },
              body: new Uint8Array(encodeStateAsUpdate(y)),
            });
            y.destroy();
            if (!res.ok) throw Error(tr("操作失败，请稍后重试"));
            await switchView((await res.json()).id);
          } else {
            const map = new Map<string, string>();
            if (roomActive)
              for (const key of check(d)) {
                const blob = await reader(key);
                if (!blob) throw Error(tr("图片缺失"));
                map.set(
                  key,
                  await (audioType.test(blob.type) ? uploadAudio : uploadImage)(
                    blob,
                  ),
                );
              }
            await create(
              JSON.parse(
                JSON.stringify(d, (k, v) =>
                  ["url", "source"].includes(k) ? map.get(v) || v : v,
                ),
              ),
            );
          }
        }
      : undefined,
  );
}
function renameFromHeader() {
  if (!current || readonly || viewer) return;
  const trigger = $("#top .header-rename");
  const field = document.createElement("input");
  field.className = "inline-rename";
  field.ariaLabel = tr("文档标题");
  field.placeholder = tr("无标题");
  const title = $(".title textarea") as HTMLTextAreaElement;
  field.value = title.value;
  trigger.hidden = true;
  trigger.after(field);
  field.oninput = () => {
    title.value = field.value;
    title.dispatchEvent(new Event("input", { bubbles: true }));
  };
  field.onkeydown = (ev) => {
    if (!ev.isComposing && ["Enter", "Escape"].includes(ev.key)) {
      ev.preventDefault();
      field.blur();
    }
  };
  field.onblur = () => {
    field.remove();
    trigger.hidden = false;
  };
  field.select();
}
function appendHeaderTitle(top: HTMLElement, title: HTMLElement) {
  if (readonly || viewer) return top.append(title);
  const trigger = button(top, null, tr("重命名文档"), renameFromHeader, true);
  trigger.className = "header-rename";
  trigger.append(title, createElement(Pencil));
}
function languageControl(parent: HTMLElement, compact = false) {
  const languageButton = button(
    parent,
    Languages,
    tr("语言"),
    () => {
      menu(
        languageButton,
        Object.entries({ auto: tr("自动"), ...languages }).map(
          ([value, label]) => [
            preference === value ? Check : null,
            label,
            async () => {
              if (value === preference) return;
              changeLanguage(value);
              draw();
              topbar();
            },
          ],
        ),
      );
    },
    compact,
  );
  return languageButton;
}
let toolbarHidden = localStorage.getItem("ink-format-hidden") === "1";
function setToolbarHidden(hidden: boolean) {
  toolbarHidden = hidden;
  topbar();
  localStorage.setItem("ink-format-hidden", hidden ? "1" : "0");
}
function topbar() {
  if (!current) return;
  clearTools();
  $("#top").classList.remove("tools-active");
  const dock = $("#dock");
  $("main").classList.add("toolbar-below");
  dock.hidden = readonly || toolbarHidden;
  $("main").classList.toggle("preview", readonly);
  const t = $("#top");
  t.replaceChildren();
  if (roomTools && !account.name && !localManager) languageControl(t, true);
  else button(t, PanelLeft, tr("切换侧栏"), toggle, true);
  if (!readonly && toolbarHidden) {
    button(t, ChevronDown, tr("展开格式工具栏"), () => setToolbarHidden(false), true)
      .className = "dock-expand";
  }
  if (roomTools && !account.name) {
    button(t, ArrowLeft, tr("返回工作区"), () => switchView(""), true);
    button(t, null, tr("登录"), () => accountDialog());
  }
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
  t.after(dock);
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
  if (!exportable) ex.remove();
  const more = button(
    t,
    Ellipsis,
    tr("更多"),
    () =>
      menu(more, [
        ...(innerWidth <= 760 ? (roomTools?.more?.() ?? []) : []),
        [Languages, tr("翻译文章"), articleTranslation],
        ...(viewer
          ? []
          : [
              [Undo2, tr("撤销"), () => !readonly && api.undo()],
              [Redo2, tr("重做"), () => !readonly && api.redo()],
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
          ? exportable
            ? [[Download, tr("保存为本地副本"), roomTools.copy]]
            : []
          : actions(current)),
      ]),
    true,
  );
  requestAnimationFrame(syncDockOverflow);
}
function syncDockOverflow() {
  const bar = document.querySelector<HTMLElement>(
    "#dock .ink-bar.pinned",
  );
  if (!bar) return;
  if (getComputedStyle(bar).display === "none") {
    bar.classList.remove("dock-fade-start", "dock-fade-end");
    return;
  }
  const dock = bar.parentElement!;
  dockObserver.observe(dock);
  if (!dock.querySelector(".dock-step")) {
    const step = (direction: number) => {
      const back = direction < 0;
      const control = button(dock, back ? ChevronLeft : ChevronRight,
        tr("文字格式") + (back ? " ←" : " →"),
        () => bar.scrollBy({ left: direction * bar.clientWidth * 0.8, behavior: "smooth" }), true);
      control.className = "dock-step";
      control.onmousedown = event => event.preventDefault();
      if (back) dock.prepend(control);
    };
    step(-1);
    step(1);
    const hide = button(dock, ChevronUp, tr("收起格式工具栏"),
      () => setToolbarHidden(true), true);
    hide.className = "dock-collapse";
    hide.onmousedown = event => event.preventDefault();
    dock.prepend(hide);
  }
  dock.classList.toggle("overflowing", bar.scrollWidth > dock.clientWidth - 80 + 1);
  const max = bar.scrollWidth - bar.clientWidth;
  bar.classList.toggle("dock-fade-start", bar.scrollLeft > 2);
  bar.classList.toggle("dock-fade-end", max > 2 && bar.scrollLeft < max - 2);
}
const dockObserver = new ResizeObserver(syncDockOverflow);
document.addEventListener("scroll", syncDockOverflow, true);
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
  async function load(url: string) {
    try {
      if (!valid(url, false)) throw Error(tr("仅支持 HTTP 或 HTTPS 图片地址"));
      msg.textContent = tr("正在载入…");
      const img = new Image();
      img.referrerPolicy = "no-referrer";
      img.src = url;
      await img.decode();
      if (!form.isConnected || !dlg.isOpen()) return;
      apply({
        url,
      });
    } catch {
      msg.textContent = tr("无法加载图片，请检查图片格式或链接。");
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
    f.accept = "image/*,.avif,.jfif,.heic,.bmp,.tif,.tiff";
    f.onchange = () => {
      const file = f.files?.[0];
      if (file)
        crop(
          file,
          false,
          $("#edit").clientWidth /
            (innerWidth <= 760
              ? 130
              : Math.min(201, Math.max(145, innerWidth * 0.15))),
        )
          .then(async (blob) => {
            if (blob)
              apply({ url: await (roomTools?.upload ?? uploadImage)(blob) });
          })
          .catch((e) => (msg.textContent = e.message));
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
  clearTools();
  onlineSelected = false;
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
  localStorage.setItem("last" + spaceId, d.documentId);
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
    plugins: [collectionEmbedPlugin],
    uploadImage: async (f) => uploadImage(await readyImage(f)),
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
  if (bar) {
    $("#dock").append(bar);
    requestAnimationFrame(syncDockOverflow);
  }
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
      await saveToFolder();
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
  let pending = 0,
    controller: AbortController | undefined;
  function filter() {
    clearTimeout(pending);
    controller?.abort();
    results.replaceChildren();
    const query = q.value.trim().toLowerCase();
    if (onlineSelected && cloud) {
      const space = cloud;
      const show = (items: (CloudDoc & { snippet?: string })[]) => {
        results.replaceChildren();
        for (const item of items) {
          const b = button(
            results,
            FileText,
            item.title || tr("无标题"),
            () => {
              dlg.close();
              void switchView(item.id);
            },
          );
          if (item.snippet) {
            const el = document.createElement("small");
            el.textContent = item.snippet;
            b.querySelector("span")!.append(el);
          }
        }
        if (!items.length) results.textContent = tr("没有匹配的文档");
      };
      if (!query) return show([...space.docs, ...(account.external || [])]);
      const request = (controller = new AbortController());
      pending = window.setTimeout(async () => {
        try {
          const res = await fetch("/collab/search", {
            method: "POST",
            signal: request.signal,
            headers: {
              "X-Space": space.id,
              "X-Query": encodeURIComponent(query.slice(0, 256)),
            },
          });
          if (!res.ok) throw Error();
          const items = await res.json();
          if (!request.signal.aborted) show(items);
        } catch {
          if (!request.signal.aborted)
            results.textContent = tr("操作失败，请稍后重试");
        }
      }, 160);
      return;
    }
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
function load(folder = false) {
  const f = document.createElement("input");
  f.type = "file";
  f.multiple = true;
  if (folder) f.webkitdirectory = true;
  else f.accept = ".md,.markdown,.mdown,.json,.zip,.txt,image/*";
  f.onchange = () =>
    importFiles(
      Array.from(f.files || [], (file) => ({
        file,
        path: file.webkitRelativePath || file.name,
      })),
    );
  f.click();
}
let importing = false;
async function importCloud(
  items: { doc: Doc; path: string }[],
  pending: Map<string, Blob>,
) {
  const space = cloud;
  if (!space || !account.name || !api) throw Error(tr("请先登录并打开工作区"));
  const created: string[] = [];
  const createdFolders: string[] = [];
  try {
    const folderIds = new Map<string, string>();
    for (const folder of importFolders(items.map((item) => item.path))) {
      const parentId = folder.parent
        ? folderIds.get(folder.parent)
        : undefined;
      const existing = (cloud?.personalFolders || []).find(
        (f) =>
          f.title === folder.title && (f.parentId || undefined) === parentId,
      );
      if (existing) {
        folderIds.set(folder.path, existing.id);
        continue;
      }
      const result = await organize(space, "folder", {
        name: folder.title,
        parent: parentId,
        zone: "personal",
      });
      if (!result.createdFolder) throw Error(tr("无法创建导入文件夹"));
      folderIds.set(folder.path, result.createdFolder);
      createdFolders.push(result.createdFolder);
    }
    let first = "";
    for (const { doc, path } of items) {
      const y = blocksToYDoc(api.editor, doc.blocks, "document");
      try {
        y.getText("title").insert(0, doc.title || tr("无标题"));
        y.getMap("meta").set("emoji", doc.emoji || "📄");
        for (const key of check(doc)) {
          const blob = pending.get(key);
          if (blob) await addAsset(y, key, blob);
        }
        const headers: Record<string, string> = {
          "Content-Type": "application/octet-stream",
          "X-Space": space.id,
          "X-Zone": "personal",
        };
        const folderId = folderIds.get(importDirectory(path));
        if (folderId) headers["X-Folder"] = folderId;
        const response = await fetch("/collab", {
          method: "POST",
          headers,
          body: new Uint8Array(encodeStateAsUpdate(y)),
        });
        if (!response.ok)
          throw Error(
            response.status === 429
              ? tr("导入过于频繁，请稍后重试")
              : tr("无法导入文档"),
          );
        const saved = await response.json();
        created.push(saved.id);
        if (!first) first = saved.id;
      } finally {
        y.destroy();
      }
    }
    if (!first) throw Error(tr("未找到 Markdown 文档"));
    identify(await requestAccount("state"), space.id);
    await switchView(first);
  } catch (err) {
    for (const id of created)
      await organize(space, "deleteDoc", { doc: id }).catch(() => {});
    // Remove only folders created by this import, deepest first. Existing
    // folders and the documents they already contained stay untouched.
    for (const folder of createdFolders.reverse())
      await organize(space, "folder", {
        folder,
        zone: "personal",
        remove: true,
      }).catch(() => {});
    throw err;
  }
}
async function importFiles(entries: Entry[]) {
  if (!entries.length || importing || !api) return;
  importing = true;
  try {
    const file = entries[0].file;
    if (entries.length === 1 && /\.workspace\.zip$/i.test(file.name)) {
      if (roomActive) await switchView("");
      await flush();
      const key = await restoreWorkspace(file);
      localStorage.setItem("ink-active-space", key);
      history.replaceState({}, "", location.pathname);
      location.reload();
      return;
    }
    const onlineImport = !!(accountEnabled && account.name && cloud);
    if (entries.length > 1 || !/[.](json|txt)$/i.test(file.name)) {
      const pending = new Map<string, Blob>();
      const result = await markdown(
        entries,
        api.editor,
        onlineImport
          ? async (blob) => {
              const key = "asset:" + createId();
              pending.set(key, blob);
              return key;
            }
          : undefined,
      );
      if (result) {
        await flush();
        if (onlineImport) {
          await importCloud(result.items, pending);
          notify(
            tr("已导入") +
              " " +
              result.docs.length +
              (result.missing.size
                ? " · " + tr("图片缺失") + " " + result.missing.size
                : ""),
          );
          return;
        }
        const folders = readFolders();
        const folderIds = new Map<string, string>();
        for (const plan of importFolders(result.items.map((item) => item.path))) {
          const parentId = plan.parent
            ? folderIds.get(plan.parent)
            : undefined;
          let folder = folders.find(
            (f) =>
              f.title === plan.title && (f.parentId || undefined) === parentId,
          );
          if (!folder) {
            folder = { id: createId(), title: plan.title, parentId };
            folders.push(folder);
          }
          folderIds.set(plan.path, folder.id);
        }
        saveFolders(folders);
        for (const item of result.items) {
          const { doc } = item;
          doc.folderId = folderIds.get(importDirectory(item.path));
          if (doc.folderId) collapsed.delete(doc.folderId);
          check(doc);
        }
        await putImported(result.docs);
        await saveToFolder();
        docs.unshift(...result.docs);
        await open(result.docs[0]);
        draw();
        notify(
          tr("已导入") +
            " " +
            result.docs.length +
            (result.missing.size
              ? " · " + tr("图片缺失") + " " + result.missing.size
              : ""),
        );
        return;
      }
    }
    let d: Doc;
    const pending = new Map<string, Blob>();
    if (/\.zip$/i.test(file.name)) {
      const { doc, resources } = importBundle(
        new Uint8Array(await file.arrayBuffer()),
      );
      d = doc;
      const map = new Map<string, string>();
      if (onlineImport) {
        for (const [id, b] of resources)
          pending.set(
            id,
            imageType.test(b.type) ? await prepare(b).catch(() => b) : b,
          );
      } else {
        for (const [id, b] of resources)
          map.set(
            id,
            await (audioType.test(b.type) ? uploadAudio : uploadImage)(b),
          );
        d = JSON.parse(JSON.stringify(d, (_, v) => map.get(v) || v));
      }
    } else if (/\.json$/i.test(file.name)) d = JSON.parse(await file.text());
    else
      d = fresh(
        file.name.replace(/\.\w+$/, ""),
        "📄",
        api.editor.tryParseMarkdownToBlocks(await file.text()),
      );
    check(d);
    const test = createEditor(document.createElement("div"), {
      defaultValue: d,
      plugins: [collectionEmbedPlugin],
    });
    d = test.getJSON();
    test.destroy();
    const prepared = {
      ...d,
      documentId: createId(),
      folderId: undefined,
      revision: 0,
    };
    if (onlineImport) {
      await importCloud(
        [{ doc: { ...prepared, emoji: prepared.emoji || "📄" }, path: entries[0].path }],
        pending,
      );
      notify(tr("已导入") + " 1");
    } else await create(prepared);
  } catch (e: any) {
    notify(tr("无法导入 · ") + e.message);
    draw();
  } finally {
    importing = false;
  }
}
window.addEventListener(
  "dragover",
  (ev) => {
    if (ev.dataTransfer?.types.includes("Files")) ev.preventDefault();
  },
  true,
);
window.addEventListener(
  "drop",
  (ev) => {
    const data = ev.dataTransfer;
    if (!data?.types.includes("Files")) return;
    if (
      !Array.from(data.files).some((f) =>
        /\.(md|markdown|mdown|zip)$/i.test(f.name),
      ) &&
      !Array.from(data.items).some((i) => i.webkitGetAsEntry?.()?.isDirectory)
    )
      return;
    ev.preventDefault();
    ev.stopImmediatePropagation();
    dropped(data)
      .then(importFiles)
      .catch((e) => notify(e.message));
  },
  true,
);
import { modal } from "../../packages/ui/modal";
import "../../packages/ui/modal.css";
let panel: ReturnType<typeof modal>;
let collectionsUI: ReturnType<typeof createCollectionsUI> | undefined;
const collectionEmbedPlugin: Plugin = {
  type: "collectionEmbed",
  label: "嵌入集合",
  aliases: ["jihe", "qianru", "collection", "database", "inline database"],
  version: 1,
  defaults: { collectionId: "", viewId: "" },
  validate: (p) =>
    typeof p?.collectionId === "string" &&
    p.collectionId.length <= 100 &&
    typeof p?.viewId === "string" &&
    p.viewId.length <= 100,
  markdown: (b) => `> ${tr("嵌入集合")}（${b.props.collectionId || ""}）`,
  render(b, editorApi) {
    const dom = document.createElement("div");
    dom.className = "ink-collection-embed";
    dom.contentEditable = "false";
    dom.dataset.collectionId = String(b.props.collectionId || "");
    for (const event of [
      "click",
      "dblclick",
      "pointerdown",
      "mousedown",
      "keydown",
      "keyup",
      "input",
      "change",
      "focusin",
    ])
      dom.addEventListener(event, (ev) => ev.stopPropagation());
    const collectionId = String(b.props.collectionId || "");
    const viewId = String(b.props.viewId || "");
    let unmount: (() => void) | undefined;
    if (collectionsUI && collectionId)
      unmount = collectionsUI.mountEmbedded(dom, collectionId, viewId, (next) => {
        if (!editorApi.editor.isEditable) return;
        try {
          editorApi.editor.updateBlock(b.id, {
            props: { collectionId, viewId: next },
          });
        } catch {}
      });
    else {
      const hint = document.createElement("div");
      hint.className = "col-embed col-embed-missing";
      hint.textContent = tr("这个集合暂时不可用");
      dom.append(hint);
    }
    return {
      dom,
      destroy() {
        unmount?.();
        dom.replaceChildren();
      },
    };
  },
  insert() {
    const target = api;
    if (!target) return;
    if (!collectionsUI) {
      notify(tr("集合功能尚未准备好，请稍后再试"));
      return;
    }
    collectionsUI.chooseEmbed((props) => {
      if (api !== target) {
        notify(tr("文档已切换，请重新插入集合"));
        return;
      }
      target.insertBlock({ type: "collectionEmbed", props });
      target.focus();
    });
  },
};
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
type Role = "owner" | "editor" | "viewer" | "commenter";
type Access = {
  local?: boolean;
  account: Account;
  space?: string;
  manage?: boolean;
  owner?: boolean;
  visibility?: "personal" | "collab";
  exportable?: boolean;
  role: Role;
  id?: string;
  links?: Record<
    string,
    { login?: boolean; role: Role; label: string; exportable?: boolean }
  >;
};
const roles = {
  get commenter() {
    return tr("可评论");
  },
  get owner() {
    return tr("所有者");
  },
  get editor() {
    return tr("可编辑");
  },
  get viewer() {
    return tr("只读");
  },
};
async function access(
  key: string,
  action = "",
  link = "",
  role = "",
  label = "",
  login?: boolean,
): Promise<Access> {
  const res = await fetch("/collab/access", {
    method: "POST",
    headers: {
      "X-Room-Key": key,
      "X-Room-Action": action,
      "X-Link": link,
      "X-Role": role,
      "X-Label": encodeURIComponent(label),
      "X-Login": login === undefined ? "" : login ? "1" : "0",
      "X-Export": action === "export" || action === "change" ? label : "",
    },
  });
  return readAccess(res);
}
function readAccess(res: Response): Promise<Access> {
  if (!res.ok)
    throw Error(
      res.status === 401
        ? tr("请先登录后查看文档")
        : res.status === 403
          ? tr("邀请已撤销或没有访问权限")
          : tr("操作失败，请稍后重试"),
    );
  return res.json();
}
type CloudDoc = {
  folderId?: string;
  favorite?: boolean;
  id: string;
  title: string;
  emoji?: string;
  zone: "personal" | "collab";
  mine: boolean;
  invitation?: boolean;
  role?: Role;
};
type Space = {
  pendingGuides?: ("personal" | "collab")[];
  id: string;
  name: string;
  owner: boolean;
  edit: boolean;
  manage: boolean;
  team: boolean;
  custom: boolean;
  members: { name: string; edit: boolean; manage: boolean }[];
  folders: WorkspaceFolder[];
  personalFolders: WorkspaceFolder[];
  docs: CloudDoc[];
  collections?: Collection[];
  people?: { id: string; name: string }[];
  currentUserId?: string;
};
type Account = {
  shareOrigin?: string;
  name?: string;
  email?: string;
  spaces?: Space[];
  external?: CloudDoc[];
  selected?: string;
  createdFolder?: string;
  createdCollection?: string;
  mail?: MailConfig | null;
  tested?: string;
  ok?: boolean;
  retryAfter?: number;
};
type MailConfig = {
  host: string;
  port: number;
  from: string;
  login: string;
  hasPassword: boolean;
  source: "saved" | "bootstrap" | "system" | "global";
  scope?: "system" | "global" | "space";
  inherited?: boolean;
};
let onlineSelected = false,
  localManager = false;
let account: Account = {},
  cloud: Space | undefined,
  accountButton: HTMLButtonElement;
async function requestAccount(
  action: string,
  data: object = {},
  initialize = true,
  onRetry?: (retry: number, total: number) => void,
): Promise<Account> {
  if (!accountEnabled) throw Error(tr("请通过 HTTPS 或本机地址登录"));
  let result: Account;
  try {
    result = await postAccountAction("/collab/account", action, data, {
      onRetry,
    });
  } catch (caught) {
    const failure =
      caught instanceof AccountRequestError
        ? caught
        : new AccountRequestError(
            "network",
            "网络连接暂时中断，请检查网络后重试",
          );
    const error = Error(tr(failure.message)) as Error & {
      retryAfter?: number;
    };
    if (typeof failure.retryAfter === "number")
      error.retryAfter = failure.retryAfter;
    throw error;
  }
  const pending = (result as Account).spaces?.filter(space => space.pendingGuides?.length);
  if (initialize && pending?.length && ["state", "register", "space", "login", "email-login"].includes(action)) {
    const temporary = createEditor(document.createElement("div"), {
      defaultValue: fresh("", "📄", [{ type: "paragraph" }]),
    });
    try {
      for (const space of pending) {
        for (const zone of space.pendingGuides!) {
          const sample = zone === "personal" ? makeGuide() : collaborationGuide();
          const doc = blocksToYDoc(temporary.editor, sample.blocks, "document");
          doc.getText("title").insert(0, sample.title);
          doc.getMap("meta").set("emoji", sample.emoji);
          const body = new Uint8Array(encodeStateAsUpdate(doc));
          doc.destroy();
          const response = await fetch("/collab", {
            method: "POST",
            headers: { "X-Space": space.id, "X-Zone": zone, "X-Guide": "1",
              "Content-Type": "application/octet-stream" },
            body,
          });
          if (!response.ok) throw Error(tr("当前空间没有创建权限"));
        }
      }
      const refreshed = await requestAccount("state", {}, false);
      result.spaces = refreshed.spaces;
    } catch (error) {
      notify(accountErrorMessage(error));
    } finally {
      temporary.destroy();
    }
  }
  return result;
}
function identify(
  value: Account,
  space = value.selected || sessionStorage.getItem("cloud"),
) {
  account = value;
  cloud = value.spaces?.find((s) => s.id === space) || value.spaces?.[0];
  if (cloud) sessionStorage.setItem("cloud", cloud.id);
  if (accountButton) {
    accountButton.title = accountButton.ariaLabel = value.name || tr("登录");
    accountButton.querySelector("span")!.textContent = value.name || tr("登录");
  }
  if (accountEnabled) {
    const workspaceButton =
      document.querySelector<HTMLButtonElement>("footer .local");
    if (workspaceButton) {
      workspaceButton.title = workspaceButton.ariaLabel =
        cloud?.name || tr("工作区");
      workspaceButton.querySelector("span")!.textContent =
        cloud?.name || tr("工作区");
      workspaceButton.dataset.localName = cloud?.name || "";
    }
  }
  draw();
  collectionsUI?.refreshEmbeds();
}
async function chooseOnline(space: Space) {
  if (space.pendingGuides?.length) {
    const state = await requestAccount("state");
    const updated = state.spaces?.find(item => item.id === space.id);
    if (!updated) return;
    account = state;
    space = updated;
  }
  onlineSelected = true;
  identify(account, space.id);
  panel.close();
  const first = space.docs[0];
  if (first) return switchView(first.id);
  if (roomActive) await switchView("", true, undefined, true);
  onlineSelected = true;
  draw();
  if (space.edit) {
    const dlg = folderDialog(space.name);
    const hint = document.createElement("p");
    hint.className = "online-create-hint";
    hint.textContent = tr(
      "协作文档位于协作区，空间成员都可以查看；个人文档仅自己可见。",
    );
    dlg.append(hint);
    button(
      dlg,
      Plus,
      tr("新建协作文档"),
      () => createOnline("collab"),
    ).classList.add("new-doc-collab");
    button(
      dlg,
      Lock,
      tr("新建个人文档"),
      () => createOnline("personal"),
    ).classList.add("new-doc-private");
    button(dlg, Users, tr("账号与空间"), () => accountDialog());
    dlg.show();
  } else notify(tr("当前空间没有创建权限"));
}
async function createBlankOnline(
  zone: "personal" | "collab",
  init: { title?: string; emoji?: string } = {},
) {
  if (!cloud) throw Error(tr("当前空间没有创建权限"));
  // Explicit choices win. Otherwise a new document inherits the zone of the
  // document being edited, so creating one from a private document can never
  // silently produce a shared collaboration document.
  const temporary = createEditor(document.createElement("div"), {
    defaultValue: fresh(init.title || "", init.emoji || "📄", [{ type: "paragraph" }]),
  });
  const doc = blocksToYDoc(temporary.editor, [{ type: "paragraph" }], "document");
  doc.getMap("meta").set("emoji", init.emoji || "📄");
  if (init.title) doc.getText("title").insert(0, init.title);
  const bytes = new Uint8Array(encodeStateAsUpdate(doc));
  doc.destroy();
  temporary.destroy();
  const response = await fetch("/collab", {
    method: "POST",
    headers: {
      "Content-Type": "application/octet-stream",
      "X-Space": cloud.id,
      "X-Zone": zone,
    },
    body: bytes,
  });
  if (!response.ok) throw Error(tr("当前空间没有创建权限"));
  return (await response.json()).id as string;
}
async function createOnline(zone?: "personal" | "collab") {
  if (!cloud) return;
  const active = cloud.docs.find(
    (item) => item.id === (activeMemberDoc || activeRoom),
  );
  const targetZone = zone || active?.zone || "personal";
  const id = await createBlankOnline(targetZone);
  if (id) await switchView(id);
}
async function openCollectionPage(id: string) {
  if (!cloud?.collections?.some((c) => c.id === id)) {
    notify(tr("集合不存在或没有访问权限"));
    return;
  }
  if (roomActive) await switchView("", false, undefined, true);
  onlineSelected = true;
  history.replaceState({}, "", location.pathname + location.search);
  collectionsUI?.show(id);
}
async function organize(space: Space, action: string, fields: object) {
  const result = await requestAccount(action, { space: space.id, ...fields });
  if (cloud?.id === space.id) identify(result, space.id);
  return result;
}
function documentActions(space: Space, item: CloudDoc) {
  const editable = space.edit || space.manage;
  const itemFolders =
    item.zone === "personal"
      ? space.personalFolders || []
      : space.folders || [];
  const actions: any[] = [
    [
      Star,
      tr(item.favorite ? "取消收藏" : "添加收藏"),
      async () => {
        await organize(space, "favorite", {
          doc: item.id,
          enabled: !item.favorite,
        });
        topbar();
      },
    ],
  ];
  if (item.zone === "personal" && item.mine && space.edit)
    actions.push([
      Users,
      tr("分享到协作区"),
      async () => {
        await organize(space, "zone", {
          doc: item.id,
          zone: "collab",
        });
        if (
          item.id === activeMemberDoc ||
          item.id === activeRoom
        )
          await switchView(item.id, false);
        topbar();
        draw();
        notify(tr("已分享到协作区，空间成员现在可以查看"));
      },
    ]);
  if (item.zone === "collab" && item.mine && editable)
    actions.push([
      FileText,
      tr("移至个人区"),
      async () => {
        if (
          !(await ask(
            tr("移至个人区"),
            tr(
              "移至个人区后，空间成员将无法再看到此文档。已发出的邀请链接仍然有效。",
            ),
            tr("移至个人区"),
          ))
        )
          return;
        await organize(space, "zone", {
          doc: item.id,
          zone: "personal",
        });
        if (
          item.id === activeMemberDoc ||
          item.id === activeRoom
        )
          await switchView(item.id, false);
        topbar();
        draw();
        notify(tr("已移至个人区，只有你可以查看"));
      },
    ]);
  if (space.manage || (editable && item.mine))
    actions.push([
      Trash2,
      tr("删除文档"),
      async () => {
        if (
          !(await ask(
            tr("删除文档"),
            tr("确定删除「") +
              (item.title || tr("无标题")) +
              tr("」？删除后无法恢复。"),
            tr("确认删除"),
          ))
        )
          return;
        const selected =
          item.id === activeMemberDoc || item.id === activeRoom;
        await organize(space, "deleteDoc", { doc: item.id });
        if (selected && cloud?.id === space.id)
          await chooseOnline(cloud);
      },
    ]);
  if (editable && itemFolders.length)
    actions.push([
      Folder,
      tr("移动到文件夹"),
      () => {
        const dlg = folderDialog(tr("移动到文件夹"));
        const choices = document.createElement("section");
        choices.className = "folder-choices";
        dlg.append(choices);
        for (const f of [
          {
            id: undefined,
            title: tr(
              item.zone === "personal"
                ? "个人（根目录）"
                : "协作区（根目录）",
            ),
          },
          ...itemFolders,
        ]) {
          const move = button(choices, Folder, f.title, async () => {
            collapsed.delete(
              space.id +
                ":" +
                item.zone +
                ":" +
                (f.id ?? "root"),
            );
            await organize(space, "move", {
              doc: item.id,
              folder: f.id,
              zone: item.zone,
            });
            dlg.close();
          });
          move.disabled = f.id === item.folderId;
        }
        dlg.show();
      },
    ]);
  return actions;
}

async function manageDocuments() {
  const id = cloud?.id;
  if (!id) return;
  const state = await requestAccount("state");
  if (cloud?.id !== id) return;
  identify(state, id);
  if (cloud?.id !== id) return;
  const dlg = folderDialog(tr("文档管理"));
  dlg.classList.add("document-manager");
  const heading = dlg.querySelector("strong")!;
  const name = document.createElement("small");
  name.textContent = cloud.name;
  heading.append(name);
  const search = document.createElement("input");
  search.type = "search";
  search.placeholder = search.ariaLabel = tr("搜索标题或文件夹");
  const tabs = document.createElement("div");
  tabs.className = "manager-tabs";
  const list = document.createElement("section");
  dlg.append(search, tabs, list);
  let filter = "all";
  const filters = [
    ["all", tr("全部文档")],
    ["personal", tr("个人")],
    ["collab", tr("协作")],
    ["favorite", tr("收藏夹")],
  ];
  for (const [key, label] of filters) {
    const tab = button(tabs, null, label, () => {
      filter = key;
      render();
    });
    tab.dataset.filter = key;
  }
  function render() {
    const space = cloud;
    if (!space || space.id !== id || !dlg.contains(list)) return;
    list.replaceChildren();
    tabs.querySelectorAll("button").forEach(tab => {
      tab.ariaPressed = String(tab.dataset.filter === filter);
    });
    const query = search.value.trim().toLowerCase();
    for (const item of space.docs) {
      if (filter === "favorite" ? !item.favorite : filter !== "all" && filter !== item.zone) continue;
      const personal = item.zone === "personal";
      const folders = personal ? space.personalFolders : space.folders;
      const folder = folders.find(f => f.id === item.folderId);
      const title = item.title || tr("无标题");
      if (!(title + " " + (folder?.title || "")).toLowerCase().includes(query)) continue;
      const row = document.createElement("div");
      row.className = "manager-row";
      const open = button(row, item.emoji || "📄", title, () => {
        dlg.close();
        return switchView(item.id);
      });
      const path = document.createElement("small");
      path.textContent = [tr(personal ? "个人" : "协作"), folder?.title].filter(Boolean).join(" / ");
      open.querySelector("span")!.append(path);
      for (const [icon, label, action] of documentActions(space, item)) {
        const control = button(row, icon, label, async () => {
          if (icon === Users && !(await ask(label,
            tr("协作文档位于协作区，空间成员都可以查看；个人文档仅自己可见。"), label))) return;
          control.disabled = true;
          try {
            await action();
            render();
          } finally {
            control.disabled = false;
          }
        }, true);
        if (icon === Star) control.ariaPressed = String(!!item.favorite);
      }
      list.append(row);
    }
    if (!list.childElementCount) list.textContent = tr("没有匹配的文档");
  }
  search.oninput = render;
  render();
  dlg.show();
  search.focus();
}

function cloudList(box: HTMLElement) {
  if (!cloud) return;
  const space = cloud;
  const editable = space.edit || space.manage;
  let draggedCloud: CloudDoc | undefined;
  function target(el: HTMLElement, zone: "personal" | "collab", folder?: string) {
    el.ondragover = (ev) => {
      if (!draggedCloud || draggedCloud.zone !== zone) return;
      ev.stopPropagation();
      if (draggedCloud.folderId === folder) return;
      ev.preventDefault();
      ev.dataTransfer!.dropEffect = "move";
      el.classList.add("folder-drop");
    };
    el.ondragleave = (ev) => {
      if (!el.contains(ev.relatedTarget as Node | null))
        el.classList.remove("folder-drop");
    };
    el.ondrop = (ev) => {
      if (!draggedCloud || draggedCloud.zone !== zone) return;
      ev.preventDefault();
      ev.stopPropagation();
      el.classList.remove("folder-drop");
      const doc = draggedCloud.id;
      draggedCloud = undefined;
      collapsed.delete(space.id + ":" + zone + ":" + (folder ?? "root"));
      void organize(space, "move", { doc, folder, zone }).catch((e) =>
        notify(e.message),
      );
    };
  }
  function group(
    parent: HTMLElement,
    key: string,
    label: string,
    folder = false,
    zone = "",
  ) {
    const id = space.id + ":" + (zone ? zone + ":" : "") + key;
    const head = document.createElement("div");
    head.className = folder ? "folder-row" : "group";
    parent.append(head);
    const expanded = !collapsed.has(id);
    const toggle = button(
      head,
      expanded ? ChevronDown : ChevronRight,
      label,
      () => {
        if (expanded) collapsed.add(id);
        else collapsed.delete(id);
        draw();
      },
    );
    toggle.ariaExpanded = String(expanded);
    if (folder) toggle.querySelector("span")?.before(createElement(Folder));
    else if (zone) {
      const icon = createElement(zone === "personal" ? Lock : Users);
      icon.classList.add(
        "zone-icon",
        zone === "personal" ? "zone-icon-personal" : "zone-icon-collab",
      );
      icon.setAttribute("aria-hidden", "true");
      toggle.querySelector("span")?.before(icon);
    }
    return { head, expanded, toggle };
  }
  function rows(parent: HTMLElement, items: CloudDoc[], external = false) {
    for (const item of items) {
      if (
        !external &&
        (space.collections || []).some((c) =>
          c.items.some((entry) => entry.doc === item.id),
        )
      )
        continue;
      const row = document.createElement("div");
      row.className =
        "recent-room" +
        (external ? " external" : "") +
        (item.id === activeRoom || item.id === activeMemberDoc
          ? " selected"
          : "");
      row.dataset.room = item.id;
      row.dataset.zone = item.zone;
      const movable = editable && (item.zone === "collab" || item.mine);
      if (!external && movable) {
        row.draggable = true;
        row.ondragstart = (ev) => {
          draggedCloud = item;
          ev.dataTransfer!.effectAllowed = "move";
          ev.dataTransfer!.setData("application/x-ink-doc", item.id);
        };
        row.ondragend = () => {
          draggedCloud = undefined;
          box
            .querySelectorAll(".folder-drop")
            .forEach((el) => el.classList.remove("folder-drop"));
        };
      }
      const link = button(
        row,
        external ? Users : null,
        item.title || tr("无标题"),
        () => switchView(item.id),
      );
      if (!external) {
        const icon = document.createElement("span");
        icon.className = "doc-icon";
        icon.textContent = item.emoji || "📄";
        icon.setAttribute("aria-hidden", "true");
        link.querySelector("span")?.before(icon);
      }
      if (external) {
        const tag = document.createElement("small");
        tag.textContent = tr("外部");
        row.append(tag);
      } else {
        if (item.favorite) {
          const star = document.createElement("small");
          star.className = "favorite-mark";
          star.textContent = "★";
          star.ariaLabel = tr("已收藏");
          row.append(star);
        }
        const more = button(
          row,
          Ellipsis,
          tr("文档操作"),
          () => menu(more, documentActions(space, item)),
          true,
        );
      }
      parent.append(row);
    }
  }
  function zoneView(
    zone: "personal" | "collab",
    label: string,
    items: CloudDoc[],
    externalDocs: CloudDoc[] = [],
  ) {
    const section = document.createElement("section");
    section.className = "zone-group " + zone + "-zone";
    section.dataset.zone = zone;
    box.append(section);
    target(section, zone);
    const root = group(section, zone, label, false, zone);
    const badge = document.createElement("span");
    badge.className = "zone-count";
    const visibleItems = items.filter(
      (item) =>
        !(space.collections || []).some((c) =>
          c.items.some((entry) => entry.doc === item.id),
        ),
    );
    const collectionCount = (space.collections || []).filter(
      (c) => c.zone === zone,
    ).length;
    badge.textContent = String(visibleItems.length + collectionCount);
    root.toggle.append(badge);
    const folders =
      (zone === "personal" ? space.personalFolders : space.folders) || [];
    if (root.expanded) {
      if (zone === "personal" && space.edit) {
        const add = button(
          root.head,
          Plus,
          tr("新建"),
          () =>
            menu(add, [
              [
                Columns2,
                tr("新建集合"),
                () =>
                  collectionsUI?.createDialog(
                    space as unknown as CollectionSpace,
                    "personal",
                    "blank",
                  ),
              ],
              [
                FileText,
                tr("新建日记"),
                () =>
                  collectionsUI?.createDialog(
                    space as unknown as CollectionSpace,
                    "personal",
                    "diary",
                  ),
              ],
              [
                Lock,
                tr("新建个人文档"),
                () => createOnline("personal"),
              ],
              [FolderPlus, tr("新建文件夹"), () => folderName(undefined, space, zone)],
            ]),
          true,
        );
        add.ariaHasPopup = "menu";
      } else if (zone === "collab" && space.edit) {
        const add = button(
          root.head,
          Plus,
          tr("新建"),
          () =>
            menu(add, [
              [
                Columns2,
                tr("新建集合"),
                () =>
                  collectionsUI?.createDialog(
                    space as unknown as CollectionSpace,
                    "collab",
                    "blank",
                  ),
              ],
              [
                FileText,
                tr("新建共享日记"),
                () =>
                  collectionsUI?.createDialog(
                    space as unknown as CollectionSpace,
                    "collab",
                    "diary",
                  ),
              ],
              [SquarePen, tr("新建协作文档"), () => createOnline("collab")],
              [
                FolderPlus,
                tr("新建文件夹"),
                () => folderName(undefined, space, zone),
              ],
            ]),
          true,
        );
      }
      collectionsUI?.sidebar(
        section,
        space as unknown as CollectionSpace,
        zone,
      );
      const visitedFolders = new Set<string>();
      const drawFolder = (f: WorkspaceFolder, parent: HTMLElement) => {
        if (visitedFolders.has(f.id)) return;
        visitedFolders.add(f.id);
        const wrap = document.createElement("div");
        wrap.className = "folder-group";
        parent.append(wrap);
        target(wrap, zone, f.id);
        const folder = group(wrap, f.id, f.title, true, zone);
        if (editable) {
          const more = button(
            folder.head,
            Ellipsis,
            tr("文件夹操作"),
            () =>
              menu(more, [
                [
                  Pencil,
                  tr("重命名文件夹"),
                  () => folderName(f, space, zone),
                ],
                [
                  FolderPlus,
                  tr("新建子文件夹"),
                  () => folderName(undefined, space, zone, f.id),
                ],
                [
                  Trash2,
                  tr("删除文件夹"),
                  async () => {
                    if (
                      await ask(
                        tr("删除文件夹"),
                        tr(
                          "文件夹及其中的所有子文件夹、文档都会被永久删除，无法恢复。",
                        ),
                        tr("删除"),
                      )
                    )
                      await organize(space, "folder", {
                        folder: f.id,
                        zone,
                        remove: true,
                      });
                  },
                ],
              ]),
            true,
          );
        }
        if (folder.expanded) {
          const children = document.createElement("div");
          children.className = "folder-documents";
          wrap.append(children);
          for (const child of folders.filter((x) => x.parentId === f.id))
            drawFolder(child, children);
          rows(
            children,
            items.filter((d) => d.folderId === f.id),
          );
        }
      };
      for (const f of folders.filter((x) => !x.parentId))
        drawFolder(f, section);
      for (const f of folders.filter((x) => !visitedFolders.has(x.id)))
        drawFolder(f, section);
      rows(
        section,
        items.filter((d) => !folders.some((f) => f.id === d.folderId)),
      );
      if (externalDocs.length) rows(section, externalDocs, true);
      if (
        zone === "collab" &&
        !visibleItems.length &&
        !collectionCount &&
        !externalDocs.length
      ) {
        const empty = document.createElement("p");
        empty.className = "zone-empty";
        empty.textContent = space.edit
          ? tr("还没有协作文档，把个人文档分享到这里后，全体成员都能看到。")
          : tr("暂时没有共享到协作区的文档。");
        section.append(empty);
      }
    }
  }
  const favorites = space.docs.filter((d) => d.favorite);
  if (favorites.length && group(box, "favorites", tr("收藏夹")).expanded)
    rows(box, favorites);
  zoneView(
    "personal",
    tr("个人"),
    space.docs.filter((d) => d.zone === "personal"),
  );
  zoneView("collab", tr("协作"), space.docs.filter((d) => d.zone === "collab"), account.external || []);
}
function field(parent: HTMLElement, label: string, type = "text", value = "") {
  const input = document.createElement("input");
  input.placeholder = input.ariaLabel = tr(label);
  input.type = type;
  input.value = value;
  parent.append(input);
  return input;
}
function accountSettingsDialog(mode: string, token = "") {
  if (!accountEnabled) return notify(tr("请通过 HTTPS 或本机地址登录"));
  const labels: Record<string, string> = {
    login: "登录",
    register: "注册",
    forgot: "忘记密码",
    reset: "重置密码",
    account: "账号与空间",
    spaceMail: "空间邮箱设置",
    globalMail: "全局邮箱设置",
    members: "空间成员",
  };
  const dlg = folderDialog(tr(labels[mode]));
  const form = document.createElement("form");
  form.className = "account-form";
  dlg.append(form);
  function action(title: string, fn: () => any, primary = false) {
    const b = button(form, null, tr(title), fn);
    if (primary) {
      b.className = "primary";
      form.onsubmit = (e) => {
        e.preventDefault();
        b.click();
      };
    }
    return b;
  }
  const go = (key: string) => action(labels[key], () => accountDialog(key));
  const s = cloud;
  if (mode === "account" && s) {
    const email = document.createElement("small");
    email.textContent = account.name + " · " + account.email;
    form.append(email);
    const grid = document.createElement("div");
    grid.className = "account-grid";
    form.append(grid);
    for (const space of account.spaces!) {
      const choice = button(grid, space.team ? Users : Cloud, space.name, () =>
        chooseOnline(space),
      );
      choice.ariaPressed = String(s === space);
      const note = document.createElement("small");
      note.textContent = tr(space.owner ? "我创建的" : "我加入的");
      choice.append(note);
    }
    const line = document.createElement("div");
    line.className = "account-create";
    form.append(line);
    const name = field(line, "新空间名称");
    name.maxLength = 60;
    const add = action(
      "创建在线空间",
      async () => {
        identify(await requestAccount("space", { name: name.value }));
        if (cloud) await chooseOnline(cloud);
      },
      true,
    );
    line.append(add);
    const settings = document.createElement("div");
    settings.className = "account-actions";
    form.append(settings);
    if (s.owner) settings.append(go("members"), go("spaceMail"));
    settings.append(
      go("globalMail"),
      action("退出登录", async () => {
        await flush();
        await requestAccount("logout");
        location.replace(location.pathname);
        location.reload();
      }),
    );
  } else if (mode === "members" && s) {
    const name = field(form, "已注册账号");
    const options = document.createElement("div");
    options.className = "permission-options";
    form.append(options);
    function option(text: string) {
      const l = document.createElement("label");
      options.append(l);
      const c = field(l, text, "checkbox");
      l.append(tr(text));
      return c;
    }
    const edit = option("编辑和创建文档"),
      manage = option("管理文档");
    async function update(name: string, remove = false) {
      identify(
        await requestAccount("member", {
          space: s!.id,
          name,
          edit: edit.checked,
          manage: manage.checked,
          remove,
        }),
      );
      accountDialog("members");
    }
    action("保存成员权限", () => update(name.value), true);
    for (const m of s.members) {
      if (m.name === account.name) continue;
      const row = document.createElement("div");
      row.className = "space-option";
      form.append(row);
      button(
        row,
        null,
        [
          m.name,
          m.edit ? tr("可编辑") : tr("只读"),
          m.manage ? tr("管理文档") : "",
        ].join("  "),
        () => {
          name.value = m.name;
          edit.checked = m.edit;
          manage.checked = m.manage;
        },
      );
      button(row, Trash2, tr("移除成员"), () => update(m.name, true), true);
    }
    go("account");
  } else if ((mode === "mail" || mode === "global") && s) {
    const global = mode === "global";
    const hint = document.createElement("small");
    hint.textContent = global
      ? "INK_ROOMS/admin.token"
      : tr(s.custom ? "使用独立邮箱" : "使用默认发件配置");
    form.append(hint);
    const admin = global ? field(form, "系统管理令牌", "password") : null;
    const host = field(form, "SMTP host"),
      port = field(form, "SMTP port", "number", "465"),
      email = field(form, "发件邮箱", "email"),
      name = field(form, "SMTP 账号"),
      password = field(form, "SMTP 密码", "password");
    async function save(clear = false) {
      identify(
        await requestAccount("mail", {
          global,
          clear,
          admin: admin?.value,
          space: s!.id,
          host: host.value,
          port: port.value,
          email: email.value,
          name: name.value,
          password: password.value,
        }),
      );
      accountDialog();
      notify(tr("已保存"));
    }
    action("保存", () => save(), true);
    if (!global && s.custom) action("恢复默认", () => save(true));
    go("account");
  } else {
    const email =
      mode === "register" || mode === "forgot"
        ? field(form, "邮箱", "email")
        : null;
    const name =
      mode === "login" || mode === "register"
        ? field(form, mode === "login" ? "账号或邮箱" : "账号")
        : null;
    const password =
      mode !== "forgot" ? field(form, "密码（至少 10 位）", "password") : null;
    if (password)
      password.autocomplete =
        mode === "login" ? "current-password" : "new-password";
    action(
      mode === "forgot" ? "发送重置链接" : labels[mode],
      async () => {
        const value = await requestAccount(mode, {
          email: email?.value,
          name: name?.value,
          password: password?.value,
          token,
        });
        if (mode === "forgot") {
          accountDialog("login");
          return notify(tr("如邮箱已注册，请查收重置链接"));
        }
        identify(value);
        dlg.close();
        if (activeRoom) await switchView(activeRoom, false);
        else if (cloud) await chooseOnline(cloud);
        else accountDialog();
      },
      true,
    );
    for (const key of ["login", "register", "forgot"])
      if (key !== mode) go(key);
  }
  dlg.show();
}
let authCooldownTimer: number | undefined;
let authFlash = "";

function authField(
  parent: HTMLElement,
  label: string,
  placeholder: string,
  type = "text",
) {
  const wrap = document.createElement("label");
  wrap.className = "auth-field";
  const caption = document.createElement("span");
  caption.className = "auth-label";
  caption.textContent = tr(label);
  const control = document.createElement("span");
  control.className = "auth-control";
  const input = document.createElement("input");
  input.type = type;
  input.placeholder = tr(placeholder);
  input.ariaLabel = tr(label);
  input.autocomplete = "off";
  if (type === "password") input.autocomplete = "current-password";
  if (type === "email") {
    input.inputMode = "email";
    input.autocomplete = "email";
  }
  control.append(input);
  if (type === "password") {
    const reveal = document.createElement("button");
    reveal.type = "button";
    reveal.className = "auth-reveal";
    const sync = (show: boolean) => {
      input.type = show ? "text" : "password";
      reveal.title = reveal.ariaLabel = tr(show ? "隐藏密码" : "显示密码");
      reveal.replaceChildren(createElement(show ? EyeOff : Eye));
    };
    sync(false);
    reveal.onclick = () => sync(input.type === "password");
    control.append(reveal);
  }
  wrap.append(caption, control);
  parent.append(wrap);
  return input;
}

function authStatus(form: HTMLElement) {
  const status = document.createElement("p");
  status.className = "auth-status";
  status.role = "status";
  status.ariaLive = "polite";
  status.hidden = true;
  form.append(status);
  return status;
}

function setAuthStatus(
  box: HTMLElement,
  text: string,
  kind: "info" | "ok" | "error" = "info",
) {
  if (!text) {
    box.hidden = true;
    box.replaceChildren();
    return;
  }
  box.hidden = false;
  box.className = "auth-status " + kind;
  const icon = createElement(
    kind === "error" ? CircleAlert : kind === "ok" ? CheckCircle2 : Info,
  );
  icon.setAttribute("aria-hidden", "true");
  const label = document.createElement("span");
  label.textContent = tr(text);
  box.replaceChildren(icon, label);
}

function authIntro(
  dlg: HTMLElement,
  eyebrow: string,
  title: string,
  subtitle: string,
) {
  const hero = document.createElement("div");
  hero.className = "auth-hero";
  const mark = document.createElement("span");
  mark.className = "auth-mark";
  mark.innerHTML = logo;
  const words = document.createElement("span");
  const brand = document.createElement("span");
  brand.className = "auth-brand";
  brand.textContent = tr("十三页");
  const overline = document.createElement("span");
  overline.className = "auth-overline";
  overline.textContent = tr(eyebrow);
  words.append(brand, overline);
  hero.append(mark, words);
  const heading = document.createElement("strong");
  heading.className = "auth-title";
  heading.textContent = tr(title);
  const lead = document.createElement("p");
  lead.className = "auth-subtitle";
  lead.textContent = tr(subtitle);
  dlg.prepend(hero, heading, lead);
}

function authTabs(form: HTMLElement, active: "login" | "email-login") {
  const tabs = document.createElement("div");
  tabs.className = "auth-tabs";
  tabs.setAttribute("role", "tablist");
  tabs.ariaLabel = tr("登录方式");
  for (const [key, label] of [
    ["login", "密码登录"],
    ["email-login", "验证码登录"],
  ] as const) {
    const tab = document.createElement("button");
    tab.type = "button";
    tab.role = "tab";
    tab.textContent = tr(label);
    tab.title = tr(label);
    tab.ariaSelected = String(key === active);
    tab.tabIndex = key === active ? 0 : -1;
    tab.onclick = () => {
      if (key !== active) accountDialog(key);
    };
    tabs.append(tab);
  }
  form.append(tabs);
}

function accountMailDialog(initial: "global" | "space") {
  if (!accountEnabled) return notify(tr("请通过 HTTPS 或本机地址登录"));
  if (authCooldownTimer) {
    clearInterval(authCooldownTimer);
    authCooldownTimer = undefined;
  }
  let scope = initial;
  if (scope === "space" && !cloud?.owner) scope = "global";
  const scopeLabel =
    scope === "global" ? "全局邮箱" : "空间邮箱";
  const dlg = folderDialog(tr("邮箱设置"));
  dlg.classList.add("auth-modal", "mail-modal", "mail-" + scope);
  dlg.replaceChildren();
  const intro = document.createElement("div");
  intro.className = "mail-intro";
  const mark = document.createElement("span");
  mark.className = "mail-mark";
  mark.append(createElement(MailCheck));
  const words = document.createElement("div");
  const heading = document.createElement("strong");
  heading.textContent = tr(
    scope === "global"
        ? "全局邮箱设置"
        : "空间邮箱设置",
  );
  words.append(heading);
  intro.append(mark, words);
  const scopes = document.createElement("div");
  scopes.className = "mail-scopes";
  scopes.setAttribute("role", "tablist");
  scopes.ariaLabel = tr("邮箱配置范围");
  const choices = [
    ["global", "全局邮箱", Mail],
    ...(cloud?.owner ? [["space", "空间邮箱", Cloud] as const] : []),
  ] as const;
  for (const [key, label, icon] of choices) {
    const tab = document.createElement("button");
    tab.type = "button";
    tab.role = "tab";
    tab.ariaSelected = String(key === scope);
    tab.className = key === scope ? "active" : "";
    tab.append(createElement(icon));
    const text = document.createElement("span");
    text.textContent = tr(label);
    tab.append(text);
    tab.onclick = () => {
      if (key !== scope) accountMailDialog(key);
    };
    scopes.append(tab);
  }
  const form = document.createElement("form");
  form.className = "account-form mail-form";
  dlg.append(intro, scopes, form);
  const status = authStatus(form);
  const state = document.createElement("div");
  state.className = "mail-state empty";
  const stateSummary = document.createElement("span");
  stateSummary.textContent = tr("读取当前配置");
  state.append(stateSummary);
  const note = document.createElement("p");
  note.className = "mail-scope-note";
  const noteIcon = createElement(Info);
  noteIcon.setAttribute("aria-hidden", "true");
  const noteText = document.createElement("span");
  noteText.textContent = tr(
    scope === "global"
        ? "新空间默认继承全局邮箱。"
        : "仅用于当前空间的发信。",
  );
  note.append(noteIcon, noteText);
  form.append(status, state, note);
  const fields = document.createElement("div");
  fields.className = "mail-grid";
  form.append(fields);
  const token = scope === "space" ? null : authField(
    form,
    "管理令牌",
    "输入服务器管理令牌",
    "password",
  );
  if (token) token.autocomplete = "off";
  const tokenRow = token?.closest(".auth-field")!;
  const read = document.createElement("button");
  read.type = "button";
  read.className = "mail-read";
  read.textContent = tr("读取当前配置");
  read.title = read.ariaLabel = tr("读取当前配置");
  const tokenLine = document.createElement("div");
  tokenLine.className = "mail-token-row";
  if (tokenRow) tokenRow.replaceWith(tokenLine);
  if (tokenRow) tokenLine.append(tokenRow, read);
  else tokenLine.append(read);
  form.append(tokenLine);
  const host = authField(fields, "SMTP 服务器", "例如 smtp.example.com");
  host.setAttribute("autocapitalize", "off");
  const port = authField(fields, "端口", "465");
  port.inputMode = "numeric";
  port.value = "465";
  const email = authField(fields, "发件邮箱", "例如 noreply@example.com", "email");
  const name = authField(fields, "SMTP 账号", "通常与发件邮箱相同");
  const password = authField(
    fields,
    "SMTP 密码或授权码",
    "请输入密码或授权码",
    "password",
  );
  password.autocomplete = "new-password";
  const shared = createElement(Info);
  shared.setAttribute("aria-hidden", "true");
  const hint = document.createElement("p");
  hint.className = "mail-hint";
  hint.append(
    shared,
    document.createTextNode(
      tr("支持 465 端口（SSL）与 587 端口（STARTTLS）。留空密码会沿用已保存的凭据；改用其他 SMTP 服务器时请填写对应密码。"),
    ),
  );
  fields.append(hint);
  const testEmail = authField(
    form,
    "测试收件邮箱（可选）",
    account.email || "默认发送到当前账号邮箱",
    "email",
  );
  const actions = document.createElement("div");
  actions.className = "mail-actions";
  form.append(actions);
  const save = document.createElement("button");
  save.type = "submit";
  save.className = "primary";
  save.textContent = tr(scope === "global" ? "保存全局邮箱" : "保存空间邮箱");
  save.title = save.ariaLabel = save.textContent;
  const test = document.createElement("button");
  test.type = "button";
  test.className = "mail-test";
  test.append(createElement(Send));
  const testText = document.createElement("span");
  testText.textContent = tr("发送测试邮件");
  test.append(testText);
  test.title = test.ariaLabel = tr("发送测试邮件");
  actions.append(save, test);
  const clear = document.createElement("button");
  clear.type = "button";
  clear.className = "mail-clear";
  clear.textContent = tr(scope === "space" ? "清除空间设置" : scope === "global" ? "清除全局设置" : "清除系统保存配置");
  clear.hidden = true;
  actions.append(clear);
  let busy = false;
  function showMail(value: MailConfig | null) {
    if (value?.source === "system" || value?.source === "bootstrap") {
      state.textContent = tr("使用默认发件配置");
      clear.hidden = true;
      for (const field of [host, port, email, name, password]) field.value = "";
      password.placeholder = tr("请输入密码或授权码");
      return;
    }
    if (!value) {
      state.className = "mail-state empty";
      state.textContent = tr(
        scope === "global"
            ? "尚未配置发件邮箱"
            : "尚未配置发件邮箱",
      );
      clear.hidden = true;
      password.value = "";
      password.placeholder = tr("请输入密码或授权码");
      return;
    }
    state.className = "mail-state ready";
    const summary = document.createElement("span");
    summary.textContent = `${value.from} · ${value.host}:${value.port}`;
    const source = document.createElement("span");
    source.className = "mail-state-source";
    source.textContent = tr(value.source === "saved" ? "已保存" : "继承全局邮箱");
    state.replaceChildren(summary, source);
    host.value = value.host;
    port.value = String(value.port);
    email.value = value.from;
    name.value = value.login;
    password.value = "";
    password.placeholder = value.hasPassword
      ? tr(value.source === "saved" ? "已配置，留空保持不变" : "已继承，留空保持不变")
      : tr("请输入密码或授权码");
    clear.hidden = value.source !== "saved";
  }
  const payload = () => ({
    scope,
    space: cloud?.id,
    admin: token?.value || "",
    host: host.value,
    port: port.value,
    email: email.value,
    name: name.value,
    password: password.value,
  });
  async function run(button: HTMLButtonElement, task: () => Promise<void>) {
    if (busy) return;
    busy = true;
    const controls = [...actions.querySelectorAll("button"), read] as HTMLButtonElement[];
    controls.forEach((item) => (item.disabled = true));
    try {
      await task();
    } catch (error: any) {
      setAuthStatus(status, error.message || String(error), "error");
    } finally {
      busy = false;
      controls.forEach((item) => (item.disabled = false));
    }
  }
  async function loadConfig() {
    const result = await requestAccount("mail", {
      scope,
      space: cloud?.id,
      admin: token?.value || "",
      read: true,
    });
    showMail(result.mail || null);
    setAuthStatus(
      status,
      result.mail?.source === "saved"
        ? `已读取当前${scopeLabel}配置。`
        : result.mail?.source === "global"
          ? "当前未单独保存，正在继承全局邮箱。"
          : "使用默认发件配置",
      "ok",
    );
  }
  read.onclick = () => run(read, loadConfig);
  form.onsubmit = (event) => {
    event.preventDefault();
    void run(save, async () => {
      const result = await requestAccount("mail", payload());
      showMail(result.mail || null);
      setAuthStatus(status, `${scopeLabel}已保存。`, "ok");
      notify(tr("已保存") + tr(scopeLabel));
    });
  };
  test.onclick = () =>
    run(test, async () => {
      setAuthStatus(status, "正在连接邮件服务器并发送测试邮件…", "info");
      const result = await requestAccount("mailTest", {
        ...payload(),
        testEmail: testEmail.value,
      });
      showMail(result.mail || null);
      setAuthStatus(
        status,
        "测试邮件已发送至 " + (result.tested || email.value),
        "ok",
      );
    });
  clear.onclick = () =>
    run(clear, async () => {
      const result = await requestAccount("mail", {
        scope,
        space: cloud?.id,
        admin: token?.value || "",
        clear: true,
      });
      showMail(result.mail || null);
      setAuthStatus(
        status,
        result.mail
          ? "已清除保存的配置，目前仍在使用继承的发件邮箱。"
          : `已清除保存的${scopeLabel}配置。`,
        "ok",
      );
    });
  dlg.show();
  if (scope === "space") void run(read, loadConfig);
}

function renderResetPage(token: string) {
  const page = document.createElement("div");
  page.className = "reset-page";
  const card = document.createElement("section");
  card.className = "reset-card";
  const brand = document.createElement("div");
  brand.className = "reset-brand";
  const mark = document.createElement("span");
  mark.className = "auth-mark";
  mark.innerHTML = logo;
  const brandWords = document.createElement("span");
  const title = document.createElement("strong");
  title.textContent = tr("十三页");
  const sub = document.createElement("small");
  sub.textContent = tr("账号安全");
  brandWords.append(title, sub);
  brand.append(mark, brandWords);
  const hero = document.createElement("div");
  hero.className = "reset-hero";
  const badge = document.createElement("span");
  badge.className = "reset-badge";
  badge.append(createElement(KeyRound));
  const heading = document.createElement("h1");
  heading.textContent = tr("设置新密码");
  const lead = document.createElement("p");
  lead.textContent = tr("请设置新的登录密码。重置后旧密码会立即失效，并自动登录当前账号。");
  hero.append(badge, heading, lead);
  const form = document.createElement("form");
  form.className = "reset-form";
  form.noValidate = true;
  const password = authField(form, "新密码", "密码（至少 10 位）", "password");
  password.autocomplete = "new-password";
  const confirm = authField(form, "确认新密码", "再次输入新密码", "password");
  confirm.autocomplete = "new-password";
  const hint = document.createElement("span");
  hint.className = "auth-hint";
  hint.textContent = tr("密码需为 10–256 位，请使用只有你知道的密码。");
  form.append(hint);
  const status = authStatus(form);
  const submit = document.createElement("button");
  submit.type = "submit";
  submit.className = "reset-submit";
  submit.textContent = tr("保存新密码并登录");
  form.append(submit);
  const footer = document.createElement("div");
  footer.className = "reset-footer";
  const note = document.createElement("span");
  note.textContent = tr("重置链接 15 分钟内有效，仅可使用一次。");
  const back = document.createElement("a");
  back.href = location.pathname + location.search;
  back.textContent = tr("返回登录");
  footer.append(note, back);
  card.append(brand, hero, form, footer);
  page.append(card);
  document.body.append(page);
  let busy = false;
  form.onsubmit = async (event) => {
    event.preventDefault();
    if (busy) return;
    if (password.value !== confirm.value) {
      setAuthStatus(status, "两次输入的密码不一致", "error");
      confirm.focus();
      return;
    }
    busy = true;
    submit.disabled = true;
    setAuthStatus(status, "");
    try {
      await requestAccount("reset", { password: password.value, token });
      setAuthStatus(status, "密码已更新，正在进入你的工作区…", "ok");
      setTimeout(() => {
        history.replaceState({}, "", location.pathname + location.search);
        location.reload();
      }, 450);
    } catch (error: any) {
      setAuthStatus(status, error.message || String(error), "error");
      busy = false;
      submit.disabled = false;
    }
  };
  password.focus();
}

function accountDialog(mode = account.name ? "account" : "login", token = "") {
  if (!accountEnabled) return notify(tr("请通过 HTTPS 或本机地址登录"));
  if (mode === "account" || mode === "members")
    return accountSettingsDialog(mode, token);
  if (mode === "globalMail" || mode === "global")
    return accountMailDialog("global");
  if (mode === "spaceMail" || mode === "mail")
    return accountMailDialog("space");
  if (authCooldownTimer) {
    clearInterval(authCooldownTimer);
    authCooldownTimer = undefined;
  }
  const flash = authFlash;
  authFlash = "";
  const titles: Record<string, string> = {
    login: "登录你的工作区",
    "email-login": "邮箱验证码登录",
    register: "创建账号",
    forgot: "找回密码",
    reset: "设置新密码",
  };
  const dlg = folderDialog(tr(titles[mode] || "登录"));
  dlg.classList.add("auth-modal", "auth-" + mode);
  // authIntro renders the complete header (and the old heading is not shown).
  dlg.replaceChildren();
  const form = document.createElement("form");
  form.className = "account-form auth-form";
  form.noValidate = true;
  dlg.append(form);
  const notice = authStatus(form);
  if (flash) setAuthStatus(notice, flash, "ok");
  const defaultSpace = cloud;
  async function finish(value: Account) {
    identify(value);
    dlg.close();
    if (activeRoom) await switchView(activeRoom, false);
    else if (cloud) await chooseOnline(cloud);
    else accountDialog();
  }
  let busy = false;
  function submit(label: string, text: string, task: () => Promise<void>) {
    const control = document.createElement("button");
    control.type = "submit";
    control.className = "auth-submit";
    control.title = control.ariaLabel = tr(label);
    const words = document.createElement("span");
    words.textContent = tr(text);
    control.append(words);
    form.append(control);
    form.onsubmit = async (event) => {
      event.preventDefault();
      if (busy) return;
      busy = true;
      control.disabled = true;
      setAuthStatus(notice, "");
      try {
        await task();
      } catch (error: any) {
        setAuthStatus(notice, error.message || String(error), "error");
      } finally {
        busy = false;
        control.disabled = false;
      }
    };
    return control;
  }
  function switchLine(lead: string, links: [string, string][]) {
    const row = document.createElement("div");
    row.className = "auth-switch";
    const words = document.createElement("span");
    words.textContent = tr(lead);
    row.append(words);
    for (const [label, target] of links) {
      const link = button(row, null, tr(label), () => accountDialog(target));
      link.className = "auth-link";
    }
    form.append(row);
  }
  if (mode === "login") {
    authIntro(
      dlg,
      "欢迎回来",
      "登录你的工作区",
      "继续整理个人笔记，或与空间成员一起协作。",
    );
    authTabs(form, "login");
    const who = authField(form, "账号或邮箱", "账号或邮箱");
    who.autocomplete = "username";
    const password = authField(form, "密码", "密码（至少 10 位）", "password");
    password.autocomplete = "current-password";
    const forgotRow = document.createElement("div");
    forgotRow.className = "auth-inline-link";
    const forgot = button(forgotRow, null, tr("忘记密码？"), () =>
      accountDialog("forgot"),
    );
    forgot.className = "auth-link";
    form.append(forgotRow);
    submit("登录", "登录", async () => {
      const value = await requestAccount(
        "login",
        {
          name: who.value,
          password: password.value,
        },
        true,
        () =>
          setAuthStatus(
            notice,
            "连接中断，正在自动重试…",
            "info",
          ),
      );
      await finish(value);
    });
    switchLine("还没有账号？", [["免费注册", "register"]]);
  } else if (mode === "email-login") {
    authIntro(
      dlg,
      "安全登录",
      "邮箱验证码登录",
      "无需记忆密码，我们会向注册邮箱发送 6 位验证码。",
    );
    authTabs(form, "email-login");
    const email = authField(form, "邮箱", "注册邮箱", "email");
    const codeRow = document.createElement("div");
    codeRow.className = "auth-code-row";
    const code = authField(codeRow, "验证码", "6 位数字验证码");
    code.inputMode = "numeric";
    code.autocomplete = "one-time-code";
    code.maxLength = 6;
    code.pattern = "[0-9]*";
    code.addEventListener("input", () => {
      code.value = code.value.replace(/\D/g, "").slice(0, 6);
    });
    const send = document.createElement("button");
    send.type = "button";
    send.className = "auth-send";
    send.textContent = tr("获取验证码");
    send.title = send.ariaLabel = tr("获取验证码");
    codeRow.append(send);
    form.append(codeRow);
    const startCooldown = (seconds: number) => {
      if (authCooldownTimer) clearInterval(authCooldownTimer);
      const until = Date.now() + Math.max(1, seconds) * 1000;
      const update = () => {
        const left = Math.ceil((until - Date.now()) / 1000);
        if (left <= 0) {
          if (authCooldownTimer) clearInterval(authCooldownTimer);
          authCooldownTimer = undefined;
          send.disabled = false;
          send.textContent = tr("重新发送");
          send.title = send.ariaLabel = tr("重新发送");
          return;
        }
        send.disabled = true;
        const label =
          left >= 60
            ? `${Math.floor(left / 60)}:${String(left % 60).padStart(2, "0")} ${tr("后重发")}`
            : `${left} ${tr("秒后重发")}`;
        send.textContent = label;
        send.title = send.ariaLabel = label;
      };
      update();
      authCooldownTimer = window.setInterval(update, 250);
    };
    send.onclick = async () => {
      if (busy || send.disabled) return;
      busy = true;
      send.disabled = true;
      setAuthStatus(notice, "正在发送验证码…", "info");
      try {
        const result = await requestAccount("login-code", {
          email: email.value.trim(),
        });
        setAuthStatus(notice, "验证码已发送，请查收邮箱（含垃圾邮件箱）。", "ok");
        startCooldown(result.retryAfter ?? 60);
        code.focus();
      } catch (error: any) {
        setAuthStatus(notice, error.message || String(error), "error");
        if (typeof error.retryAfter === "number") startCooldown(error.retryAfter);
        else {
          send.disabled = false;
          send.textContent = tr("获取验证码");
          send.title = send.ariaLabel = tr("获取验证码");
        }
      } finally {
        busy = false;
      }
    };
    submit("登录", "登录", async () => {
      if (code.value.length !== 6)
        throw Error(tr("请输入 6 位邮箱验证码"));
      const value = await requestAccount("email-login", {
        email: email.value.trim(),
        code: code.value,
      });
      await finish(value);
    });
    switchLine("还没有账号？", [["免费注册", "register"]]);
  } else if (mode === "register") {
    authIntro(
      dlg,
      "开始使用",
      "创建你的十三页账号",
      "注册后会自动拥有个人工作区，也可邀请成员协作。",
    );
    const email = authField(form, "邮箱", "邮箱", "email");
    const name = authField(form, "账号", "账号");
    name.autocomplete = "username";
    const password = authField(form, "密码", "密码（至少 10 位）", "password");
    password.autocomplete = "new-password";
    const hint = document.createElement("span");
    hint.className = "auth-hint";
    hint.textContent = tr("密码至少 10 位，请使用只有你知道的密码。");
    password.closest(".auth-field")!.after(hint);
    submit("注册", "创建账号", async () => {
      const value = await requestAccount("register", {
        email: email.value.trim(),
        name: name.value.trim(),
        password: password.value,
      });
      await finish(value);
    });
    switchLine("已有账号？", [["返回登录", "login"]]);
  } else if (mode === "forgot") {
    authIntro(
      dlg,
      "找回访问权限",
      "找回密码",
      "输入注册邮箱，我们会发送一封 15 分钟内有效的重置链接。",
    );
    const email = authField(form, "邮箱", "注册邮箱", "email");
    submit("发送重置链接", "发送重置链接", async () => {
      await requestAccount("forgot", { email: email.value.trim() });
      authFlash = "如果该邮箱已注册，重置链接已经发出，请查收邮箱。";
      accountDialog("login");
    });
    switchLine("想起密码了？", [["返回登录", "login"]]);
  } else if (mode === "reset") {
    authIntro(
      dlg,
      "重置密码",
      "设置新密码",
      "请设置新的登录密码。重置后旧密码将立即失效。",
    );
    const password = authField(form, "新密码", "密码（至少 10 位）", "password");
    password.autocomplete = "new-password";
    const hint = document.createElement("span");
    hint.className = "auth-hint";
    hint.textContent = tr("密码至少 10 位，请使用只有你知道的密码。");
    password.closest(".auth-field")!.after(hint);
    submit("重置密码", "保存新密码并登录", async () => {
      const value = await requestAccount("reset", {
        password: password.value,
        token,
      });
      await finish(value);
    });
    switchLine("已经重置完成？", [["前往登录", "login"]]);
  }
  dlg.show();
}

function restoreOwner(room: string) {
  if (!accountEnabled) return notify(tr("请通过 HTTPS 或本机地址登录"));
  const dlg = folderDialog(tr("恢复管理权限"));
  const form = document.createElement("section");
  form.className = "account-form";
  dlg.append(form);
  const email = field(form, "管理者邮箱", "email"),
    code = field(form, "验证码");
  button(form, null, tr("发送验证码"), async () => {
    await requestAccount("code", { room, email: email.value });
    notify(tr("请查收验证码"));
  });
  button(form, null, tr("验证并管理"), async () => {
    await requestAccount("recover", {
      room,
      email: email.value,
      code: code.value,
    });
    await switchView(room, false);
  }).className = "primary";
  const hint = document.createElement("small");
  hint.textContent = "node room-owner.mjs " + room;
  form.append(hint);
  const key = field(form, "管理密钥", "password");
  button(form, null, tr("使用管理令牌"), async () => {
    await requestAccount("token", { room, token: key.value.trim() });
    await switchView(room, false);
  });
  button(form, null, tr("绑定旧文档到当前空间"), async () => {
    if (!cloud?.owner) throw Error(tr("请先登录"));
    await requestAccount("bind", {
      room,
      token: key.value.trim(),
      space: cloud.id,
    });
    await switchView(room, false);
  });
  dlg.show();
}
function manage(key: string, data: Access) {
  const dlg = folderDialog(tr("管理协作权限"));
  const notice = document.createElement("p");

  const list = document.createElement("section");
  list.className = "access-list";
  notice.textContent = tr("勾选后立即生效。关闭导出后，仍可复制可见内容。");
  dlg.append(notice, list);
  function render(info: Access) {
    list.replaceChildren();
    for (const [id, v] of Object.entries(info.links || {})) {
      const row = document.createElement("div"),
        name = document.createElement("strong");
      name.textContent =
        v.label === "默认编辑链接"
          ? tr("默认链接")
          : ["原编辑链接", "邀请链接"].includes(v.label)
            ? tr(v.label)
            : v.label;
      row.append(name);
      const trigger = button(
        row,
        null,
        ((v.login ?? !info.local) ? tr("登录") : tr("访客")) +
          " · " +
          roles[v.role] +
          (v.exportable !== false ? " · " + tr("可导出") : "") +
          " ▾",
        () => {},
      );
      trigger.className = "role-choice";
      trigger.ariaExpanded = "false";
      const choices = document.createElement("div");
      choices.popover = "auto";
      trigger.popoverTargetElement = choices;
      choices.ontoggle = () => {
        const opening = choices.matches(":popover-open");
        trigger.ariaExpanded = String(opening);
        if (!opening) return;
        const rect = trigger.getBoundingClientRect();
        choices.style.left =
          Math.max(6, rect.right - choices.offsetWidth) + "px";
        choices.style.top =
          (rect.bottom + choices.offsetHeight + 8 < innerHeight
            ? rect.bottom + 5
            : Math.max(6, rect.top - choices.offsetHeight - 5)) + "px";
      };
      choices.className = "permission-options";
      function option(title: string, on: boolean) {
        const label = document.createElement("label"),
          input = document.createElement("input");
        input.type = "checkbox";
        input.checked = on;
        label.append(input, title);
        choices.append(label);
        return input;
      }
      const edit = option(roles.editor, v.role === "editor"),
        comment = option(roles.commenter, v.role !== "viewer"),
        download = option(tr("可导出"), v.exportable !== false);
      edit.onchange = () => {
        if (edit.checked) comment.checked = true;
      };
      comment.onchange = () => {
        if (!comment.checked) edit.checked = false;
      };
      const login = option(tr("需要登录"), v.login ?? !info.local);
      choices.onchange = async () => {
        const next = edit.checked
          ? "editor"
          : comment.checked
            ? "commenter"
            : "viewer";
        const inputs = [edit, comment, download, login];
        inputs.forEach((x) => (x.disabled = true));
        try {
          const updated = await access(
            key,
            "change",
            id,
            next,
            download.checked ? "1" : "0",
            login.checked,
          );
          Object.assign(v, updated.links![id]);
          trigger.title =
            trigger.ariaLabel =
            trigger.querySelector("span")!.textContent =
              (login.checked ? tr("登录") : tr("访客")) +
              " · " +
              roles[next] +
              (download.checked ? " · " + tr("可导出") : "") +
              " ▾";
        } catch (e: any) {
          notify(e.message);
          render(info);
        } finally {
          inputs.forEach((x) => (x.disabled = false));
        }
      };
      button(
        row,
        Copy,
        tr("复制链接"),
        async () => {
          const url = invitation(id);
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
              : tr("已复制") +
                  ((v.login ?? !info.local) ? tr("登录") : tr("访客")) +
                  " · " +
                  roles[v.role] +
                  tr("链接"),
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
      row.append(choices);
      list.append(row);
    }
  }
  const form = document.createElement("div");
  form.className = "access-create";
  const label = document.createElement("input");
  label.placeholder = tr("备注，如「设计评审组」");
  label.maxLength = 40;
  form.append(label);
  for (const role of ["viewer", "commenter", "editor"] as const)
    button(
      form,
      Plus,
      role === "viewer"
        ? tr("新建只读链接")
        : role === "commenter"
          ? tr("新建评论链接")
          : tr("新建编辑链接"),
      async () => {
        render(await access(key, "create", "", role, label.value));
        label.value = "";
      },
    );
  dlg.append(form);
  render(data);
  dlg.show();
}
let exportable = true;
let session = new AbortController(),
  roomActive = false,
  viewer = false;
let disconnect: (() => void) | undefined;
let routing = 0;
const initialTitle = document.title;
let activeMemberDoc = "",
  activeRoom = "",
  isOffline = () => false;
function routeId() {
  return /^#room=([a-f0-9]{48})$/.exec(location.hash)?.[1] || "";
}
function renderGuestGate(message: string, id: string, loginRequired: boolean) {
  document.body.classList.add("guest-room", "room-denied");
  const loading = $("#room-loading");
  if (!loading) return;
  loading.className = "failed auth-gate";
  loading.replaceChildren();
  const card = document.createElement("section");
  card.className = "guest-card";
  const head = document.createElement("div");
  head.className = "guest-head";
  const brand = document.createElement("div");
  brand.className = "guest-brand";
  brand.innerHTML = logo;
  const brandName = document.createElement("strong");
  brandName.textContent = tr("十三页");
  brand.append(brandName);
  const language = languageControl(head, true);
  language.classList.add("guest-language");
  head.prepend(brand);
  const badge = document.createElement("div");
  badge.className = "guest-badge";
  badge.append(
    createElement(loginRequired ? Lock : CircleAlert, { "aria-hidden": "true" }),
  );
  const title = document.createElement("strong");
  title.className = "guest-title";
  title.textContent = tr(loginRequired ? "登录后继续阅读" : message);
  const note = document.createElement("p");
  note.textContent = tr(
    loginRequired
      ? "这份文档需要登录后才能查看。请使用你的账号登录，登录成功后会自动回到当前文档。"
      : "这份文档暂时无法打开。链接可能已失效、被撤销，或当前账号没有访问权限。",
  );
  const actions = document.createElement("div");
  actions.className = "guest-actions";
  if (loginRequired) {
    const signIn = button(actions, LogIn, tr("登录并继续"), () =>
      accountDialog("login"),
    );
    signIn.className = "primary";
  }
  const back = button(actions, ArrowLeft, tr("返回工作区"), () => switchView(""));
  back.className = loginRequired ? "guest-back" : "primary";
  const foot = document.createElement("div");
  foot.className = "guest-foot";
  const restore = button(foot, KeyRound, tr("恢复管理权限"), () =>
    restoreOwner(id),
  );
  restore.className = "guest-restore";
  const protect = document.createElement("span");
  protect.innerHTML = "";
  protect.append(createElement(ShieldCheck, { "aria-hidden": "true" }));
  const protectText = document.createElement("span");
  protectText.textContent = tr("受保护的协作文档");
  protect.append(protectText);
  foot.prepend(protect);
  card.append(head, badge, title, note, actions, foot);
  loading.append(card);
}
async function switchView(id: string, push = true, local?: Doc, clearOnly = false) {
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

  collectionsUI?.hide();
  clearTools();
  const turn = ++routing;
  await flush();
  if (turn !== routing) return;
  if (push)
    history.replaceState({ room: id }, "", location.pathname + location.search);
  activeMemberDoc = "";
  localManager = false;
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
  if (!id) onlineSelected = false;
  roomActive = !!id;
  roomTools = undefined;
  exportable = true;
  readonly = viewer = false;
  current = undefined!;
  document.title = initialTitle;
  document.body.classList.remove(
    "opened",
    "room",
    "link-reader",
    "reader-expanded",
    "guest-room",
    "room-denied",
  );
  $("main").classList.remove("preview");
  $("#dropdown").hidden = true;
  $("#team")?.remove();
  $("#room-loading")?.remove();
  $("#scroll").classList.remove("room-pending");
  $("#room-search")?.remove();
  $("#top").after($("#dock"));
  for (const s of ["#top", "#dock", "#edit", "#cover"]) $(s).replaceChildren();
  $(".title").innerHTML =
    `<button id="emoji"></button><textarea rows="1" placeholder="${tr("无标题")}" aria-label="${tr("文档标题")}"></textarea>`;
  $("#scroll").scrollTop = 0;
  if (id) {
    if (!account.name || $("#docs").childElementCount === 0) draw();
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
  if (clearOnly) return;
  if (!local && accountEnabled && !docs.length) return workspaceHome();
  if (!local && !docs.length) await loadLocalDocs();
  await open(
    local ||
      docs.find(
        (d) => d.documentId === localStorage.getItem("last" + spaceId),
      ) ||
      docs[0],
  );
}
async function workspaceHome(previous?: string): Promise<void> {
  const turn = routing;
  const state = await requestAccount("state").catch(() => null);
  if (turn !== routing || routeId()) return;
  identify(state || {});
  const accessible = previous && state?.spaces?.some(space =>
    space.docs.some(doc => doc.id === previous),
  );
  if (accessible) return switchView(previous, false);
  history.replaceState({}, "", location.pathname + location.search);
  if (cloud) return chooseOnline(cloud);
  accountDialog("login");
}
async function boot() {
  panel = modal($(".shell"), tr("十三页"));
  collectionsUI = createCollectionsUI({
    getSpace: () => cloud as unknown as CollectionSpace | undefined,
    dialog: (title) => folderDialog(title),
    notify,
    ask,
    menu,
    organize,
    createBlankDoc: (zone, init) => createBlankOnline(zone, init),
    openDocument: async (id) => {
      collectionsUI?.hide(true);
      await switchView(id);
    },
    openCollection: openCollectionPage,
    refreshSidebar: () => {
      if (cloud) draw();
    },
  });
  const brand = $("#workspace-brand");
  const brandKey = "ink-workspace-brand" + spaceId;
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
  window.addEventListener("ink-language", drawBrand);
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
    file.accept = "image/*,.avif,.jfif,.heic,.bmp,.tif,.tiff";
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
        const blob = await crop(selected, true);
        if (!blob) {
          file.value = "";
          return;
        }
        upload = await new Promise<string>((ok, fail) => {
          const reader = new FileReader();
          reader.onload = () => ok(String(reader.result));
          reader.onerror = fail;
          reader.readAsDataURL(blob);
        });
        error.textContent = "";
        const preview = document.createElement("img");
        preview.width = preview.height = 48;
        preview.src = upload;
        error.append(preview);
      } catch {
        error.textContent = tr("不支持的图片");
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
      void saveToFolder();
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
      void saveToFolder();
      dialog.close();
    };
    dialog.append(form);
    dialog.show();
  };
  outlineButton = attachOutline($("#scroll"), $("#outline"));
  installHorizontalScroll();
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
    if (document.querySelector("dialog[open]")) return;
    if (ev.key === "Escape" && document.querySelector(":popover-open")) return;
    if (ev.key === "Escape" && document.querySelector(".document-tools"))
      clearTools();
    if (ev.key === "Escape" && panel.isOpen() && !ev.isComposing) panel.close();
    if (ev.key === "Escape") $("#dropdown").hidden = true;
  });
  function viewImage(img: HTMLImageElement) {
    const dlg = document.createElement("dialog"),
      copy = new Image();
    dlg.className = "image-lightbox";
    copy.src = img.currentSrc || img.src;
    copy.alt = img.alt;
    copy.draggable = false;
    let zoom = 1,
      x = 0,
      y = 0,
      moved = false;
    function paint() {
      const fit = Math.min(
        copy.clientWidth / copy.naturalWidth,
        copy.clientHeight / copy.naturalHeight,
      );
      const dx = Math.max(
          0,
          (copy.naturalWidth * fit * zoom - copy.clientWidth) / 2,
        ),
        dy = Math.max(
          0,
          (copy.naturalHeight * fit * zoom - copy.clientHeight) / 2,
        );
      x = Math.min(dx, Math.max(-dx, x));
      y = Math.min(dy, Math.max(-dy, y));
      copy.style.transform =
        "translate(" + x + "px," + y + "px) scale(" + zoom + ")";
      copy.style.cursor = zoom > 1 ? "grab" : "zoom-out";
    }
    dlg.addEventListener(
      "wheel",
      (e) => {
        e.preventDefault();
        const r = dlg.getBoundingClientRect(),
          old = zoom;
        zoom = Math.max(
          0.5,
          Math.min(
            10,
            old * Math.exp(-e.deltaY * (e.deltaMode ? 0.04 : 0.0018)),
          ),
        );
        x += (x + r.left + r.width / 2 - e.clientX) * (zoom / old - 1);
        y += (y + r.top + r.height / 2 - e.clientY) * (zoom / old - 1);
        paint();
      },
      { passive: false },
    );
    copy.onpointerdown = (e) => {
      moved = false;
      if (e.button !== 0 || zoom <= 1) return;
      copy.setPointerCapture(e.pointerId);
      const a = e.clientX,
        b = e.clientY,
        startX = x,
        startY = y;
      copy.onpointermove = (m) => {
        if (!copy.hasPointerCapture(m.pointerId)) return;
        moved ||= Math.hypot(m.clientX - a, m.clientY - b) > 3;
        x = startX + m.clientX - a;
        y = startY + m.clientY - b;
        paint();
      };
    };
    dlg.onclick = (e) => {
      if (!moved || e.target === dlg) dlg.close();
      moved = false;
    };
    const size = new ResizeObserver(paint);
    dlg.onclose = () => {
      size.disconnect();
      dlg.remove();
    };
    dlg.append(copy);
    copy.onload = paint;
    size.observe(copy);
    document.body.append(dlg);
    dlg.showModal();
  }
  for (const type of ["dblclick", "contextmenu"] as const)
    window.addEventListener(
      type,
      (ev) => {
        const img = (ev.target as Element).closest<HTMLImageElement>(
          "#edit img.bn-visual-media",
        );
        const id = img?.closest<HTMLElement>(".bn-block[data-id]")?.dataset.id;
        if (!img || !id) return;
        ev.stopImmediatePropagation();
        ev.preventDefault();
        if (type === "dblclick") return viewImage(img);
        const editor = api.editor;
        const block = editor.getBlock(id);
        if (block?.type !== "image") return;
        const changeProps = (props: any) => {
          if (!readonly && api.editor === editor && editor.getBlock(id))
            editor.updateBlock(id, { props });
        };
        const width = img.closest(".bn-block-content")!.clientWidth;
        const actions: any[][] = [[Eye, tr("放大查看"), () => viewImage(img)]];
        if (!readonly)
          actions.push(
            [
              Picture,
              tr(block.props.framed ? "移除边框" : "添加边框"),
              () => changeProps({ framed: !block.props.framed }),
            ],
            ...[0.5, 0.75, 1].map((k) => [
              Columns2,
              tr("图片") + " · " + k * 100 + "%",
              () => changeProps({ previewWidth: Math.round(width * k) }),
            ]),
            [
              Settings2,
              tr("居中对齐"),
              () => changeProps({ textAlignment: "center" }),
            ],
            [
              Upload,
              tr("替换图片"),
              () => {
                const f = document.createElement("input");
                f.type = "file";
                f.accept = "image/*";
                const upload = roomTools?.upload ?? uploadImage;
                f.onchange = async () => {
                  const file = f.files?.[0];
                  if (!file) return;
                  try {
                    changeProps({
                      url: await upload(await readyImage(file)),
                      name: file.name,
                    });
                  } catch (e: any) {
                    notify(e.message);
                  }
                };
                f.click();
              },
            ],
            [
              Trash2,
              tr("删除图片"),
              () => {
                if (!readonly && api.editor === editor)
                  editor.removeBlocks([id]);
              },
            ],
          );
        menu(new DOMRect(ev.clientX, ev.clientY), actions);
      },
      true,
    );
  const target = routeId();
  const reset = /^#reset=([a-f0-9]{64})$/.exec(location.hash)?.[1];
  if (reset) {
    // Password reset is a dedicated page. Keep the one-time token in the URL
    // so a refresh does not silently discard the link.
    document.documentElement.classList.add("reset-route");
    ($("main") as HTMLElement).hidden = true;
    renderResetPage(reset);
    return;
  }
  if (target) {
    await localView(false);
    await switchView(target, false);
    identify(account);
  } else if (!accountEnabled) {
    // Browser-only builds have no file-system backend. IndexedDB is confined
    // to this explicit offline mode and is never loaded by a server-backed app.
    await localView(true);
    await switchView("", false);
  } else {
    await localView(false);
    await workspaceHome(history.state?.room);
  }
  window.addEventListener("focus", async () => {
    if (!accountEnabled) return;
    const next = await requestAccount("state").catch(() => null);
    if (!next) return;
    const changed = next.name !== account.name;
    identify(next);
    if (changed && activeRoom) void switchView(activeRoom, false);
  });
}
let localLoaded = false;
async function loadLocalDocs() {
  if (localLoaded) return;
  if (!spaceId && !localStorage.getItem("ink-guide-v2")) {
    const { oldSample } = await import("./legacy-samples");
    await migrateSamples(oldSample, makeGuide);
    localStorage.setItem("ink-guide-v2", "1");
  }
  docs = await list();
  if (!docs.length) {
    docs = localStorage.getItem("last" + spaceId) ? [fresh()] : [makeGuide()];
    await Promise.all(docs.map((d) => put(d)));
  }
  localLoaded = true;
}
async function localView(withData = true) {
  if (withData) await loadLocalDocs();
  const sb = button($("#nav"), Search, tr("搜索"), search);
  sb.insertAdjacentHTML("beforeend", "<kbd>⌘ K</kbd>");

  button($("footer"), Upload, tr("导入文档"), () => load());
  button($("footer"), FolderInput, tr("导入文件夹"), () => load(true));
  button($("footer"), CircleHelp, tr("使用帮助"), () => {
    const guide =
      docs.find((x) => x.title === tr("使用指南")) ||
      docs.find(
        (x) =>
          ["使用指南", "Getting started"].includes(x.title) && x.emoji === "👋",
      );
    return guide ? open(guide) : create(makeGuide());
  });
  const languageButton = languageControl($("footer"));
  languageButton.id = "language";
  const languageName = document.createElement("small");
  languageName.textContent = languages[locale];
  languageButton.append(languageName);
  const spaces = (): Record<string, string> =>
    JSON.parse(localStorage.getItem("ink-spaces") || "{}");
  const local = button(
    $("footer"),
    accountEnabled ? Cloud : HardDrive,
    accountEnabled
      ? cloud?.name || tr("工作区")
      : spaces()[spaceId] || tr("离线本地工作区"),
    async () => {
      if (accountEnabled) {
        const dlg = folderDialog(tr("切换工作区"));
        const section = document.createElement("section");
        section.className = "spaces";
        dlg.append(section);
        for (const space of account.spaces || []) {
          const row = document.createElement("div");
          row.className = "space-row";
          section.append(row);
          const choice = button(
            row,
            space.team ? Users : Cloud,
            space.name,
            () => chooseOnline(space),
          );
          const storage = document.createElement("small");
          storage.textContent =
            tr(space.team ? "团队" : "在线") +
            " · " +
            tr(space.owner ? "我创建的" : "我加入的") +
            " · " +
            tr("服务器存储");
          choice.append(storage);
          choice.ariaPressed = String(onlineSelected && space === cloud);
        }
        if (!account.spaces?.length) {
          const note = document.createElement("p");
          note.className = "storage-isolated-note";
          note.textContent = tr(
            "登录后可使用服务器工作区。浏览器里的旧离线缓存不会出现在这里。",
          );
          dlg.append(note);
        }
        const manage = button(dlg, Users, tr("账号与空间"), () => {
          dlg.close();
          accountDialog();
        });
        manage.className = "storage-account";
        dlg.show();
        return;
      }
      const dlg = folderDialog(tr("切换工作区"));
      const currentLocation = await locationFor();
      async function select(key: string) {
        if (key === spaceId) {
          await loadLocalDocs();
          onlineSelected = false;
          draw();
          topbar();
          return roomActive ? switchView("") : dlg.close();
        }
        if (roomActive) await switchView("");
        await flush();
        localStorage.setItem("ink-active-space", key);
        history.replaceState({}, "", location.pathname);
        location.reload();
      }
      const section = document.createElement("section");
      section.className = "spaces";
      dlg.append(section);
      for (const space of account.spaces || []) {
        const row = document.createElement("div");
        row.className = "space-row";
        section.append(row);
        const choice = button(row, space.team ? Users : Cloud, space.name, () =>
          chooseOnline(space),
        );
        const storage = document.createElement("small");
        storage.textContent =
          tr(space.team ? "团队" : "在线") +
          " · " +
          tr(space.owner ? "我创建的" : "我加入的") +
          " · " +
          tr("服务器存储");
        choice.append(storage);
        choice.ariaPressed = String(onlineSelected && space === cloud);
      }
      for (const [key, title] of Object.entries({
        "": tr("本地工作区"),
        ...spaces(),
      })) {
        const row = document.createElement("div");
        row.className = "space-row";
        section.append(row);
        const choice = button(
          row,
          key === spaceId ? Check : HardDrive,
          title,
          () => select(key),
        );
        choice.ariaPressed = String(!onlineSelected && key === spaceId);
        const locationInfo =
          key === spaceId ? currentLocation : await locationFor(key);
        const path = document.createElement("small");
        path.textContent = path.title = locationInfo
          ? locationInfo.dir.name + " / " + locationInfo.file
          : tr("浏览器本地存储") + " · IndexedDB";
        choice.append(path);
        if (key === spaceId) {
          if (pickFolder) {
            const move = button(
              row,
              FolderInput,
              tr("更改位置并迁移"),
              async () => {
                try {
                  const dest = await pickFolder!();
                  move.disabled = true;
                  await flush();
                  const result = await migrate(spaceId, title, dest);
                  path.textContent = result.dir.name + " / " + result.file;
                  await saveToFolder();
                  notify(tr("迁移完成，原副本已保留"));
                } catch (e: any) {
                  if (e.name !== "AbortError") notify(e.message);
                } finally {
                  move.disabled = false;
                }
              },
            );
            if (
              currentLocation &&
              (await currentLocation.dir.queryPermission({
                mode: "readwrite",
              })) !== "granted"
            ) {
              button(row, null, tr("重新授权"), async () => {
                await reconnect(currentLocation);
                await saveToFolder();
                dlg.close();
              });
            }
          }
        }
      }
      const form = document.createElement("form"),
        field = document.createElement("input"),
        add = document.createElement("button"),
        tip = document.createElement("small"),
        label = document.createElement("label");
      label.textContent = tr("工作区名称");
      field.className = "ink-field";
      field.placeholder = tr("请先输入工作区名称");
      field.maxLength = 40;
      label.append(field);
      const storage = document.createElement("select");
      storage.className = "ink-field";
      storage.ariaLabel = tr("存储位置");
      storage.add(new Option(tr("在线") + " · " + tr("服务器存储"), "online"));
      if (pickFolder)
        storage.add(
          new Option(tr("本地工作区") + " · " + tr("选择存放位置"), "folder"),
        );

      let dest: FileSystemDirectoryHandle | undefined;
      const choose = button(form, Folder, tr("选择存放位置"), async () => {
        try {
          dest = await pickFolder!();
          choose.querySelector("span")!.textContent = dest!.name;
          validate();
        } catch (e: any) {
          if (e.name !== "AbortError") notify(e.message);
        }
      });
      choose.type = "button";
      add.type = "submit";
      form.prepend(label, storage);
      form.append(add, tip);
      dlg.append(form);
      const validate = () => {
        const online = storage.value === "online";
        choose.hidden = online;
        choose.disabled = !field.value.trim();
        add.disabled =
          (!online || !!account.name) &&
          (!field.value.trim() || (!online && !dest));
        add.textContent =
          online && !account.name ? tr("登录") : tr("新建工作区");
        tip.textContent = online ? tr("服务器存储") : tr("选择存放位置");
      };
      storage.onchange = validate;

      validate();
      field.oninput = validate;
      form.onsubmit = async (e) => {
        e.preventDefault();
        const name = field.value.trim();
        if (storage.value === "online" && !account.name) {
          dlg.close();
          accountDialog();
          return;
        }
        if (!name || add.disabled) return;
        if (storage.value === "online") {
          add.disabled = true;
          try {
            const value = await requestAccount("space", { name });
            identify(value);
            if (cloud) await chooseOnline(cloud);
          } catch (err: any) {
            tip.textContent = err.message;
            add.disabled = false;
          }
          return;
        }
        if ([tr("本地工作区"), ...Object.values(spaces())].includes(name)) {
          notify(tr("名称已存在"));
          return;
        }
        const key = createId() + ":";
        add.disabled = true;
        try {
          if (dest)
            await migrate(key, name, dest as Parameters<typeof migrate>[2]);
          localStorage.setItem(
            "ink-spaces",
            JSON.stringify({ ...spaces(), [key]: name }),
          );
          await select(key);
        } catch (e: any) {
          tip.textContent = e.message;
          validate();
        }
      };
      dlg.show();
    },
  );
  local.className = "local";
  local.dataset.localName = accountEnabled
    ? cloud?.name || ""
    : spaces()[spaceId] || "";
  accountButton = button($("footer"), Users, tr("登录"), () => accountDialog());
  accountButton.className = "account-button";
  local.before(accountButton);
  if (withData) {
    const folder = await locationFor();
    if (
      folder &&
      (await folder.dir.queryPermission({ mode: "readwrite" })) !== "granted"
    ) {
      document.body.classList.add("folder-offline");
      notify(tr("需要文件夹写入权限"));
    } else if (folder) void saveToFolder();
  }
  document.addEventListener("keydown", (ev) => {
    if (ev.key === "Escape") $("#dropdown").hidden = true;
    if (roomActive && (!account.name || (ev.key === "k" && !onlineSelected)))
      return;
    if ((ev.metaKey || ev.ctrlKey) && !ev.defaultPrevented && !ev.isComposing) {
      if (ev.key === "k") {
        ev.preventDefault();
        search();
      }
      if (ev.key === "n") {
        ev.preventDefault();
        if (onlineSelected && cloud) {
          if (cloud.edit)
            void createOnline().catch((err) => notify(err.message));
          else notify(tr("当前空间没有创建权限"));
        } else create(fresh());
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
  const key = spaceId + "local-room:" + current.documentId;
  const existing = localStorage.getItem(key);
  msg.textContent = tr(
    "仅上传当前文档的副本。持有编辑链接的人无需登录即可编辑。",
  );
  async function invite(id: string) {
    const secret = id;
    const info = await access(id);
    if (!dialog.contains(msg)) return;
    const shareId = info.manage
      ? Object.keys(info.links || {}).find(
          (k) => info.links![k].role === "editor",
        )
      : undefined;
    dialog.replaceChildren(msg);
    msg.textContent = shareId
      ? info.links![shareId].login
        ? tr("此链接需要登录后编辑。")
        : tr("持有此链接的人无需登录即可编辑，请谨慎分享。")
      : tr("管理协作权限");
    if (shareId) {
      const input = document.createElement("input");
      input.readOnly = true;
      input.value = invitation(shareId);
      input.onclick = () => input.select();
      dialog.append(input);
      const login = document.createElement("input"),
        label = document.createElement("label");
      login.type = "checkbox";
      login.checked = !!info.links![shareId].login;
      label.className = "require-login";
      label.append(login, tr("需要登录"));
      dialog.append(label);
      login.onchange = async () => {
        login.disabled = true;
        try {
          await access(
            id,
            "change",
            shareId,
            "editor",
            info.links![shareId].exportable === false ? "0" : "1",
            login.checked,
          );
          await invite(id);
        } catch (e: any) {
          login.checked = !login.checked;
          login.disabled = false;
          notify(e.message);
        }
      };
      button(dialog, null, tr("复制邀请链接"), async () => {
        input.select();
        if (navigator.clipboard)
          await navigator.clipboard.writeText(input.value);
        else if (!document.execCommand("copy"))
          return notify(tr("请手动复制选中的链接"));
        notify(tr("已复制邀请链接"));
      });
    } else
      msg.textContent = tr(
        info.manage
          ? "当前没有可编辑的邀请链接"
          : "已创建，请联系管理者获取邀请链接",
      );
    button(dialog, Users, tr("进入协作"), () => switchView(id));
    if (info.manage)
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
          headers: {
            "Content-Type": "application/octet-stream",
            "X-Space": "local",
          },
          body: new Uint8Array(encodeStateAsUpdate(doc)),
        });
        doc.destroy();
        if (!response.ok) throw Error(tr("创建失败，请检查协作服务或文档大小"));
        const { id } = await response.json();
        localStorage.setItem(spaceId + "joined:" + id, name(source));
        localStorage.setItem(key, id);
        collapsed.delete(tr("协作"));
        draw();
        document
          .querySelector('.recent-room[data-room="' + id + '"]')
          ?.scrollIntoView({ block: "nearest" });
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
async function readyImage(f: File, limit = 3000000) {
  if (limit <= 0) throw Error(tr("协作文档超出图片容量，请压缩或使用图片链接"));
  if (f.size > limit || !imageType.test(f.type)) notify(tr("正在压缩图片"));
  return prepare(f, limit);
}
async function addAsset(doc: SharedDoc, key: string, file: Blob) {
  if (
    !imageType.test(file.type) &&
    !(audioType.test(file.type) && file.size <= 10 * 1024 * 1024)
  )
    throw Error(tr("请使用常见图片格式"));
  const data = new Uint8Array(await file.arrayBuffer());
  if (encodeStateAsUpdate(doc).length + data.length > 15 * 1024 * 1024)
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
  loadingText.textContent = tr("正在加载文档…");
  loading.append(loadingText);
  $("#scroll").classList.add("room-pending");
  $("#scroll").append(loading);
  const t = $(".title textarea") as HTMLTextAreaElement;
  t.disabled = true;
  const key = id;
  let info: Access;
  const early = (window as any).earlyAccess;
  try {
    const response = early?.key === key ? await early.result : null;
    delete (window as any).earlyAccess;
    if (signal.aborted) {
      early?.warm?.socket.close();
      return;
    }
    info = response ? await readAccess(response) : await access(key);
    performance.mark("room-access");
  } catch (err: any) {
    if (signal.aborted) return;
    const loginRequired = err.message === tr("请先登录后查看文档");
    if (accountEnabled && !loginRequired)
      identify(await requestAccount("state").catch(() => ({})));
    if (signal.aborted) return;
    if (accountEnabled) {
      renderGuestGate(err.message, id, loginRequired);
      return;
    }
    loadingText.textContent = err.message;
    loading.classList.add("failed");
    if (!account.name) {
      languageControl($("#top"), true);
      button($("#top"), null, tr("登录"), () => accountDialog());
    }
    button($("#top"), ArrowLeft, tr("返回工作区"), () => switchView(""));
    button($("#top"), Settings2, tr("恢复管理权限"), () => restoreOwner(id));
    return;
  }
  if (signal.aborted) return;
  document.body.classList.toggle(
    "link-reader",
    info.role === "viewer" && !info.manage,
  );
  activeMemberDoc = info.space ? info.id || "" : "";
  localManager = !!info.local && !!info.manage;
  onlineSelected = !!info.space || (!!info.account.name && !localManager);
  identify(info.account, info.space);
  exportable = info.exportable !== false;
  const commenter = info.role === "commenter";
  team.classList.toggle("commenter", commenter);
  const post = commenter
    ? async (item: object) => {
        try {
          const response = await fetch("/collab/comment", {
            method: "POST",
            headers: { "X-Room-Key": key, "Content-Type": "application/json" },
            body: JSON.stringify(item),
            signal,
          });
          if (response.ok) return true;
        } catch {}
        notify(tr("操作失败，请稍后重试"));
        return false;
      }
    : undefined;
  viewer = readonly = info.role === "viewer" || commenter;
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
    name: account.name || localStorage.getItem("ink-name") || tr("访客") + n,
    color: localStorage.getItem("ink-color") || colors[n % colors.length],
  };
  const { provider, doc, extension, destroy } = onlineRoom(
    location.origin.replace(/^http/, "ws") + "/collab",
    key,
    user,
    info.role,
    early?.key === key ? early.warm : undefined,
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
    const isPrivate = !!(info.owner && info.visibility === "personal");
    state.textContent = provider.synced
      ? isPrivate
        ? ""
        : people.length + tr(" 人在线")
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
      loadingText.textContent = tr("正在加载文档…");
    }
  });
  provider.on("sync", (ready: boolean) => {
    if (!ready) return;
    presence();
    if (api || signal.aborted) return;
    performance.mark("room-sync");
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
        const isPrivate = !!(info.owner && info.visibility === "personal");
        const accessMembers = button(
          top,
          isPrivate ? Lock : null,
          tr(isPrivate ? "个人文档（仅自己可见）" : "在线成员"),
          () => teamOpen(!!team.hidden),
          true,
        );
        accessMembers.append(state);
        accessMembers.className = "member-count";
        if (isPrivate) accessMembers.classList.add("personal-only");
        const roomTitle = document.createElement("b");
        roomTitle.className = "room-name";
        roomTitle.textContent = name(current);
        appendHeaderTitle(top, roomTitle);
        const space = document.createElement("span");
        space.className = "spacer";
        top.append(space);
        button(top, Search, tr("搜索正文"), find, true).id = "room-search";
        const starKey = spaceId + "star:joined:" + id;
        const memberDoc = onlineSelected
          ? cloud?.docs.find((d) => d.id === activeMemberDoc)
          : undefined;
        const starred = memberDoc
          ? !!memberDoc.favorite
          : !!localStorage.getItem(starKey);
        const toggleStar = async () => {
          if (memberDoc && cloud) {
            await organize(cloud, "favorite", {
              doc: memberDoc.id,
              enabled: !starred,
            });
            topbar();
            return;
          }
          if (starred) localStorage.removeItem(starKey);
          else localStorage.setItem(starKey, "1");
          topbar();
          draw();
          notify(starred ? tr("已取消收藏") : tr("已置顶到本机协作文档"));
        };
        const star = button(
          top,
          Star,
          starred ? tr("取消收藏") : tr("添加收藏"),
          toggleStar,
          true,
        );
        star.classList.add("room-star");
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
            if (!readonly || commenter) compose.focus({ preventScroll: true });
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
          info.manage ? tr("管理权限") : roles[info.role],
          async () => {
            if (info.manage) manage(key, await access(key));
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
        roomTools!.more = () => [
          [Search, tr("搜索正文"), find],
          [
            Star,
            starred ? tr("取消收藏") : tr("添加收藏"),
            toggleStar,
          ],
          [
            Users,
            info.manage
              ? tr("管理权限")
              : tr("当前权限 · ") + roles[info.role],
            async () => {
              if (info.manage) manage(key, await access(key));
              else notify(tr("当前权限 · ") + roles[info.role]);
            },
          ],
          ...(info.manage
            ? []
            : [
                [
                  Settings2,
                  tr("恢复管理权限"),
                  () => restoreOwner(id),
                ],
              ]),
        ];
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
        await saveToFolder();
        docs.unshift(copy);
        draw();
        notify(tr("已保存至本地工作区"));
      },
    };
    api = createEditor($("#edit"), {
      collaboration: extension,
      readOnly: viewer,
      toolbar: pinned,
      plugins: [collectionEmbedPlugin],
      uploadImage: async (f) =>
        upload(
          await readyImage(
            f,
            Math.min(
              3000000,
              15 * 1024 * 1024 - encodeStateAsUpdate(doc).length,
            ),
          ),
        ),
      uploadAudio: async (file) => {
        if (!audioType.test(file.type) || file.size > 10 * 1024 * 1024)
          throw Error(tr("请选择 10 MB 以内的音频文件"));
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
    if (bar) {
      $("#dock").append(bar);
      requestAnimationFrame(syncDockOverflow);
    }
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
      const sel = window.getSelection();
      const target = sel?.anchorNode;
      const el = target instanceof Element ? target : target?.parentElement;
      const selected =
        commenter && el?.closest<HTMLElement>("#edit .bn-block[data-id]");
      if (selected) {
        anchor = selected.dataset.id!;
        quote = sel?.toString().trim().slice(0, 72) || excerpt(anchor);
        targetHint.textContent = tr("引用 · ") + quote;
        return;
      }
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
      () => readonly && !commenter,
      notify,
      signal,
      post,
    );
    const dropdown = $("#dropdown");
    function selectionMenu(ev: MouseEvent, tableActions?: HTMLElement) {
      if (
        !tableActions &&
        (ev.defaultPrevented || (ev.target as Element).closest("td, th"))
      )
        return;
      if (readonly && !commenter) return;
      const selection = window.getSelection();
      if (!selection?.rangeCount || selection.isCollapsed) return;
      const range = selection.getRangeAt(0).cloneRange();
      if (!editor.contains(range.commonAncestorContainer)) return;
      const point = range.startContainer;
      const block = (
        point instanceof Element ? point : point.parentElement
      )?.closest<HTMLElement>(".bn-block")?.dataset.id;
      const text = commenter
        ? selection.toString()
        : api.editor.getSelectedText();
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
            if (readonly && !commenter) return;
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
    form.onsubmit = async (e) => {
      e.preventDefault();
      if (!compose.value.trim() || (readonly && !commenter) || compose.disabled)
        return;
      if (post) {
        compose.disabled = true;
        const ok = await post({
          body: compose.value.trim(),
          name: user.name,
          thread: parent,
          block: anchor,
          quote,
        });
        compose.disabled = false;
        if (ok) {
          compose.value = "";
          reply("");
          selectTarget();
        }
        return;
      }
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
        if (!resolved && (!readonly || commenter))
          button(card, null, tr("回复"), () => reply(key)).className = "answer";
        if (!readonly)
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
    window.addEventListener(
      "ink-language",
      () => {
        presence();
        discussion();
      },
      { signal },
    );
    discussion();
    topbar();
    const title = doc.getText("title");
    const render = () => {
      if (t.value !== title.toString()) t.value = title.toString();
      current.title = t.value;
      const cloudItem =
        cloud?.docs.find((d) => d.id === info.id) ||
        account.external?.find((d) => d.id === id);
      if (cloudItem) cloudItem.title = name(current);
      for (const row of document.querySelectorAll<HTMLButtonElement>(
        ".recent-room.selected button:first-child",
      )) {
        row.title = row.ariaLabel = name(current);
        const label = row.querySelector(".doc-icon + span, span:not(.doc-icon)");
        if (label) label.textContent = name(current);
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

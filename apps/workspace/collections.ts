import { tr } from "../../packages/i18n";
import "./collections.css";

/* Collections are a view over ordinary documents.  Keeping the UI in its own
   module lets the editor remain the single place where a document is changed,
   while typed properties live in accounts.json next to the space. */
export type FieldType =
  | "text" | "number" | "date" | "select" | "multi"
  | "checkbox" | "rating" | "url" | "person";
export type FieldOption = { id: string; label: string; color: string };
export type CollectionField = {
  id: string; title: string; type: FieldType; role?: string;
  options?: FieldOption[]; max?: number;
};
export type CollectionViewType =
  | "table" | "calendar" | "diary" | "board" | "gallery" | "timeline";
export type CollectionFilter = { field: string; op: string; value: any };
export type CollectionView = {
  id: string; name: string; type: CollectionViewType;
  visibleFields?: string[];
  filters: CollectionFilter[];
  sorts: { field: string; dir: "asc" | "desc" }[];
  groupBy?: string; dateField?: string; coverField?: string;
};
export type CollectionItem = {
  doc: string; values: Record<string, any>; createdBy?: string;
  createdAt?: number; updatedAt?: number;
};
export type Collection = {
  id: string; space: string; zone: "personal" | "collab";
  createdBy: string; title: string; emoji: string;
  template: "blank" | "diary"; fields: CollectionField[];
  views: CollectionView[]; defaultViewId: string; items: CollectionItem[];
  canEdit?: boolean; canManage?: boolean;
};
export type CollectionSpace = {
  id: string; name: string; edit: boolean; manage: boolean; owner: boolean;
  currentUserId?: string;
  collections?: Collection[];
  people?: { id: string; name: string; edit?: boolean; manage?: boolean }[];
  docs: { id: string; title: string; emoji?: string; zone: string; mine?: boolean; [key: string]: any }[];
};
export type CollectionsDialog = HTMLElement & { show(): void; close(): void };
export type BlankDocInit = { title?: string; emoji?: string };
export type CollectionsDeps = {
  getSpace: () => CollectionSpace | undefined;
  dialog: (title: string) => CollectionsDialog;
  notify: (message: string) => void;
  ask: (title: string, message: string, action: string) => Promise<boolean>;
  menu: (anchor: HTMLElement, items: any[][]) => void;
  organize: (space: any, action: string, fields: object) => Promise<any>;
  createBlankDoc: (zone: "personal" | "collab", init?: BlankDocInit) => Promise<string>;
  openDocument: (id: string) => Promise<any>;
  openCollection: (id: string) => Promise<any>;
  refreshSidebar: () => void;
};

const VIEW_ICONS: Record<CollectionViewType, string> = {
  table: "▦", calendar: "▣", diary: "✎", board: "▥", gallery: "▧", timeline: "☷",
};
const VIEW_NAMES: Record<CollectionViewType, string> = {
  table: "表格", calendar: "日历", diary: "日记", board: "看板", gallery: "画廊", timeline: "时间线",
};
const TYPE_NAMES: Record<FieldType, string> = {
  text: "文本", number: "数字", date: "日期", select: "单选", multi: "多选",
  checkbox: "复选框", rating: "评分", url: "网址", person: "人员",
};
const TYPE_ICONS: Record<FieldType, string> = {
  text: "Aa", number: "#", date: "◫", select: "◉", multi: "☷",
  checkbox: "☑", rating: "★", url: "↗", person: "◎",
};
const PALETTE = ["gray", "blue", "green", "yellow", "orange", "red", "purple", "pink"];
const COLOR_NAMES: Record<string, string> = {
  gray: "灰", blue: "蓝", green: "绿", yellow: "黄",
  orange: "橙", red: "红", purple: "紫", pink: "粉",
};
const uid = (prefix = "f") =>
  prefix + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
  const dateText = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  const today = () => dateText(new Date());
  const diaryTitleFor = (day: string) => {
    const d = new Date(day + "T12:00:00");
    return Number.isNaN(d.getTime()) ? `${day} · 日记` : `${d.getFullYear()}年${d.getMonth() + 1}月${d.getDate()}日 · 日记`;
  };
const optionColor = (color: string) =>
  ({ gray: "#64748b", blue: "#2563eb", green: "#15803d", yellow: "#a16207", orange: "#c2410c", red: "#b91c1c", purple: "#7e22ce", pink: "#be185d" })[color] || "#64748b";

function node<K extends keyof HTMLElementTagNameMap>(tag: K, cls = "", text = "") {
  const el = document.createElement(tag);
  if (cls) el.className = cls;
  if (text) el.textContent = text;
  return el;
}

export function createCollectionsUI(deps: CollectionsDeps) {
  let activeId = "";
  let lastOpened = "";
  let calendarMonth = new Date();
  let diaryDate = today();
  let diaryMonth = new Date();
  const viewChoice = new Map<string, string>();
  const embeddedViews = new Map<HTMLElement, {
    host: HTMLElement;
    collectionId: string;
    viewId: string;
    chosen?: string;
    onViewChange?: (viewId: string) => void;
  }>();
  let transientSearch = "";

  const getSpace = () => deps.getSpace();
  const find = (id: string) => getSpace()?.collections?.find(c => c.id === id);
  const editable = (c: Collection) => !!c.canEdit;
  const isOwner = (c: Collection) => !!c.canManage;
  const refresh = async (c: Collection) => {
    if (activeId === c.id) render();
    for (const entry of embeddedViews.values())
      if (entry.collectionId === c.id && entry.host.isConnected) renderEmbed(entry);
  };
  const fail = (err: unknown) => deps.notify(err instanceof Error ? err.message : String(err));
  const run = (fn: () => any) => (event?: Event) => {
    event?.stopPropagation();
    Promise.resolve().then(fn).catch(fail);
  };
  function btn(parent: HTMLElement, label: string, glyph: string, fn: () => any, cls = "") {
    const b = node("button", cls);
    b.type = "button";
    b.title = b.ariaLabel = tr(label);
    if (glyph) {
      const icon = node("span", "col-glyph", glyph);
      icon.setAttribute("aria-hidden", "true");
      b.append(icon);
    }
    if (label && !cls.includes("icon-only")) b.append(node("span", "", tr(label)));
    b.onclick = run(fn);
    parent.append(b);
    return b;
  }
  function act(c: Collection, op: string, extra: object = {}) {
    const s = getSpace();
    if (!s) throw Error(tr("空间不存在"));
    return deps.organize(s, "collection", { id: c.id, op, ...extra });
  }
  const activeCollection = () => find(activeId);
  const fieldsFor = (c: Collection) => c.fields;
  const primaryDate = (c: Collection) => c.fields.find(f => f.role === "diaryDate") || c.fields.find(f => f.role === "primaryDate") || c.fields.find(f => f.type === "date");
  function viewFor(c: Collection): CollectionView {
    const chosen = viewChoice.get(c.id);
    return c.views.find(v => v.id === chosen) || c.views.find(v => v.id === c.defaultViewId) || c.views[0];
  }
  const docFor = (doc: string) => getSpace()?.docs.find(d => d.id === doc);
  const labelOf = (doc: string) => docFor(doc)?.title || tr("无标题");
  const emojiOf = (doc: string) => docFor(doc)?.emoji || "📄";

  function hide(refreshNav = false) {
    if (!activeId) return;
    activeId = "";
    document.body.classList.remove("collection-open");
    const page = document.getElementById("collection-page");
    if (page) page.hidden = true;
    if (refreshNav) deps.refreshSidebar();
  }
  function show(id: string) {
    const c = find(id);
    if (!c) return hide(true);
    activeId = id;
    if (!viewFor(c)) viewChoice.delete(id);
    if (lastOpened !== id) {
      calendarMonth = new Date();
      diaryDate = today();
      diaryMonth = new Date();
      transientSearch = "";
      lastOpened = id;
    }
    document.body.classList.add("collection-open");
    let page = document.getElementById("collection-page");
    if (!page) {
      page = node("div");
      page.id = "collection-page";
      document.getElementById("reading")?.append(page);
    }
    page.hidden = false;
    deps.refreshSidebar();
    renderFullOnly();
  }
  const renderFullOnly = () => render();

  function sidebar(parent: HTMLElement, space: CollectionSpace, zone: "personal" | "collab") {
    for (const c of (space.collections || []).filter(c => c.zone === zone)) {
      const row = node("div", "recent-room collection-row" + (c.id === activeId ? " selected" : ""));
      row.dataset.collection = c.id;
      const link = node("button");
      link.type = "button";
      link.title = link.ariaLabel = c.title;
      link.append(node("span", "doc-icon", c.emoji || (c.template === "diary" ? "📔" : "📚")));
      link.append(node("span", "", c.title));
      link.onclick = run(() => deps.openCollection(c.id));
      row.append(link);
      const more = btn(row, "集合操作", "⋯", () => collectionMenu(more, c), "icon-only collection-more");
      parent.append(row);
    }
  }
  function collectionMenu(anchor: HTMLElement, c: Collection) {
    const s = getSpace();
    if (!s) return;
    const items: any[][] = [["✎", tr("重命名集合"), () => renameDialog(c)]];
    if (isOwner(c)) items.push(["⚙", tr("管理属性"), () => fieldsDialog(c)]);
    items.push(["＋", tr("添加已有文档"), () => attachDialog(c)]);
    if (isOwner(c)) items.push(["🗑", tr("删除集合"), () => deleteDialog(c)]);
    deps.menu(anchor, items);
  }

  function formLabel(text: string, control: HTMLElement, hint = "") {
    const label = node("label", "col-form-row");
    label.append(node("span", "col-form-label", tr(text)), control);
    if (hint) label.append(node("small", "", tr(hint)));
    return label;
  }
  function textInput(value = "", placeholder = "") {
    const input = node("input", "ink-field");
    input.type = "text";
    input.value = value;
    input.placeholder = tr(placeholder);
    return input;
  }
  function selectInput<T extends string>(entries: [T, string][], value: T) {
    const select = node("select", "ink-field");
    for (const [key, label] of entries) {
      const option = node("option", "", tr(label));
      option.value = key;
      option.selected = key === value;
      select.append(option);
    }
    return select;
  }
  function closeOnSubmit(dlg: CollectionsDialog, submit: () => Promise<void>) {
    let busy = false;
    dlg.onsubmit = async (event) => {
      event.preventDefault();
      if (busy) return;
      busy = true;
      try { await submit(); dlg.close(); } catch (err) { fail(err); } finally { busy = false; }
    };
    dlg.querySelectorAll<HTMLButtonElement>("[data-close]").forEach(b => (b.onclick = () => dlg.close()));
  }
  function dialogChrome(dlg: CollectionsDialog, title: string, subtitle = "") {
    dlg.classList.add("collection-modal");
    if (subtitle) dlg.append(node("p", "col-dialog-hint", tr(subtitle)));
  }
  function createDialog(space: CollectionSpace, zone: "personal" | "collab", template: "blank" | "diary") {
    const dlg = deps.dialog(tr(template === "diary" ? "新建日记" : "新建集合"));
    dialogChrome(dlg, template === "diary" ? "新建日记" : "新建集合",
      zone === "personal" ? "创建在个人区，仅自己可见。" : "创建在协作区，空间成员都能查看。");
    const form = node("form", "collection-form");
    dlg.append(form);
    const input = textInput(template === "diary" ? (zone === "personal" ? "我的日记" : "协作日记") : "", template === "diary" ? "例如：我的日记" : "例如：项目进度、读书清单");
    input.maxLength = 80;
    form.append(formLabel("名称", input));
    const submit = node("button", "primary", tr("创建"));
    submit.type = "submit";
    form.append(submit);
    closeOnSubmit(dlg, async () => {
      const title = input.value.trim();
      if (!title) throw Error(tr("请填写集合名称"));
      const result = await deps.organize(space, "collection", { op: "create", zone, title, template });
      const id = result.createdCollection;
      if (!id) throw Error(tr("创建集合失败"));
      await deps.openCollection(id);
    });
    dlg.show();
    input.focus();
  }
  function renameDialog(c: Collection) {
    const dlg = deps.dialog(tr("重命名集合"));
    dialogChrome(dlg, "重命名集合");
    const form = node("form", "collection-form");
    dlg.append(form);
    const title = textInput(c.title);
    title.maxLength = 80;
    const emoji = textInput(c.emoji || "📚", "图标");
    emoji.maxLength = 8;
    emoji.classList.add("col-emoji-input");
    const line = node("div", "col-inline-fields");
    line.append(formLabel("名称", title), formLabel("图标", emoji));
    form.append(line);
    const submit = node("button", "primary", tr("保存"));
    submit.type = "submit";
    form.append(submit);
    closeOnSubmit(dlg, async () => {
      const value = title.value.trim();
      if (!value) throw Error(tr("请填写集合名称"));
      await act(c, "title", { title: value, emoji: emoji.value.trim() || c.emoji });
      refresh(c);
    });
    dlg.show(); title.focus();
  }
  async function deleteDialog(c: Collection) {
    const count = c.items.length;
    const dlg = deps.dialog(tr("删除集合"));
    dialogChrome(dlg, "删除集合", `「${c.title}」中有 ${count} 篇文档。请选择删除方式。`);
    const actions = node("div", "col-delete-choices");
    dlg.append(actions);
    let busy = false;
    const choose = async (mode: "keep" | "purge") => {
      if (busy) return;
      if (mode === "purge") {
        const ok = await deps.ask(tr("永久删除全部文档？"), tr("集合中的文档会一并永久删除，无法恢复。"), tr("永久删除"));
        if (!ok) return;
      }
      busy = true;
      const s = getSpace();
      try {
        await deps.organize(s, "collection", { id: c.id, op: "delete", mode });
        hide(true);
        deps.notify(tr(mode === "purge" ? "集合及其中的文档已永久删除" : "已删除集合，文档已保留在原来的区域"));
        dlg.close();
      } catch (err) { fail(err); } finally { busy = false; }
    };
    btn(actions, "仅删除集合", "📚", () => choose("keep"), "col-delete-keep");
    actions.querySelector("button")?.append(node("small", "", tr(count ? `保留 ${count} 篇文档，回到${c.zone === "personal" ? "个人" : "协作"}区` : "集合中没有文档")));
    btn(actions, "同时永久删除文档", "🗑", () => choose("purge"), "col-delete-purge danger");
    actions.querySelector("button:last-child")?.append(node("small", "", tr(count ? `连同 ${count} 篇文档永久删除，无法恢复` : "集合中没有文档")));
    btn(dlg, "取消", "", () => dlg.close(), "col-dialog-cancel");
    dlg.show();
  }

  function attachDialog(c: Collection) {
    const dlg = deps.dialog(tr("添加已有文档"));
    dialogChrome(dlg, "添加已有文档", "将同一区域中已有的文档加入集合；文档本身仍保留在原来的区域。");
    const s = getSpace();
    if (!s) return;
    const used = new Set((s.collections || []).flatMap(col => col.items.map(i => i.doc)));
    const choices = s.docs.filter(d => d.zone === c.zone && !used.has(d.id) && (c.zone === "collab" || d.mine !== false));
    const list = node("div", "col-attach-list");
    dlg.append(list);
    if (!choices.length) list.append(node("p", "col-empty-inline", tr("没有可添加的文档。请先在对应区域新建文档。")));
    for (const d of choices) {
      const row = node("button", "col-attach-row");
      row.type = "button";
      row.append(node("span", "doc-icon", d.emoji || "📄"), node("span", "", d.title || tr("无标题")));
      row.onclick = run(async () => {
        await act(c, "add", { doc: d.id });
        deps.notify(tr("已加入集合"));
        dlg.close();
        refresh(c);
      });
      list.append(row);
    }
    btn(dlg, "取消", "", () => dlg.close(), "col-dialog-cancel");
    dlg.show();
  }

  function fieldsDialog(c: Collection) {
    if (!isOwner(c)) return deps.notify(tr("只有集合创建者或空间管理者可以修改属性"));
    const dlg = deps.dialog(tr("管理属性"));
    dlg.classList.add("collection-wide");
    dialogChrome(dlg, "管理属性", c.template === "diary" ? "日记日期是必填的唯一日期属性；可以修改名称或添加其他属性。" : "属性会应用到集合中的所有条目。删除属性会移除该列的值。");
    const body = node("div", "col-field-editor");
    dlg.append(body);
    let draft: any[] = c.fields.map(f => ({ ...f, options: f.options?.map(o => ({ ...o })) }));
    function drawFields() {
      body.replaceChildren();
      draft.forEach((f, index) => {
        const row = node("div", "col-field-row");
        const icon = node("span", "col-field-type", TYPE_ICONS[f.type as FieldType] || "Aa");
        const title = textInput(f.title, "属性名称");
        title.maxLength = 60;
        title.oninput = () => (f.title = title.value);
        const fixed = !!f.role;
        let type: HTMLSelectElement;
        if (fixed) {
          type = selectInput([["date", "日期 · 固定"]], "date");
          type.disabled = true;
        } else {
          type = selectInput((Object.keys(TYPE_NAMES) as FieldType[]).map(t => [t, TYPE_NAMES[t]]), f.type);
          type.onchange = () => {
            f.type = type.value;
            if ((f.type === "select" || f.type === "multi") && !f.options?.length) f.options = [{ id: uid("o"), label: "选项 1", color: PALETTE[(draft.indexOf(f) + 1) % PALETTE.length] }];
            if (f.type === "rating" && !f.max) f.max = 5;
            drawFields();
          };
        }
        const up = btn(row, "上移", "↑", () => { if (index) { [draft[index - 1], draft[index]] = [draft[index], draft[index - 1]]; drawFields(); } }, "icon-only");
        up.disabled = index === 0;
        const down = btn(row, "下移", "↓", () => { if (index < draft.length - 1) { [draft[index + 1], draft[index]] = [draft[index], draft[index + 1]]; drawFields(); } }, "icon-only");
        down.disabled = index === draft.length - 1;
        const remove = btn(row, "删除属性", "×", () => { draft.splice(index, 1); drawFields(); }, "icon-only danger");
        remove.disabled = fixed;
        row.append(icon, title, type, up, down, remove);
        body.append(row);
        if (f.type === "select" || f.type === "multi") {
          const opts = node("div", "col-option-editor");
          f.options?.forEach((o: FieldOption, oi: number) => {
            const wrap = node("div", "col-option-line");
            const color = selectInput(PALETTE.map((p): [string, string] => [p, COLOR_NAMES[p]]), o.color || "gray");
            color.classList.add("col-color-select");
            color.onchange = () => (o.color = color.value);
            const label = textInput(o.label, "选项名称");
            label.maxLength = 60;
            label.oninput = () => (o.label = label.value);
            const del = btn(wrap, "删除选项", "×", () => { f.options.splice(oi, 1); drawFields(); }, "icon-only danger");
            del.disabled = (f.options?.length || 0) <= 1;
            wrap.append(color, label, del);
            opts.append(wrap);
          });
          const addOpt = btn(opts, "添加选项", "＋", () => {
            f.options ||= [];
            f.options.push({ id: uid("o"), label: `选项 ${f.options.length + 1}`, color: PALETTE[(f.options.length + 1) % PALETTE.length] });
            drawFields();
          }, "col-subtle");
          body.append(opts);
        } else if (f.type === "rating") {
          const line = node("div", "col-option-editor");
          const maxLabel = node("label", "col-form-inline", tr("满分"));
          const max = node("input", "ink-field col-max-input");
          max.type = "number"; max.min = "1"; max.max = "10"; max.value = String(f.max || 5);
          max.oninput = () => (f.max = Math.max(1, Math.min(10, Number(max.value) || 5)));
          maxLabel.append(max, node("span", "", tr("星（1–10）")));
          line.append(maxLabel);
          body.append(line);
        }
      });
      btn(body, "添加属性", "＋", () => {
        draft.push({ id: uid("f"), title: "新属性", type: "text" });
        drawFields();
        body.lastElementChild?.previousElementSibling?.scrollIntoView({ block: "nearest" });
      }, "col-add-field");
    }
    drawFields();
    const foot = node("div", "col-dialog-actions");
    dlg.append(foot);
    btn(foot, "取消", "", () => dlg.close(), "col-dialog-cancel");
    btn(foot, "保存属性", "", run(async () => {
      const fields = draft.map((f, i) => ({
        id: f.id, title: f.title.trim() || tr("未命名属性"), type: f.type,
        ...(f.options ? { options: f.options.map((o: FieldOption) => ({ ...o, label: o.label.trim() || tr("选项") })) } : {}),
        ...(f.type === "rating" ? { max: Math.max(1, Math.min(10, Number(f.max) || 5)) } : {}),
        ...(f.role ? { role: f.role } : {}),
        ...(f.role === "primaryDate" ? { primary: true } : {}),
      }));
      if (!fields.length) throw Error(tr("集合至少需要一个属性"));
      await act(c, "fields", { fields });
      dlg.close(); refresh(c); deps.refreshSidebar();
    }), "primary");
    dlg.show();
  }

  async function saveViews(c: Collection, views: CollectionView[], defaultViewId = c.defaultViewId || views[0]?.id) {
    if (!views.length) throw Error(tr("集合至少需要一个视图"));
    await act(c, "views", { views, defaultViewId: views.some(v => v.id === defaultViewId) ? defaultViewId : views[0].id });
  }
  function addView(c: Collection) {
    const type: CollectionViewType = "table";
    const used = new Set(c.views.map(v => v.name));
    let name = tr(VIEW_NAMES[type]); let i = 2;
    while (used.has(name)) name = tr(VIEW_NAMES[type]) + " " + i++;
    const view: CollectionView = { id: uid("v"), name, type, filters: [], sorts: [] };
    if (c.template === "diary") {
      view.type = "table";
      view.name = "日记列表";
    }
    saveViews(c, [...c.views, view]).then(() => {
      const latest = find(c.id);
      if (!latest) return;
      viewChoice.set(c.id, latest.views[latest.views.length - 1].id);
      refresh(c);
    }).catch(fail);
  }
  function addViewMenu(anchor: HTMLElement, c: Collection) {
    const items = (Object.keys(VIEW_NAMES) as CollectionViewType[])
      .filter(t => !(c.template === "diary" && t === "diary"))
      .map(t => [VIEW_ICONS[t], tr("添加" + VIEW_NAMES[t]) + "视图", async () => {
        const views = [...c.views, { id: uid("v"), name: tr(VIEW_NAMES[t]), type: t, filters: [], sorts: [] } as CollectionView];
        const result = await saveViews(c, [ ...views.slice(0, -1), { ...views[views.length - 1], name: (c.views.some(v => v.name === tr(VIEW_NAMES[t])) ? tr(VIEW_NAMES[t]) + " " + (c.views.length + 1) : tr(VIEW_NAMES[t])) }]);
        const latest = find(c.id);
        const added = latest?.views[latest.views.length - 1];
        if (added) viewChoice.set(c.id, added.id);
        refresh(c);
      }]);
    deps.menu(anchor, items);
  }
  function operators(field?: CollectionField): [string, string][] {
    if (!field) return [["contains", "包含"]];
    if (["number", "rating"].includes(field.type)) return [["is", "等于"], ["gt", "大于"], ["lt", "小于"], ["empty", "为空"], ["not_empty", "不为空"]];
    if (field.type === "date") return [["is", "是"], ["before", "早于"], ["after", "晚于"], ["empty", "为空"], ["not_empty", "不为空"]];
    if (["select", "person", "checkbox"].includes(field.type)) return [["is", "是"], ["is_not", "不是"], ["empty", "为空"], ["not_empty", "不为空"]];
    if (field.type === "multi") return [["contains", "包含"], ["is_not", "不包含"], ["empty", "为空"], ["not_empty", "不为空"]];
    return [["contains", "包含"], ["is", "等于"], ["is_not", "不等于"], ["empty", "为空"], ["not_empty", "不为空"]];
  }
  function filterValueInput(field: CollectionField | undefined, value: any, update: (v: string) => void) {
    if (!field) return textInput(String(value ?? ""), "值");
    if (field.type === "select" || field.type === "person") {
      const entries: [string, string][] = field.type === "select"
        ? (field.options || []).map(o => [o.id, o.label])
        : (getSpace()?.people || []).map(p => [p.id, p.name]);
      const select = selectInput(entries, String(value ?? ""));
      select.onchange = () => update(select.value);
      return select;
    }
    if (field.type === "checkbox") {
      const select = selectInput([["true", "已勾选"], ["false", "未勾选"]], String(value ?? "true"));
      select.onchange = () => update(select.value);
      return select;
    }
    const input = textInput(String(value ?? ""), field.type === "date" ? "YYYY-MM-DD" : field.type === "url" ? "https://…" : "筛选值");
    if (field.type === "date") input.type = "date";
    if (field.type === "number" || field.type === "rating") input.type = "number";
    input.oninput = () => update(input.value);
    return input;
  }
  function viewDialog(c: Collection, current: CollectionView) {
    const dlg = deps.dialog(tr("设置视图"));
    dlg.classList.add("collection-wide");
    dialogChrome(dlg, "设置视图", "选择显示属性、筛选条件、排序和分组依据。设置会保存到当前视图。");
    const draft: CollectionView = JSON.parse(JSON.stringify(current));
    draft.filters ||= []; draft.sorts ||= [];
    const form = node("form", "collection-form col-view-form");
    dlg.append(form);
    const name = textInput(draft.name, "视图名称"); name.maxLength = 60;
    name.oninput = () => (draft.name = name.value);
    form.append(formLabel("视图名称", name));

    if (current.type === "board") {
      const choices = c.fields.filter(f => f.type === "select" || f.type === "person").map((f): [string, string] => [f.id, f.title]);
      if (!choices.length) {
        form.append(node("p", "col-dialog-hint", tr("看板需要一个单选或人员属性用于分组，请先在「管理属性」中添加。")));
      } else {
        if (!choices.some(x => x[0] === draft.groupBy)) draft.groupBy = choices[0][0];
        const group = selectInput(choices, draft.groupBy!);
        group.onchange = () => (draft.groupBy = group.value);
        form.append(formLabel("分组依据", group));
      }
    }
    if (["calendar", "diary", "timeline"].includes(current.type)) {
      const choices = c.fields.filter(f => f.type === "date").map((f): [string, string] => [f.id, f.title]);
      if (!choices.length) form.append(node("p", "col-dialog-hint", tr("此视图需要一个日期属性，请先在「管理属性」中添加。")));
      else {
        const fallback = primaryDate(c);
        if (!choices.some(x => x[0] === draft.dateField)) draft.dateField = fallback?.id || choices[0][0];
        const date = selectInput(choices, draft.dateField!);
        date.onchange = () => (draft.dateField = date.value);
        form.append(formLabel("日期依据", date));
      }
    }
    if (current.type === "diary") {
      const save = node("button", "primary", tr("保存设置"));
      save.type = "submit"; form.append(save);
      closeOnSubmit(dlg, async () => {
        await saveViews(c, c.views.map(v => v.id === current.id ? draft : v), c.defaultViewId);
        refresh(c);
      });
      dlg.show(); name.focus(); return;
    }
    if (current.type !== "gallery") {
      const visible = node("div", "col-check-grid");
      c.fields.forEach(f => {
        const label = node("label", "col-check");
        const check = node("input");
        check.type = "checkbox";
        check.checked = !draft.visibleFields || draft.visibleFields.includes(f.id);
        check.onchange = () => {
          const all = c.fields.map(x => x.id);
          const selected = new Set(draft.visibleFields || all);
          if (check.checked) selected.add(f.id); else selected.delete(f.id);
          draft.visibleFields = all.filter(id => selected.has(id));
        };
        label.append(check, node("span", "", f.title));
        visible.append(label);
      });
      form.append(node("div", "col-section-title", tr("显示的属性")), visible);
    }
    if (["table", "board", "gallery", "timeline"].includes(current.type)) {
      const section = node("div", "col-config-section");
      const head = node("div", "col-config-head");
      head.append(node("strong", "", tr("筛选条件")));
      btn(head, "添加条件", "＋", () => {
        if (!c.fields.length) return;
        draft.filters.push({ field: c.fields[0].id, op: operators(c.fields[0])[0][0], value: "" });
        drawConfig();
      }, "col-subtle");
      const list = node("div", "col-config-list");
      draft.filters.forEach((filter, index) => {
        const row = node("div", "col-config-row");
        const field = c.fields.find(f => f.id === filter.field) || c.fields[0];
        filter.field = field.id;
        const fieldSelect = selectInput(c.fields.map((f): [string, string] => [f.id, f.title]), filter.field);
        fieldSelect.onchange = () => {
          filter.field = fieldSelect.value;
          const next = c.fields.find(f => f.id === filter.field)!;
          filter.op = operators(next)[0][0]; filter.value = ""; drawConfig();
        };
        const ops = operators(field);
        if (!ops.some(o => o[0] === filter.op)) filter.op = ops[0][0];
        const opSelect = selectInput(ops, filter.op);
        opSelect.onchange = () => { filter.op = opSelect.value; drawConfig(); };
        row.append(fieldSelect, opSelect);
        if (!["empty", "not_empty"].includes(filter.op)) row.append(filterValueInput(field, filter.value, v => (filter.value = v)));
        btn(row, "删除条件", "×", () => { draft.filters.splice(index, 1); drawConfig(); }, "icon-only danger");
        list.append(row);
      });
      if (!draft.filters.length) list.append(node("small", "col-muted", tr("显示全部条目")));
      section.append(head, list);
      form.append(section);
    }
    if (!["calendar", "diary", "board"].includes(current.type)) {
      const section = node("div", "col-config-section");
      const head = node("div", "col-config-head");
      head.append(node("strong", "", tr("排序")));
      btn(head, "添加排序", "＋", () => {
        if (!c.fields.length) return;
        draft.sorts.push({ field: c.fields[0].id, dir: "asc" });
        drawConfig();
      }, "col-subtle");
      const list = node("div", "col-config-list");
      draft.sorts.forEach((sortRule, index) => {
        const row = node("div", "col-config-row");
        if (!c.fields.some(f => f.id === sortRule.field)) sortRule.field = c.fields[0].id;
        const fieldSelect = selectInput(c.fields.map((f): [string, string] => [f.id, f.title]), sortRule.field);
        fieldSelect.onchange = () => (sortRule.field = fieldSelect.value);
        const dir = selectInput([["asc", "升序"], ["desc", "降序"]], sortRule.dir);
        dir.onchange = () => (sortRule.dir = dir.value as "asc" | "desc");
        row.append(fieldSelect, dir);
        btn(row, "删除排序", "×", () => { draft.sorts.splice(index, 1); drawConfig(); }, "icon-only danger");
        list.append(row);
      });
      if (!draft.sorts.length) list.append(node("small", "col-muted", tr("默认按添加时间排列")));
      section.append(head, list);
      form.append(section);
    }
    const foot = node("div", "col-dialog-actions");
    const save = node("button", "primary", tr("保存设置")); save.type = "submit";
    foot.append(save); form.append(foot);
    function drawConfig() {
      // Reopen with a snapshot of the edited draft so dynamic condition rows
      // retain their values without binding every control to mutable closures.
      dlg.close();
      viewDialog(c, { ...current, ...JSON.parse(JSON.stringify(draft)) });
    }
    closeOnSubmit(dlg, async () => {
      await saveViews(c, c.views.map(v => v.id === current.id ? draft : v), c.defaultViewId);
      refresh(c);
    });
    dlg.show(); name.focus();
  }
  function matches(field: CollectionField, raw: any, filter: CollectionFilter): boolean {
    const op = filter.op;
    const value = filter.value;
    const empty = raw === undefined || raw === null || raw === "" || (Array.isArray(raw) && !raw.length);
    if (op === "empty") return empty;
    if (op === "not_empty") return !empty;
    if (empty) return false;
    if (field.type === "multi") {
      const has = Array.isArray(raw) && raw.includes(value);
      return op === "is_not" ? !has : has;
    }
    if (["number", "rating"].includes(field.type)) {
      const a = Number(raw), b = Number(value);
      return op === "gt" ? a > b : op === "lt" ? a < b : a === b;
    }
    if (field.type === "date") {
      return op === "before" ? String(raw) < String(value) : op === "after" ? String(raw) > String(value) : String(raw) === String(value);
    }
    if (field.type === "checkbox") {
      const a = !!raw, b = value === true || value === "true";
      return op === "is_not" ? a !== b : a === b;
    }
    if (field.type === "text" || field.type === "url") {
      const a = String(raw).toLocaleLowerCase(), b = String(value ?? "").toLocaleLowerCase();
      return op === "contains" ? a.includes(b) : op === "is" ? a === b : a !== b;
    }
    return op === "is_not" ? raw !== value : raw === value;
  }
  function compareValue(field: CollectionField, raw: any): any {
    if (raw === undefined || raw === null || raw === "") return null;
    if (["number", "rating"].includes(field.type)) return Number(raw);
    if (field.type === "checkbox") return raw ? 1 : 0;
    if (field.type === "select") return field.options?.find(o => o.id === raw)?.label || "";
    if (field.type === "person") return getSpace()?.people?.find(p => p.id === raw)?.name || "";
    if (field.type === "multi") return raw.map((id: string) => field.options?.find(o => o.id === id)?.label || "").join("、");
    return raw;
  }
  function queryItems(c: Collection, v: CollectionView): CollectionItem[] {
    const search = transientSearch.trim().toLocaleLowerCase();
    let list = c.items.filter(item => {
      if (!docFor(item.doc)) return false;
      if (search) {
        const haystack = [labelOf(item.doc), ...c.fields.flatMap(f => {
          const raw = item.values[f.id];
          if (raw === undefined || raw === null) return [];
          if (f.type === "select") return [f.options?.find(o => o.id === raw)?.label || ""];
          if (f.type === "multi") return raw.map((id: string) => f.options?.find(o => o.id === id)?.label || "");
          if (f.type === "person") return [getSpace()?.people?.find(p => p.id === raw)?.name || ""];
          return [String(raw)];
        })].join(" ").toLocaleLowerCase();
        if (!haystack.includes(search)) return false;
      }
      return (v.filters || []).every(filter => {
        const field = c.fields.find(f => f.id === filter.field);
        return !field || matches(field, item.values[field.id], filter);
      });
    });
    const sorts = v.sorts || [];
    if (sorts.length) {
      list = list.slice().sort((a, b) => {
        for (const rule of sorts) {
          const field = c.fields.find(f => f.id === rule.field);
          if (!field) continue;
          const x = compareValue(field, a.values[field.id]);
          const y = compareValue(field, b.values[field.id]);
          if (x === y) continue;
          if (x === null) return 1;
          if (y === null) return -1;
          const order = typeof x === "number" && typeof y === "number"
            ? x - y
            : String(x).localeCompare(String(y), "zh-CN");
          return rule.dir === "asc" ? order : -order;
        }
        return (a.createdAt || 0) - (b.createdAt || 0);
      });
    } else {
      list = list.slice().sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0));
    }
    return list;
  }

  async function setValue(c: Collection, item: CollectionItem, field: CollectionField, value: any) {
    try {
      await act(c, "value", { doc: item.doc, values: { [field.id]: value } });
    } catch (err) {
      fail(err);
    }
    refresh(c);
  }
  function optionPill(o: FieldOption) {
    const span = node("span", "col-pill", o.label);
    span.style.setProperty("--pill", optionColor(o.color));
    return span;
  }
  function formatted(field: CollectionField, raw: any, compact = false): HTMLElement {
    const span = node("span", "col-value " + "col-value-" + field.type);
    if (raw === undefined || raw === null || raw === "" || (Array.isArray(raw) && !raw.length)) {
      span.classList.add("col-value-empty"); span.textContent = "—"; return span;
    }
    if (field.type === "select") {
      const o = field.options?.find(x => x.id === raw);
      if (o) return optionPill(o);
      span.textContent = "—"; return span;
    }
    if (field.type === "multi") {
      for (const id of raw as string[]) {
        const o = field.options?.find(x => x.id === id);
        if (o) span.append(optionPill(o));
      }
      return span;
    }
    if (field.type === "checkbox") {
      span.textContent = raw ? "✓" : "—";
      span.classList.toggle("col-value-empty", !raw);
      return span;
    }
    if (field.type === "rating") {
      const max = field.max || 5, value = Number(raw);
      span.textContent = "★".repeat(value) + "☆".repeat(Math.max(0, max - value));
      span.classList.add("col-stars"); span.title = `${value} / ${max}`;
      return span;
    }
    if (field.type === "person") {
      span.textContent = getSpace()?.people?.find(p => p.id === raw)?.name || tr("未知成员");
      return span;
    }
    if (field.type === "url") {
      const a = node("a", "", String(raw));
      a.href = String(raw); a.target = "_blank"; a.rel = "noopener noreferrer";
      span.append(a); return span;
    }
    span.textContent = String(raw);
    if (compact && field.type === "text" && span.textContent.length > 90) span.textContent = span.textContent.slice(0, 90) + "…";
    return span;
  }
  function valueEditor(c: Collection, item: CollectionItem, field: CollectionField): HTMLElement {
    const wrap = node("div", "col-editor col-editor-" + field.type);
    const raw = item.values[field.id];
    const disabled = !c.canEdit;
    if (field.type === "text" || field.type === "url") {
      const input = node("input");
      input.type = field.type === "url" ? "url" : "text";
      input.value = raw === undefined || raw === null ? "" : String(raw);
      input.placeholder = tr(field.type === "url" ? "https://…" : "输入文本…");
      input.ariaLabel = tr(field.title);
      input.disabled = disabled;
      input.onchange = () => { void setValue(c, item, field, input.value); };
      wrap.append(input);
      if (field.type === "url" && raw) {
        const a = node("a", "col-url-open", "↗");
        a.href = String(raw); a.target = "_blank"; a.rel = "noopener noreferrer";
        a.title = tr("打开链接"); a.ariaLabel = tr("打开链接");
        wrap.append(a);
      }
    } else if (field.type === "number") {
      const input = node("input");
      input.type = "number"; input.step = "any";
      input.value = raw === undefined || raw === null ? "" : String(raw);
      input.ariaLabel = tr(field.title); input.disabled = disabled;
      input.onchange = () => { void setValue(c, item, field, input.value === "" ? null : Number(input.value)); };
      wrap.append(input);
    } else if (field.type === "date") {
      const input = node("input");
      input.type = "date"; input.value = typeof raw === "string" ? raw.slice(0, 10) : "";
      input.ariaLabel = tr(field.title); input.disabled = disabled;
      input.onchange = () => { void setValue(c, item, field, input.value || null); };
      wrap.append(input);
    } else if (field.type === "select") {
      const select = selectInput((field.options || []).map((o): [string, string] => [o.id, o.label]), typeof raw === "string" ? raw : "");
      const blank = node("option", "", "—"); blank.value = "";
      select.prepend(blank); if (!raw) select.value = "";
      select.disabled = disabled; select.ariaLabel = tr(field.title);
      select.onchange = () => { void setValue(c, item, field, select.value || null); };
      wrap.append(select);
    } else if (field.type === "multi") {
      const picked = new Set<string>(Array.isArray(raw) ? raw : []);
      for (const option of field.options || []) {
        const b = node("button", "col-pill col-multi-choice", option.label);
        b.type = "button";
        b.style.setProperty("--pill", optionColor(option.color));
        b.classList.toggle("picked", picked.has(option.id));
        b.ariaPressed = String(picked.has(option.id));
        b.disabled = disabled;
        b.onclick = () => {
          if (picked.has(option.id)) picked.delete(option.id); else picked.add(option.id);
          void setValue(c, item, field, [...picked]);
        };
        wrap.append(b);
      }
    } else if (field.type === "checkbox") {
      const input = node("input");
      input.type = "checkbox"; input.checked = raw === true; input.disabled = disabled;
      input.ariaLabel = tr(field.title);
      input.onchange = () => { void setValue(c, item, field, input.checked); };
      wrap.append(input);
    } else if (field.type === "rating") {
      const max = field.max || 5, current = Number(raw) || 0;
      for (let i = 1; i <= max; i++) {
        const b = node("button", "col-rate" + (i <= current ? " on" : ""), i <= current ? "★" : "☆");
        b.type = "button"; b.title = `${i} / ${max}`; b.ariaLabel = tr("评分") + ` ${i}`;
        b.setAttribute("aria-pressed", String(i === current));
        b.disabled = disabled;
        b.onclick = () => { void setValue(c, item, field, i === current ? null : i); };
        wrap.append(b);
      }
    } else if (field.type === "person") {
      const select = selectInput((getSpace()?.people || []).map((p): [string, string] => [p.id, p.name]), typeof raw === "string" ? raw : "");
      const blank = node("option", "", "—"); blank.value = "";
      select.prepend(blank); if (!raw) select.value = "";
      select.disabled = disabled; select.ariaLabel = tr(field.title);
      select.onchange = () => { void setValue(c, item, field, select.value || null); };
      wrap.append(select);
    }
    return wrap;
  }

  async function addItem(c: Collection, preset: Record<string, any> = {}, openIt = false) {
    const diaryField = c.template === "diary" ? c.fields.find(f => f.role === "diaryDate") : undefined;
    const diaryDay = diaryField ? String(preset[diaryField.id] || today()) : "";
    const doc = await deps.createBlankDoc(c.zone, diaryDay ? { title: diaryTitleFor(diaryDay), emoji: "📔" } : undefined);
    try {
      await act(c, "add", { doc, values: preset });
      if (openIt) await deps.openDocument(doc);
      else refresh(c);
      return doc;
    } catch (err) {
      const s = getSpace();
      if (s) await deps.organize(s, "deleteDoc", { doc }).catch(() => {});
      throw err;
    }
  }
  function newItem(c: Collection, preset: Record<string, any> = {}) {
    void addItem(c, preset).catch(fail);
  }
  async function removeItem(c: Collection, item: CollectionItem, mode: "detach" | "purge") {
    if (mode === "purge") {
      const ok = await deps.ask(tr("永久删除文档？"), tr(`「${labelOf(item.doc)}」会连同正文永久删除，无法恢复。`), tr("永久删除"));
      if (!ok) return;
      const s = getSpace();
      if (!s) return;
      await deps.organize(s, "deleteDoc", { doc: item.doc });
    } else {
      await act(c, "detach", { doc: item.doc });
      deps.notify(tr("已移出集合，文档仍保留在原区域"));
    }
    refresh(c);
  }
  function itemMenu(anchor: HTMLElement, c: Collection, item: CollectionItem) {
    const items: any[][] = [["↗", tr("打开文档"), async () => deps.openDocument(item.doc)]];
    if (c.canEdit) {
      items.push(["↩", tr("移出集合"), async () => removeItem(c, item, "detach")]);
      items.push(["🗑", tr("永久删除文档"), async () => removeItem(c, item, "purge")]);
    }
    deps.menu(anchor, items);
  }
  function moreButton(parent: HTMLElement, c: Collection, item: CollectionItem) {
    const more = btn(parent, "条目操作", "⋯", () => itemMenu(more, c, item), "icon-only col-more");
    return more;
  }

  function visibleFields(c: Collection, v: CollectionView) {
    return c.fields.filter(f => !v.visibleFields || v.visibleFields.includes(f.id));
  }
  function emptyState(parent: HTMLElement, glyph: string, title: string, note: string, action?: () => any) {
    const box = node("div", "col-empty");
    box.append(node("span", "col-empty-glyph", glyph), node("strong", "", tr(title)), node("p", "", tr(note)));
    if (action) btn(box, "添加条目", "＋", action, "primary");
    parent.append(box);
    return box;
  }
  function renderTable(c: Collection, v: CollectionView) {
    const wrapper = node("div", "col-table-wrap");
    const fields = visibleFields(c, v);
    const table = node("table", "col-table");
    const head = node("thead"), hr = node("tr");
    const titleHead = node("th", "col-title-head", tr("名称")); hr.append(titleHead);
    for (const f of fields) {
      const th = node("th");
      th.append(node("span", "col-head-icon", TYPE_ICONS[f.type] || ""), node("span", "", f.title));
      hr.append(th);
    }
    const actionHead = node("th", "col-action-head"); hr.append(actionHead);
    head.append(hr); table.append(head);
    const body = node("tbody");
    const items = queryItems(c, v);
    for (const item of items) {
      const row = node("tr", "col-row"); row.dataset.doc = item.doc;
      const titleCell = node("td", "col-title-cell");
      const open = btn(titleCell, "", emojiOf(item.doc), () => deps.openDocument(item.doc), "col-title-link");
      open.append(node("span", "", labelOf(item.doc)));
      row.append(titleCell);
      for (const field of fields) {
        const td = node("td", "col-value-cell");
        td.dataset.field = field.id;
        td.append(valueEditor(c, item, field));
        row.append(td);
      }
      const actions = node("td", "col-row-actions");
      moreButton(actions, c, item);
      row.append(actions);
      body.append(row);
    }
    table.append(body);
    wrapper.append(table);
    if (!items.length) {
      wrapper.append(node("div", "col-table-empty", tr(c.items.length ? "没有符合筛选条件的条目" : "还没有条目，点击右上角「新建条目」开始添加。")));
    }
    return wrapper;
  }

  function renderBoard(c: Collection, v: CollectionView) {
    const field = c.fields.find(f => f.id === v.groupBy)
      || c.fields.find(f => f.type === "select")
      || c.fields.find(f => f.type === "person");
    const wrapper = node("div", "col-board-wrap");
    if (!field) {
      emptyState(wrapper, "▥", "看板需要一个分组属性", "请先在「管理属性」添加单选或人员属性，再在「视图设置」选择分组依据。");
      return wrapper;
    }
    const items = queryItems(c, v);
    const groups: { id: string; label: string; color: string }[] = field.type === "select"
      ? (field.options || []).map(o => ({ id: o.id, label: o.label, color: o.color }))
      : field.type === "person"
        ? (getSpace()?.people || []).map(p => ({ id: p.id, label: p.name, color: "blue" }))
        : [];
    const board = node("div", "col-board");
    const allGroups = [...groups, { id: "", label: "未分组", color: "gray" }];
    for (const group of allGroups) {
      const inGroup = items.filter(item => {
        const raw = item.values[field.id];
        return group.id ? raw === group.id : !raw || !groups.some(g => g.id === raw);
      });
      if (!group.id && !inGroup.length) continue;
      if (!group.id && !groups.length) continue;
      const column = node("section", "col-board-col");
      column.dataset.group = group.id;
      column.style.setProperty("--group", optionColor(group.color));
      const header = node("header", "col-board-head");
      const title = node("span", "col-board-name");
      title.append(node("i", "col-group-dot"), node("strong", "", group.label || tr("未分组")), node("small", "", String(inGroup.length)));
      header.append(title);
      if (group.id && c.canEdit) btn(header, "在此分组新建", "＋", () => newItem(c, { [field.id]: group.id }), "icon-only");
      column.append(header);
      const stack = node("div", "col-board-stack");
      for (const item of inGroup) {
        const card = node("article", "col-board-card");
        card.draggable = !!c.canEdit;
        if (c.canEdit) {
          card.ondragstart = (ev) => {
            ev.dataTransfer!.effectAllowed = "move";
            ev.dataTransfer!.setData("text/plain", item.doc);
            card.classList.add("dragging");
          };
          card.ondragend = () => card.classList.remove("dragging");
        }
        const top = node("div", "col-card-title");
        const open = btn(top, "", emojiOf(item.doc), () => deps.openDocument(item.doc), "col-title-link");
        open.append(node("span", "", labelOf(item.doc)));
        moreButton(top, c, item); card.append(top);
        const extra = visibleFields(c, v).filter(f => f.id !== field.id).slice(0, 3);
        for (const f of extra) {
          const raw = item.values[f.id];
          if (raw === undefined || raw === null || raw === "" || (Array.isArray(raw) && !raw.length)) continue;
          const line = node("div", "col-card-prop");
          line.append(node("small", "", f.title), formatted(f, raw, true));
          card.append(line);
        }
        stack.append(card);
      }
      if (c.canEdit) {
        column.ondragover = (ev) => {
          if ([...ev.dataTransfer!.types].includes("text/plain")) {
            ev.preventDefault(); ev.dataTransfer!.dropEffect = "move"; column.classList.add("drag-over");
          }
        };
        column.ondragleave = (ev) => {
          if (!column.contains(ev.relatedTarget as Node | null)) column.classList.remove("drag-over");
        };
        column.ondrop = (ev) => {
          ev.preventDefault(); column.classList.remove("drag-over");
          const doc = ev.dataTransfer!.getData("text/plain");
          const item = c.items.find(i => i.doc === doc);
          if (item) void setValue(c, item, field, group.id || null);
        };
      }
      if (!inGroup.length && !group.id) stack.append(node("p", "col-muted col-board-empty", tr("暂无条目")));
      column.append(stack);
      board.append(column);
    }
    if (!groups.length) {
      board.innerHTML = "";
      emptyState(wrapper, "▥", "暂无分组选项", "请先在「管理属性」为分组属性添加选项。");
      return wrapper;
    }
    wrapper.append(board);
    return wrapper;
  }

  function renderGallery(c: Collection, v: CollectionView) {
    const wrapper = node("div", "col-gallery-wrap");
    const items = queryItems(c, v);
    if (!items.length) {
      emptyState(wrapper, "▧", c.items.length ? "没有符合条件的条目" : "画廊还是空的", "每篇文档会显示为一张卡片。", c.canEdit ? () => newItem(c) : undefined);
      return wrapper;
    }
    const grid = node("div", "col-gallery");
    for (const item of items) {
      const card = node("article", "col-gallery-card");
      const firstSelect = c.fields.find(f => f.type === "select" && item.values[f.id]);
      const accent = firstSelect?.options?.find(o => o.id === item.values[firstSelect.id])?.color;
      card.style.setProperty("--accent", accent ? optionColor(accent) : "#dbe6fb");
      const cover = node("button", "col-gallery-cover");
      cover.type = "button"; cover.title = tr("打开文档"); cover.onclick = run(() => deps.openDocument(item.doc));
      const emoji = node("span", "col-gallery-emoji", emojiOf(item.doc));
      cover.append(emoji);
      if (firstSelect) {
        const o = firstSelect.options?.find(x => x.id === item.values[firstSelect.id]);
        if (o) cover.append(optionPill(o));
      }
      card.append(cover);
      const info = node("div", "col-gallery-info");
      const titleLine = node("div", "col-card-title");
      const title = node("button", "col-gallery-title", labelOf(item.doc));
      title.type = "button"; title.onclick = run(() => deps.openDocument(item.doc));
      titleLine.append(title); moreButton(titleLine, c, item); info.append(titleLine);
      const props = visibleFields(c, v).filter(f => f.type !== "select" || f.id !== firstSelect?.id);
      let shown = 0;
      for (const f of props) {
        const raw = item.values[f.id];
        if (raw === undefined || raw === null || raw === "" || (Array.isArray(raw) && !raw.length)) continue;
        if (shown++ >= 3) break;
        const line = node("div", "col-gallery-prop");
        line.append(node("small", "", f.title), formatted(f, raw, true));
        info.append(line);
      }
      card.append(info);
      grid.append(card);
    }
    wrapper.append(grid);
    return wrapper;
  }

  function renderTimeline(c: Collection, v: CollectionView) {
    const wrapper = node("div", "col-timeline-wrap");
    const field = c.fields.find(f => f.id === (v.dateField || primaryDate(c)?.id));
    if (!field || field.type !== "date") {
      emptyState(wrapper, "☷", "时间线需要一个日期属性", "请先在「管理属性」添加日期属性，再在「视图设置」选择日期依据。");
      return wrapper;
    }
    const dated = queryItems(c, v).filter(i => typeof i.values[field.id] === "string" && i.values[field.id])
      .sort((a, b) => String(a.values[field.id]).localeCompare(String(b.values[field.id])));
    const undated = queryItems(c, v).filter(i => !i.values[field.id]);
    if (!dated.length && !undated.length) {
      emptyState(wrapper, "☷", "时间线还是空的", "为条目填写日期后，它们会按时间顺序出现在这里。", c.canEdit ? () => newItem(c) : undefined);
      return wrapper;
    }
    let lastMonth = "";
    const list = node("div", "col-timeline");
    const drawEntry = (item: CollectionItem) => {
      const day = String(item.values[field.id]);
      const month = item.values[field.id] ? day.slice(0, 7) : "__undated__";
      if (month !== lastMonth && month !== "__undated__") {
        lastMonth = month;
        const label = node("div", "col-timeline-month");
        const [y, m] = month.split("-");
        label.textContent = tr(`${y} 年 ${Number(m)} 月`);
        list.append(label);
      }
      const line = node("article", "col-timeline-item"); line.dataset.doc = item.doc;
      line.append(node("span", "col-timeline-dot"));
      const dateBadge = node("div", "col-timeline-date", day.slice(8, 10));
      const card = node("div", "col-timeline-card");
      const title = node("div", "col-card-title");
      const open = btn(title, "", emojiOf(item.doc), () => deps.openDocument(item.doc), "col-title-link");
      open.append(node("span", "", labelOf(item.doc))); moreButton(title, c, item);
      card.append(title);
      const extras = visibleFields(c, v).filter(f => f.id !== field.id).slice(0, 4);
      for (const f of extras) {
        const raw = item.values[f.id];
        if (raw === undefined || raw === null || raw === "" || (Array.isArray(raw) && !raw.length)) continue;
        const prop = node("div", "col-card-prop");
        prop.append(node("small", "", f.title), formatted(f, raw, true)); card.append(prop);
      }
      line.append(dateBadge, card); list.append(line);
    };
    dated.forEach(drawEntry);
    if (undated.length) {
      lastMonth = "__undated__";
      const label = node("div", "col-timeline-month", tr("未设置日期")); list.append(label);
      undated.forEach(drawEntry);
    }
    wrapper.append(list);
    return wrapper;
  }

  function monthGrid(c: Collection, field: CollectionField, monthDate: Date, entriesByDay: Map<string, CollectionItem[]>) {
    const year = monthDate.getFullYear(), month = monthDate.getMonth();
    const first = new Date(year, month, 1);
    const offset = (first.getDay() + 6) % 7; // Monday first
    const days = new Date(year, month + 1, 0).getDate();
    const grid = node("div", "col-month-grid");
    const weekdays = ["一", "二", "三", "四", "五", "六", "日"];
    for (const d of weekdays) grid.append(node("div", "col-weekday", tr("周" + d)));
    const cellCount = Math.ceil((offset + days) / 7) * 7;
    for (let i = 0; i < cellCount; i++) {
      const dayNo = i - offset + 1;
      if (dayNo < 1 || dayNo > days) {
        grid.append(node("div", "col-month-day outside"));
        continue;
      }
      const date = dateText(new Date(year, month, dayNo));
      const cell = node("div", "col-month-day" + (date === today() ? " today" : ""));
      cell.dataset.date = date;
      const top = node("div", "col-day-top");
      top.append(node("span", "col-day-number", String(dayNo)));
      const entries = entriesByDay.get(date) || [];
      if (c.canEdit) btn(top, "在这一天新建", "＋", () => {
        const preset: Record<string, any> = { [field.id]: date };
        const groupField = c.fields.find(f => f.id === viewFor(c).groupBy);
        if (groupField?.type === "select") { /* new calendar entries only carry the date */ }
        newItem(c, preset);
      }, "icon-only col-day-add");
      cell.append(top);
      const stack = node("div", "col-day-events");
      entries.forEach(item => stack.append(calendarEvent(c, field, item, date)));
      cell.append(stack);
      grid.append(cell);
    }
    return grid;
  }
  function calendarEvent(c: Collection, field: CollectionField, item: CollectionItem, date: string) {
    const event = node("button", "col-cal-event");
    event.type = "button"; event.dataset.doc = item.doc;
    event.append(node("span", "", emojiOf(item.doc)), node("span", "", labelOf(item.doc)));
    event.title = labelOf(item.doc);
    event.onclick = run(() => deps.openDocument(item.doc));
    event.draggable = !!c.canEdit;
    if (c.canEdit) {
      event.ondragstart = (ev) => {
        ev.stopPropagation(); ev.dataTransfer!.effectAllowed = "move";
        ev.dataTransfer!.setData("text/plain", item.doc);
      };
      event.onclick = run(async () => deps.openDocument(item.doc));
    }
    return event;
  }
  function makeDropTarget(cell: HTMLElement, c: Collection, field: CollectionField, date: string) {
    if (!c.canEdit) return;
    cell.ondragover = (ev) => {
      if ([...ev.dataTransfer!.types].includes("text/plain")) {
        ev.preventDefault(); ev.dataTransfer!.dropEffect = "move"; cell.classList.add("drag-over");
      }
    };
    cell.ondragleave = () => cell.classList.remove("drag-over");
    cell.ondrop = (ev) => {
      ev.preventDefault(); cell.classList.remove("drag-over");
      const doc = ev.dataTransfer!.getData("text/plain");
      const item = c.items.find(i => i.doc === doc);
      if (item && item.values[field.id] !== date) void setValue(c, item, field, date);
    };
  }
  function renderCalendar(c: Collection, v: CollectionView) {
    const wrapper = node("div", "col-calendar-wrap");
    const field = c.fields.find(f => f.id === (v.dateField || primaryDate(c)?.id));
    if (!field || field.type !== "date") {
      emptyState(wrapper, "▣", "日历需要一个日期属性", "请先在「管理属性」添加日期属性，再在「视图设置」选择日期依据。");
      return wrapper;
    }
    const entriesByDay = new Map<string, CollectionItem[]>();
    for (const item of queryItems(c, v)) {
      const day = item.values[field.id];
      if (typeof day !== "string") continue;
      if (!entriesByDay.has(day)) entriesByDay.set(day, []);
      entriesByDay.get(day)!.push(item);
    }
    const top = node("div", "col-calendar-head");
    const nav = node("div", "col-calendar-nav");
    btn(nav, "上个月", "‹", () => { calendarMonth = new Date(calendarMonth.getFullYear(), calendarMonth.getMonth() - 1, 1); refresh(c); }, "icon-only");
    const heading = node("strong", "col-calendar-title", `${calendarMonth.getFullYear()} 年 ${calendarMonth.getMonth() + 1} 月`);
    btn(nav, "下个月", "›", () => { calendarMonth = new Date(calendarMonth.getFullYear(), calendarMonth.getMonth() + 1, 1); refresh(c); }, "icon-only");
    btn(nav, "今天", "", () => { calendarMonth = new Date(); refresh(c); }, "col-subtle");
    top.append(heading, nav);
    wrapper.append(top);
    const grid = monthGrid(c, field, calendarMonth, entriesByDay);
    for (const cell of grid.querySelectorAll<HTMLElement>(".col-month-day[data-date]")) {
      const date = cell.dataset.date!;
      makeDropTarget(cell, c, field, date);
      cell.ondblclick = () => { if (c.canEdit) newItem(c, { [field.id]: date }); };
    }
    wrapper.append(grid);
    return wrapper;
  }

  async function openDiaryDay(c: Collection, field: CollectionField, day: string) {
    const self = getSpace()?.currentUserId;
    const sameDay = c.items.filter(item => item.values[field.id] === day && docFor(item.doc));
    const existing = sameDay.find(item => !self || item.createdBy === self) || (c.zone === "personal" ? sameDay[0] : undefined);
    if (existing) return deps.openDocument(existing.doc);
    if (!c.canEdit) return deps.notify(tr("当前空间没有编辑权限"));
    try {
      await addItem(c, { [field.id]: day }, true);
    } catch (err) { fail(err); }
  }
  function readableDay(day: string) {
    const d = new Date(day + "T12:00:00");
    if (Number.isNaN(d.getTime())) return day;
    const week = ["星期日", "星期一", "星期二", "星期三", "星期四", "星期五", "星期六"][d.getDay()];
    return `${d.getFullYear()} 年 ${d.getMonth() + 1} 月 ${d.getDate()} 日 · ${week}`;
  }
  function renderDiary(c: Collection, v: CollectionView) {
    const wrapper = node("div", "col-diary-wrap");
    const field = c.fields.find(f => f.id === (v.dateField || primaryDate(c)?.id));
    if (!field || field.type !== "date") {
      emptyState(wrapper, "✎", "日记需要一个日期属性", "请先在「管理属性」保留一个日期属性。");
      return wrapper;
    }
    const allItems = c.items.filter(i => docFor(i.doc));
    const byDay = new Map<string, CollectionItem[]>();
    for (const item of allItems) {
      const day = item.values[field.id];
      if (typeof day !== "string") continue;
      if (!byDay.has(day)) byDay.set(day, []);
      byDay.get(day)!.push(item);
    }
    const calendar = node("section", "col-diary-calendar");
    const head = node("header", "col-diary-cal-head");
    head.append(node("strong", "", `${diaryMonth.getFullYear()} 年 ${diaryMonth.getMonth() + 1} 月`));
    const nav = node("div", "col-calendar-nav");
    btn(nav, "上个月", "‹", () => { diaryMonth = new Date(diaryMonth.getFullYear(), diaryMonth.getMonth() - 1, 1); refresh(c); }, "icon-only");
    btn(nav, "下个月", "›", () => { diaryMonth = new Date(diaryMonth.getFullYear(), diaryMonth.getMonth() + 1, 1); refresh(c); }, "icon-only");
    head.append(nav); calendar.append(head);
    const year = diaryMonth.getFullYear(), month = diaryMonth.getMonth();
    const offset = (new Date(year, month, 1).getDay() + 6) % 7;
    const days = new Date(year, month + 1, 0).getDate();
    const grid = node("div", "col-diary-grid");
    for (const d of ["一", "二", "三", "四", "五", "六", "日"]) grid.append(node("span", "col-weekday", d));
    for (let i = 0; i < offset; i++) grid.append(node("span", "col-diary-day outside"));
    for (let dayNo = 1; dayNo <= days; dayNo++) {
      const day = dateText(new Date(year, month, dayNo));
      const dayEntries = byDay.get(day) || [];
      const b = node("button", "col-diary-day" + (day === diaryDate ? " selected" : "") + (day === today() ? " today" : "") + (dayEntries.length ? " has-entry" : ""));
      b.type = "button"; b.dataset.date = day; b.ariaLabel = readableDay(day);
      b.append(node("span", "col-diary-number", String(dayNo)));
      if (dayEntries.length) {
        const dot = node("span", "col-diary-dot");
        dot.textContent = dayEntries.length > 1 ? String(dayEntries.length) : "✦";
        b.append(dot);
      }
      b.onclick = run(() => {
        diaryDate = day;
        const self = getSpace()?.currentUserId;
        const existing = dayEntries.find(item => !self || item.createdBy === self) || (c.zone === "personal" ? dayEntries[0] : undefined);
        if (existing) return deps.openDocument(existing.doc);
        return openDiaryDay(c, field, day);
      });
      grid.append(b);
    }
    grid.addEventListener("contextmenu", () => {});
    calendar.append(grid);
    const hint = node("p", "col-diary-hint", c.zone === "personal"
      ? tr("个人日记仅自己可见。每天最多一篇，点击有标记的日期继续书写。")
      : tr("协作日记对整个空间可见，每位成员每天都可以写一篇。点击日期即可开始。"));
    calendar.append(hint);
    wrapper.append(calendar);

    const pane = node("section", "col-diary-pane");
    const chosen = byDay.get(diaryDate) || [];
    const paneHead = node("header", "col-diary-pane-head");
    paneHead.append(node("span", "col-diary-kicker", c.zone === "personal" ? tr("私密日记") : tr("共享日记")), node("h2", "", readableDay(diaryDate)));
    pane.append(paneHead);
    if (!chosen.length) {
      const blank = node("div", "col-diary-blank");
      blank.append(node("span", "col-diary-blank-icon", "✍️"), node("strong", "", tr("这一天还没有日记")), node("p", "", c.canEdit ? tr("留一点时间，记录此刻的想法与发生的事。") : tr("这一天还没有内容。")));
      if (c.canEdit) btn(blank, diaryDate === today() ? "写今天的日记" : "写这一天的日记", "✎", () => openDiaryDay(c, field, diaryDate), "primary");
      pane.append(blank);
    } else {
      const list = node("div", "col-diary-entries");
      for (const item of chosen) {
        const card = node("article", "col-diary-entry");
        const top = node("div", "col-card-title");
        const open = btn(top, "", emojiOf(item.doc), () => deps.openDocument(item.doc), "col-title-link");
        open.append(node("span", "", labelOf(item.doc)));
        if (item.createdBy && (getSpace()?.people?.length || 0) > 1) {
          top.append(node("small", "col-diary-author", getSpace()?.people?.find(p => p.id === item.createdBy)?.name || ""));
        }
        moreButton(top, c, item); card.append(top);
        const extras = c.fields.filter(f => f.id !== field.id);
        for (const f of extras) {
          const raw = item.values[f.id];
          if (raw === undefined || raw === null || raw === "" || (Array.isArray(raw) && !raw.length)) continue;
          const line = node("div", "col-diary-prop");
          line.append(node("small", "", f.title), formatted(f, raw));
          card.append(line);
        }
        const actions = node("div", "col-diary-entry-actions");
        btn(actions, "打开日记", "↗", () => deps.openDocument(item.doc));
        card.append(actions);
        list.append(card);
      }
      const self = getSpace()?.currentUserId;
      const hasOwn = chosen.some(item => !self || item.createdBy === self);
      if (c.zone === "collab" && c.canEdit && !hasOwn) {
        const write = node("div", "col-diary-write-own");
        write.append(node("span", "", tr("这一天还没有你的日记")));
        btn(write, diaryDate === today() ? "我也写今天的日记" : "我也写这一天的日记", "✎", () => openDiaryDay(c, field, diaryDate), "primary col-diary-add-own");
        list.append(write);
      }
      pane.append(list);
    }
    wrapper.append(pane);
    return wrapper;
  }

  function renderEmbed(entry: {
    host: HTMLElement;
    collectionId: string;
    viewId: string;
    chosen?: string;
    onViewChange?: (viewId: string) => void;
  }) {
    const host = entry.host;
    host.replaceChildren();
    const c = find(entry.collectionId);
    if (!c) {
      const missing = node("div", "col-embed col-embed-missing");
      missing.append(node("span", "", "📚"), node("strong", "", tr("这个集合暂时不可用")), node("small", "", tr("它可能已被删除，或你没有查看权限。文档正文不会受到影响。")));
      host.append(missing);
      return;
    }
    const v = c.views.find(x => x.id === entry.chosen) || c.views.find(x => x.id === entry.viewId) || c.views.find(x => x.id === c.defaultViewId) || c.views[0];
    if (!v) {
      const missing = node("div", "col-embed col-embed-missing");
      missing.append(node("span", "", "📚"), node("strong", "", tr("这个集合还没有视图")), node("small", "", tr("打开完整集合，添加表格、看板或日历视图。")));
      host.append(missing);
      return;
    }
    const shell = node("section", "collection-shell col-embed");
    shell.dataset.collectionEmbed = c.id;
    host.append(shell);

    const head = node("header", "col-embed-head");
    const title = node("button", "col-embed-title");
    title.type = "button";
    title.title = tr("打开完整集合");
    title.append(node("span", "col-embed-emoji", c.emoji || (c.template === "diary" ? "📔" : "📚")), node("strong", "", c.title));
    title.onclick = run(() => deps.openCollection(c.id));
    const zone = node("span", "col-zone-badge " + c.zone);
    zone.append(node("span", "", c.zone === "personal" ? "🔒" : "👥"), node("span", "", c.zone === "personal" ? tr("个人 · 仅自己可见") : tr("协作 · 空间成员共享")));
    head.append(title, zone);
    const actions = node("div", "col-embed-actions");
    if (c.canEdit) {
      if (c.template === "diary")
        btn(actions, "写今天的日记", "✎", () => {
          diaryDate = today();
          diaryMonth = new Date();
          const field = c.fields.find(f => f.role === "diaryDate") || primaryDate(c);
          if (field) return openDiaryDay(c, field, diaryDate);
        }, "primary col-embed-new");
      else btn(actions, "新建条目", "＋", () => newItem(c), "primary col-embed-new");
    }
    btn(actions, "打开完整集合", "↗", () => deps.openCollection(c.id), "col-secondary");
    head.append(actions);
    shell.append(head);

    const viewbar = node("div", "col-embed-viewbar");
    const tabs = node("div", "col-view-tabs");
    tabs.role = "tablist";
    tabs.ariaLabel = tr("嵌入的集合视图");
    for (const view of c.views) {
      const tab = node("button", "col-view-tab col-embed-tab" + (view.id === v.id ? " active" : ""));
      tab.type = "button";
      tab.role = "tab";
      tab.ariaSelected = String(view.id === v.id);
      tab.dataset.view = view.type;
      tab.dataset.viewId = view.id;
      tab.append(node("span", "col-tab-icon", VIEW_ICONS[view.type]), node("span", "", view.name));
      tab.onclick = run(() => {
        entry.chosen = view.id;
        entry.onViewChange?.(view.id);
        renderEmbed(entry);
      });
      tabs.append(tab);
    }
    const tools = node("div", "col-embed-tools");
    if (c.canEdit || isOwner(c)) {
      const filterCount = v.filters?.length || 0, sortCount = v.sorts?.length || 0;
      btn(tools, filterCount ? `筛选 ${filterCount}` : "筛选", "⚑", () => viewDialog(c, v), "col-tool-btn" + (filterCount ? " active" : ""));
      btn(tools, sortCount ? `排序 ${sortCount}` : "排序", "⇅", () => viewDialog(c, v), "col-tool-btn" + (sortCount ? " active" : ""));
      btn(tools, "视图设置", "⚙", () => viewDialog(c, v), "col-tool-btn");
    }
    const shown = queryItems(c, v).length;
    tools.append(node("span", "col-count", c.template === "diary" ? tr(`${shown} 篇日记`) : tr(`${shown} 个条目`)));
    viewbar.append(tabs, tools);
    shell.append(viewbar);

    const body = node("div", "col-view-body col-embed-body view-" + v.type);
    if (v.type === "table") body.append(renderTable(c, v));
    else if (v.type === "board") body.append(renderBoard(c, v));
    else if (v.type === "gallery") body.append(renderGallery(c, v));
    else if (v.type === "calendar") body.append(renderCalendar(c, v));
    else if (v.type === "timeline") body.append(renderTimeline(c, v));
    else if (v.type === "diary") body.append(renderDiary(c, v));
    else emptyState(body, VIEW_ICONS[v.type] || "▦", "视图不可用", "请重新选择或添加一个视图。");
    shell.append(body);
  }

  function mountEmbedded(host: HTMLElement, collectionId: string, viewId: string, onViewChange?: (viewId: string) => void) {
    const entry = { host, collectionId: String(collectionId || ""), viewId: String(viewId || ""), onViewChange };
    embeddedViews.set(host, entry);
    renderEmbed(entry);
    return () => { embeddedViews.delete(host); };
  }
  function refreshEmbeds() {
    for (const [host, entry] of embeddedViews) {
      if (!host.isConnected) embeddedViews.delete(host);
      else renderEmbed(entry);
    }
  }
  function chooseEmbed(insert: (props: { collectionId: string; viewId: string }) => unknown) {
    const collections = getSpace()?.collections || [];
    const dlg = deps.dialog(tr("嵌入集合"));
    dialogChrome(dlg, "嵌入集合", "选择一个集合嵌入当前文档。条目仍保存在原集合中，在文档内和集合页修改都会同步。");
    const list = node("div", "col-embed-picker");
    if (!collections.length) list.append(node("p", "col-empty-inline", tr("当前空间还没有集合。请先在左侧「我的文档」新建一个集合，再回来嵌入。")));
    for (const c of collections) {
      const row = node("button", "col-embed-choice");
      row.type = "button";
      const defaultView = c.views.find(v => v.id === c.defaultViewId) || c.views[0];
      const words = node("span", "col-embed-choice-text");
      words.append(node("strong", "", `${c.emoji || "📚"} ${c.title}`), node("small", "", `${c.zone === "personal" ? tr("个人 · 仅自己可见") : tr("协作 · 空间成员共享")} · ${defaultView?.name || tr("暂无视图")} · ${c.template === "diary" ? tr(`${c.items.length} 篇日记`) : tr(`${c.items.length} 个条目`)}`));
      row.append(words, node("span", "col-embed-choice-go", "↗"));
      row.onclick = run(() => {
        if (!defaultView) throw Error(tr("这个集合还没有视图，请先打开集合添加视图"));
        insert({ collectionId: c.id, viewId: defaultView.id });
        dlg.close();
      });
      list.append(row);
    }
    dlg.append(list);
    const foot = node("div", "col-dialog-actions");
    btn(foot, "取消", "", () => dlg.close(), "col-dialog-cancel");
    dlg.append(foot);
    dlg.show();
  }

  function render() {
    const c = activeCollection();
    const page = document.getElementById("collection-page");
    if (!c || !page) { if (!c) hide(true); return; }
    const space = getSpace()!;
    const v = viewFor(c);
    const oldScroll = page.scrollTop;
    page.replaceChildren();
    const shell = node("div", "collection-shell");
    page.append(shell);

    const header = node("header", "col-header");
    const heading = node("div", "col-heading");
    const zone = node("span", "col-zone-badge " + c.zone);
    zone.append(node("span", "", c.zone === "personal" ? "🔒" : "👥"), node("span", "", c.zone === "personal" ? tr("个人 · 仅自己可见") : tr("协作 · 空间成员共享")));
    const titleLine = node("div", "col-title-line");
    const emoji = btn(titleLine, "重命名集合", c.emoji || "📚", () => renameDialog(c), "col-title-emoji");
    const h1 = btn(titleLine, "重命名集合", "", () => renameDialog(c), "col-title-text");
    h1.textContent = c.title;
    heading.append(zone, titleLine);
    header.append(heading);
    const actions = node("div", "col-header-actions");
    if (c.template === "diary") {
      if (c.canEdit) btn(actions, "写今天的日记", "✎", () => {
        diaryDate = today();
        diaryMonth = new Date();
        const field = c.fields.find(f => f.role === "diaryDate") || primaryDate(c);
        if (field) return openDiaryDay(c, field, diaryDate);
      }, "primary col-new-entry");
    } else if (c.canEdit) {
      btn(actions, "新建条目", "＋", () => newItem(c), "primary col-new-entry");
    }
    if (c.canEdit) btn(actions, "添加已有", "↪", () => attachDialog(c), "col-secondary");
    const more = btn(actions, "集合操作", "⋯", () => collectionMenu(more, c), "icon-only");
    header.append(actions);
    shell.append(header);

    const viewbar = node("nav", "col-viewbar");
    viewbar.setAttribute("aria-label", tr("视图"));
    const tabs = node("div", "col-view-tabs");
    tabs.role = "tablist";
    (c.views || []).forEach(view => {
      const tab = node("button", "col-view-tab" + (view.id === v.id ? " active" : ""));
      tab.type = "button"; tab.role = "tab";
      tab.ariaSelected = String(view.id === v.id);
      tab.dataset.view = view.type; tab.dataset.viewId = view.id;
      tab.append(node("span", "col-tab-icon", VIEW_ICONS[view.type]), node("span", "", view.name));
      tab.onclick = run(() => {
        viewChoice.set(c.id, view.id);
        transientSearch = "";
        page.scrollTop = 0;
        refresh(c);
      });
      tabs.append(tab);
    });
    btn(tabs, "添加视图", "＋", () => addViewMenu(tabs.lastElementChild as HTMLElement, c), "icon-only col-add-view");
    viewbar.append(tabs);
    shell.append(viewbar);

    const toolbar = node("div", "col-toolbar");
    const searchWrap = node("label", "col-search");
    searchWrap.append(node("span", "", "⌕"));
    const search = node("input");
    search.type = "search"; search.placeholder = tr("搜索集合中的条目…"); search.value = transientSearch;
    search.ariaLabel = tr("搜索集合");
    search.onchange = () => { transientSearch = search.value; refresh(c); };
    search.onkeydown = (ev) => { if (ev.key === "Enter") { ev.preventDefault(); search.blur(); } };
    searchWrap.append(search);
    toolbar.append(searchWrap);
    const tools = node("div", "col-toolbar-tools");
    const filterCount = v.filters?.length || 0, sortCount = v.sorts?.length || 0;
    btn(tools, filterCount ? `筛选 ${filterCount}` : "筛选", "⚑", () => { if (c.canEdit || isOwner(c)) viewDialog(c, v); }, "col-tool-btn" + (filterCount ? " active" : ""));
    btn(tools, sortCount ? `排序 ${sortCount}` : "排序", "⇅", () => { if (c.canEdit || isOwner(c)) viewDialog(c, v); }, "col-tool-btn" + (sortCount ? " active" : ""));
    btn(tools, "视图设置", "⚙", () => { if (c.canEdit || isOwner(c)) viewDialog(c, v); }, "col-tool-btn");
    if (c.defaultViewId !== v.id && c.canEdit) btn(tools, "设为默认", "◇", async () => {
      await saveViews(c, c.views, v.id); refresh(c); deps.notify(tr("已设为默认视图"));
    }, "col-tool-btn");
    if (c.views.length > 1 && c.canEdit) btn(tools, "删除此视图", "×", async () => {
      const ok = await deps.ask(tr("删除视图？"), tr(`只会删除「${v.name}」的视图配置，不会删除条目或文档。`), tr("删除视图"));
      if (!ok) return;
      const remains = c.views.filter(x => x.id !== v.id);
      await saveViews(c, remains, c.defaultViewId === v.id ? remains[0].id : c.defaultViewId);
      viewChoice.delete(c.id); refresh(c);
    }, "col-tool-btn col-tool-danger");
    if (c.views.length > 1) btn(tools, "重命名视图", "✎", () => viewDialog(c, v), "col-tool-btn");
    toolbar.append(tools);
    const shown = queryItems(c, v).length;
    toolbar.append(node("span", "col-count", c.template === "diary" ? tr(`${shown} 篇日记`) : tr(`${shown} 个条目`)));
    shell.append(toolbar);

    const body = node("div", "col-view-body view-" + v.type);
    if (v.type === "table") body.append(renderTable(c, v));
    else if (v.type === "board") body.append(renderBoard(c, v));
    else if (v.type === "gallery") body.append(renderGallery(c, v));
    else if (v.type === "calendar") body.append(renderCalendar(c, v));
    else if (v.type === "timeline") body.append(renderTimeline(c, v));
    else if (v.type === "diary") body.append(renderDiary(c, v));
    else emptyState(body, VIEW_ICONS[v.type] || "▦", "视图不可用", "请重新选择或添加一个视图。");
    shell.append(body);
    page.scrollTop = oldScroll;
  }

  return { sidebar, createDialog, show, hide, render, refreshEmbeds, mountEmbedded, chooseEmbed };
}

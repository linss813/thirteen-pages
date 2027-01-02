import { randomBytes } from "node:crypto";

const token = () => randomBytes(12).toString("hex");
const text = (value, max = 100) =>
  typeof value === "string" ? value.trim().slice(0, max) : "";
const TYPES = new Set([
  "text",
  "number",
  "date",
  "select",
  "multi",
  "checkbox",
  "rating",
  "url",
  "person",
]);
const VIEWS = new Set(["table", "calendar", "board", "gallery", "timeline", "diary"]);
const OPS = new Set([
  "contains",
  "is",
  "is_not",
  "empty",
  "not_empty",
  "gt",
  "lt",
  "before",
  "after",
]);
const COLORS = new Set(["gray", "blue", "green", "yellow", "orange", "red", "purple", "pink"]);
const DATE = /^(\d{4})-(\d{2})-(\d{2})$/;

function date(value) {
  const match = DATE.exec(value || "");
  if (!match) return false;
  const d = new Date(Date.UTC(+match[1], +match[2] - 1, +match[3]));
  return (
    d.getUTCFullYear() === +match[1] &&
    d.getUTCMonth() === +match[2] - 1 &&
    d.getUTCDate() === +match[3]
  );
}

// Collections live beside accounts in accounts.json. A document keeps its
// normal room/body/ACL; only membership and typed property values live here.
export function collectionStore(ctx) {
  const { db, rooms, member, isPersonal, personalLayout, check, canDeleteDoc, discardDocs, now } = ctx;
  const dbc = () => (db.collections ??= {});
  const zoneOf = (room) => (isPersonal(room) ? "personal" : "collab");
  const editable = (rights) => !!rights && (rights.edit || rights.manage);
  const owner = (u, rights, c) => !!rights && (rights.manage || (c.createdBy === u.id && editable(rights)));
  const find = (id) => (typeof id === "string" && dbc()[id]) || null;
  const visible = (u, c) => c.space && db.spaces[c.space] && member(c.space, u) && (c.zone === "collab" || c.createdBy === u.id);
  const docVisible = (u, room, c) =>
    room && !room.deleted && room.space === c.space && zoneOf(room) === c.zone &&
    (c.zone === "collab" || (room.createdBy === u.id && c.createdBy === u.id));

  function options(raw) {
    const out = [];
    const seen = new Set();
    for (const item of Array.isArray(raw) ? raw.slice(0, 100) : []) {
      const id = /^[a-zA-Z0-9_-]{1,40}$/.test(item?.id || "") && !seen.has(item.id) ? item.id : token();
      const label = text(item?.label, 60) || "选项";
      seen.add(id);
      out.push({ id, label, color: COLORS.has(item?.color) ? item.color : "gray" });
    }
    return out;
  }

  function fields(raw, previous = [], diary = false) {
    const old = new Map(previous.map((f) => [f.id, f]));
    const seen = new Set();
    const out = [];
    for (const input of Array.isArray(raw) ? raw.slice(0, 80) : []) {
      const type = TYPES.has(input?.type) ? input.type : "text";
      let id = typeof input?.id === "string" && /^[a-zA-Z0-9_-]{1,40}$/.test(input.id) && !seen.has(input.id)
        ? input.id
        : token();
      if (seen.has(id)) id = token();
      seen.add(id);
      const field = {
        id,
        title: text(input?.title, 60) || "未命名属性",
        type,
        ...(type === "select" || type === "multi" ? { options: options(input?.options) } : {}),
        ...(type === "rating" ? { max: Math.min(10, Math.max(1, Number(input?.max) || 5)) } : {}),
        ...(old.get(id)?.role === "diaryDate" ? { role: "diaryDate" } : {}),
      };
      if (field.role && type !== "date") throw Error("日记日期必须是日期属性");
      out.push(field);
    }
    if (diary) {
      check(out.length === 1 && out[0].role === "diaryDate", "日记集合必须保留唯一的日记日期属性");
    } else {
      const dated = out.filter((f) => f.type === "date");
      const primary = dated.find((f) => f.id === inputPrimary(raw, previous)) || dated[0];
      for (const f of dated) delete f.role;
      if (primary) primary.role = "primaryDate";
    }
    return out;
  }
  function inputPrimary(raw) {
    const marked = Array.isArray(raw) ? raw.find((f) => f?.primary || f?.role === "primaryDate" || f?.role === "diaryDate") : null;
    return marked?.id;
  }

  function views(raw, fs, template, previous = []) {
    const ids = new Set(fs.map((f) => f.id));
    const old = new Map(previous.map((v) => [v.id, v]));
    const seen = new Set();
    const out = [];
    for (const input of Array.isArray(raw) ? raw.slice(0, 40) : []) {
      const type = VIEWS.has(input?.type) ? input.type : "table";
      let id = typeof input?.id === "string" && /^[a-zA-Z0-9_-]{1,40}$/.test(input.id) && !seen.has(input.id)
        ? input.id
        : token();
      if (seen.has(id)) id = token();
      seen.add(id);
      const field = (fid) => (typeof fid === "string" && ids.has(fid) ? fid : undefined);
      const v = {
        id,
        name: text(input?.name, 60) || { table: "表格", calendar: "日历", board: "看板", gallery: "画廊", timeline: "时间线", diary: "日记" }[type],
        type,
        visibleFields: Array.isArray(input?.visibleFields) ? input.visibleFields.filter(field) : undefined,
        filters: Array.isArray(input?.filters) ? input.filters.slice(0, 30).filter((f) => field(f?.field) && OPS.has(f?.op)).map((f) => ({
          field: f.field, op: f.op, value: f.value ?? "",
        })) : [],
        sorts: Array.isArray(input?.sorts) ? input.sorts.slice(0, 8).filter((s) => field(s?.field)).map((s) => ({
          field: s.field, dir: s.dir === "asc" ? "asc" : "desc",
        })) : [],
        groupBy: field(input?.groupBy),
        dateField: field(input?.dateField),
        coverField: field(input?.coverField),
      };
      out.push(v);
    }
    if (!out.length) return template === "diary"
      ? [{ id: token(), name: "日记", type: "diary", filters: [], sorts: [] }]
      : [{ id: token(), name: "表格", type: "table", filters: [], sorts: [] }];
    return out;
  }

  function normalizedValue(field, raw, space) {
    if (raw === undefined || raw === null || raw === "") return null;
    switch (field.type) {
      case "text": return String(raw).slice(0, 10000);
      case "number": {
        const n = Number(raw);
        check(Number.isFinite(n), "请输入有效数字");
        return n;
      }
      case "date": {
        const value = String(raw).slice(0, 10);
        check(date(value), "请输入有效日期");
        return value;
      }
      case "select": {
        check(field.options?.some((o) => o.id === raw), "选项不存在");
        return raw;
      }
      case "multi": {
        check(Array.isArray(raw), "多选格式不正确");
        const picked = [...new Set(raw)];
        check(picked.every((id) => field.options?.some((o) => o.id === id)), "选项不存在");
        return picked;
      }
      case "checkbox": return raw === true;
      case "rating": {
        const n = Number(raw);
        check(Number.isInteger(n) && n >= 1 && n <= (field.max || 5), "评分超出范围");
        return n;
      }
      case "url": {
        const value = String(raw).trim().slice(0, 2048);
        let parsed;
        try { parsed = new URL(value); } catch { throw Error("请输入完整的 HTTP 或 HTTPS 网址"); }
        check(["http:", "https:"].includes(parsed.protocol), "请输入完整的 HTTP 或 HTTPS 网址");
        return parsed.href;
      }
      case "person":
        check(space?.members?.[raw], "人员必须是当前空间成员");
        return raw;
      default: return null;
    }
  }

  function values(c, s, raw, self, base = {}, creator) {
    check(raw && typeof raw === "object" && !Array.isArray(raw), "属性数据格式不正确");
    const result = { ...base };
    for (const field of c.fields) {
      if (!Object.prototype.hasOwnProperty.call(raw, field.id)) continue;
      const value = normalizedValue(field, raw[field.id], s);
      if (value === null) delete result[field.id];
      else result[field.id] = value;
    }
    if (c.template === "diary") {
      const dateField = c.fields.find((f) => f.role === "diaryDate");
      const day = result[dateField.id];
      check(date(day), "请填写日记日期");
      for (const [id, item] of Object.entries(c.items))
        check(id === self || item.createdBy !== creator || item.values?.[dateField.id] !== day, "当天已有日记，请直接打开已有日记");
    }
    return result;
  }

  function detachDoc(doc) {
    let changed = false;
    for (const c of Object.values(dbc())) if (c.items?.[doc]) {
      delete c.items[doc];
      changed = true;
    }
    return changed;
  }

  function list(u, s) {
    const rights = member(s.id, u);
    return Object.values(dbc())
      .filter((c) => c.space === s.id && visible(u, c))
      .map((c) => ({
        id: c.id, space: c.space, zone: c.zone, createdBy: c.createdBy, title: c.title,
        emoji: c.emoji || "📚", template: c.template || "blank", fields: c.fields,
        views: c.views, defaultViewId: c.defaultViewId, createdAt: c.createdAt,
        canEdit: editable(rights), canManage: owner(u, rights, c),
        items: Object.entries(c.items || {}).flatMap(([doc, item]) => {
          const room = rooms.records[doc];
          return docVisible(u, room, c) ? [{ doc, values: item.values || {}, createdBy: item.createdBy || room.createdBy, createdAt: item.createdAt, updatedAt: item.updatedAt }] : [];
        }),
      }));
  }

  function act(u, s, b) {
    const rights = member(s.id, u);
    check(rights, "没有访问权限");
    const c = b.op === "create" ? null : find(b.id);
    if (b.op !== "create") check(c && visible(u, c) && c.space === s.id, "集合不存在或没有权限");
    if (b.op === "create") {
      check(editable(rights), "当前空间没有创建权限");
      const zone = b.zone === "collab" ? "collab" : "personal";
      check(b.zone === "personal" || b.zone === "collab", "未知集合区域");
      const template = b.template === "diary" ? "diary" : "blank";
      const title = text(b.title, 80);
      check(title, "请填写集合名称");
      const id = token();
      const fs = template === "diary"
        ? [{ id: token(), title: "日记日期", type: "date", role: "diaryDate" }]
        : fields([
            { title: "状态", type: "select", options: [
              { label: "未开始", color: "gray" }, { label: "进行中", color: "blue" }, { label: "已完成", color: "green" },
            ] },
            { title: "日期", type: "date" },
          ], []);
      const vs = views(null, fs, template);
      dbc()[id] = { id, space: s.id, zone, createdBy: u.id, title, emoji: template === "diary" ? "📔" : "📚", template, fields: fs, views: vs, defaultViewId: vs[0].id, items: {}, createdAt: now() };
      return { collection: id };
    }
    if (b.op === "title") {
      check(owner(u, rights, c) || editable(rights), "没有修改集合的权限");
      const title = text(b.title, 80);
      check(title, "请填写集合名称");
      c.title = title;
      if (typeof b.emoji === "string") c.emoji = b.emoji.slice(0, 8) || c.emoji;
    } else if (b.op === "fields") {
      check(owner(u, rights, c), "只有集合创建者或空间管理者可以修改属性");
      const next = fields(b.fields, c.fields, c.template === "diary");
      const ids = new Set(next.map((f) => f.id));
      for (const item of Object.values(c.items)) for (const id of Object.keys(item.values)) if (!ids.has(id)) delete item.values[id];
      c.fields = next;
      c.views = views(c.views, next, c.template, c.views);
      if (!c.views.some((v) => v.id === c.defaultViewId)) c.defaultViewId = c.views[0].id;
    } else if (b.op === "views") {
      check(editable(rights), "只读成员不能修改视图");
      c.views = views(b.views, c.fields, c.template, c.views);
      c.defaultViewId = c.views.some((v) => v.id === b.defaultViewId) ? b.defaultViewId : c.views[0].id;
    } else if (b.op === "add") {
      check(editable(rights), "只读成员不能向集合添加条目");
      const room = typeof b.doc === "string" && rooms.records[b.doc];
      check(docVisible(u, room, c), "只能将同区域的可见文档加入集合");
      check(!Object.values(dbc()).some((other) => other !== c && other.items?.[b.doc]), "文档已属于其他集合");
      if (!c.items[b.doc]) {
        for (const other of Object.values(dbc())) delete other.items?.[b.doc];
        c.items[b.doc] = { values: values(c, s, b.values || {}, b.doc, {}, u.id), createdBy: u.id, createdAt: now(), updatedAt: now() };
        if (room) {
          const layout = c.zone === "personal" ? personalLayout(u, s.id) : s;
          if (layout.locations) delete layout.locations[b.doc];
        }
      } else if (b.values) {
        c.items[b.doc].values = values(c, s, b.values, b.doc, c.items[b.doc].values, c.items[b.doc].createdBy || room.createdBy);
        c.items[b.doc].updatedAt = now();
      }
    } else if (b.op === "value") {
      const item = c.items?.[b.doc];
      check(item, "条目不在集合中");
      check(editable(rights), "只读成员不能修改属性");
      item.values = values(c, s, b.values, b.doc, item.values, item.createdBy || rooms.records[b.doc]?.createdBy);
      item.updatedAt = now();
    } else if (b.op === "detach") {
      check(editable(rights), "只读成员不能移出条目");
      check(c.items?.[b.doc], "条目不在集合中");
      delete c.items[b.doc];
    } else if (b.op === "delete") {
      check(owner(u, rights, c), "只有集合创建者或空间管理者可以删除集合");
      const mode = b.mode === "purge" ? "purge" : "keep";
      if (mode === "purge") {
        const docs = Object.keys(c.items || {}).filter((id) => rooms.records[id] && !rooms.records[id].deleted);
        discardDocs(u, s.id, docs);
      }
      delete dbc()[c.id];
    } else throw Error("未知集合操作");
    return {};
  }

  return { list, act, detachDoc };
}

import fs from "node:fs";
import { randomBytes } from "node:crypto";
const token = () => randomBytes(24).toString("hex");
const valid = (id) => typeof id === "string" && /^[a-f0-9]{48}$/.test(id);
export function accessControl(dir, wss) {
  const file = dir + "/permissions.json";
  const records = fs.existsSync(file)
    ? JSON.parse(fs.readFileSync(file, "utf8"))
    : {};
  const invitations = new Map();
  function indexInvitations() {
    invitations.clear();
    for (const [id, room] of Object.entries(records))
      for (const key of Object.keys(room.links)) invitations.set(key, id);
  }
  indexInvitations();
  function save() {
    indexInvitations();
    fs.writeFileSync(file + ".tmp", JSON.stringify(records), { mode: 0o600 });
    fs.renameSync(file + ".tmp", file);
  }
  function create(
    id,
    legacy = false,
    space,
    title,
    creator,
    createdBy,
    visibility = "personal",
    guide,
  ) {
    const owner = token(),
      edit = legacy ? id : token();
    records[id] = {
      guide,
      owner,
      creator,
      space,
      title,
      ...(space && createdBy
        ? {
            createdBy,
            visibility: visibility === "collab" ? "collab" : "personal",
          }
        : {}),
      links: space
        ? {}
        : {
            [edit]: {
              role: "editor",
              label: legacy ? "原编辑链接" : "默认编辑链接",
            },
          },
    };
    save();
    return { id, edit: space ? undefined : edit };
  }
  for (const id of fs.readdirSync(dir))
    if (valid(id) && !records[id]) create(id, true);

  let accounts;
  function find(key) {
    if (!valid(key)) return;
    if (records[key])
      return { id: key, room: records[key], link: records[key].links[key] };
    const id = invitations.get(key);
    if (id) return { id, room: records[id], link: records[id].links[key] };
  }
  function resolve(key, req) {
    const entry = find(key);
    if (!entry) return;
    const { room, id, link } = entry,
      u = accounts.user(req),
      m = accounts.member(room.space, u);
    // Online documents created after the personal/collaboration split start
    // private. Older workspace documents keep their workspace-wide access.
    const personal = Boolean(
      room.space &&
        room.createdBy &&
        room.visibility === "personal",
    );
    const docOwner = Boolean(u && room.createdBy && room.createdBy === u.id);
    const visibleMember = m && (!personal || docOwner) ? m : undefined;
    const localOwner =
      room.creator && key === id && room.creator === browserKey(req);
    if (room.deleted) return;
    if (personal && !localOwner && !docOwner) {
      // A private document is never exposed by a guessed document id or by
      // membership. Only the owner, or someone the owner explicitly invited
      // with a separate link, can open it.
      if (key === id || !link) return;
      if (!u && (link.login ?? true)) return;
      return {
        id,
        role: u || link.login === false ? link.role : "viewer",
        manage: false,
        space: undefined,
        owner: false,
        visibility: "personal",
        exportable:
          (!!u || link.login === false) && link.exportable !== false,
      };
    }
    const manage = Boolean(
      localOwner ||
        (visibleMember &&
          (visibleMember.manage ||
            (personal && docOwner && visibleMember.edit))) ||
        (!personal && accounts.recovered(req, id, room.space)),
    );
    if (!u && !manage && (link?.login ?? Boolean(room.space))) return;
    if (!link && !visibleMember && !manage) return;
    const role = localOwner
      ? "owner"
      : visibleMember
        ? visibleMember.edit
          ? visibleMember.manage || (personal && docOwner)
            ? "owner"
            : "editor"
          : "viewer"
        : (u || room.creator || link?.login === false) && link
          ? link.role
          : "viewer";
    return {
      id,
      role,
      manage,
      space: visibleMember ? room.space : undefined,
      owner: docOwner,
      visibility: personal ? "personal" : room.space ? "collab" : undefined,
      exportable:
        manage ||
        !!visibleMember ||
        (!!(u || room.creator || link?.login === false) &&
          !!link &&
          link.exportable !== false),
    };
  }
  function manage(req, res) {
    res.setHeader("Cache-Control", "no-store");
    const key = req.headers["x-room-key"],
      access = resolve(key, req);
    if (!access)
      return res
        .writeHead(
          (find(key)?.link?.login ?? find(key)?.room.space) &&
            !accounts.user(req)
            ? 401
            : 403,
        )
        .end();
    const { id, role } = access;
    const links = records[id].links;
    const action = req.headers["x-room-action"];
    if (action) {
      if (!access.manage) return res.writeHead(403).end();
      const target = req.headers["x-link"],
        next = req.headers["x-role"];
      if (action === "remove" && valid(target) && links[target])
        delete links[target];
      else if (action === "export" && valid(target) && links[target])
        links[target].exportable = req.headers["x-export"] === "1";
      else if (
        ["viewer", "commenter", "editor"].includes(next) &&
        action === "create" &&
        Object.keys(links).length < 100
      ) {
        let label;
        try {
          label = decodeURIComponent(req.headers["x-label"] || "")
            .trim()
            .slice(0, 40);
        } catch {
          return res.writeHead(400).end();
        }
        links[token()] = { role: next, label: label || "邀请链接" };
      } else if (
        action === "change" &&
        valid(target) &&
        links[target] &&
        ["viewer", "commenter", "editor"].includes(next)
      ) {
        links[target].role = next;
        if (["0", "1"].includes(req.headers["x-login"]))
          links[target].login = req.headers["x-login"] === "1";
        if (["0", "1"].includes(req.headers["x-export"]))
          links[target].exportable = req.headers["x-export"] === "1";
      } else return res.writeHead(400).end();
      save();
      for (const ws of wss.clients)
        if (ws.invitation === target && target) {
          ws.denied = true;
          ws.close(4003, "permission changed");
        }
    }
    const u = accounts.user(req);
    if (u && !access.space && links[key]) accounts.remember(u, key);
    res.setHeader("Content-Type", "application/json");
    res.end(
      JSON.stringify({
        id,
        local: !!records[id].creator,
        manage: access.manage,
        space: access.space,
        owner: access.owner,
        visibility: access.visibility,
        account: accounts.view(u),
        role,
        exportable: access.exportable !== false,
        links: access.manage ? links : undefined,
      }),
    );
  }
  return {
    create,
    resolve,
    manage,
    records,
    find,
    save,
    connect(a) {
      accounts = a;
    },
  };
}

export function browserKey(req) {
  return req.headers.cookie?.match(
    /(?:^|; *)ink_browser=([a-f0-9]{48})(?:;|$)/,
  )?.[1];
}

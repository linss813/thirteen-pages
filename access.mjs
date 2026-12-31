import fs from "node:fs";
import { randomBytes } from "node:crypto";
const token = () => randomBytes(24).toString("hex");
const valid = (id) => typeof id === "string" && /^[a-f0-9]{48}$/.test(id);
export function accessControl(dir, wss) {
  const file = dir + "/permissions.json";
  const records = fs.existsSync(file)
    ? JSON.parse(fs.readFileSync(file, "utf8"))
    : {};
  function save() {
    fs.writeFileSync(file + ".tmp", JSON.stringify(records), { mode: 0o600 });
    fs.renameSync(file + ".tmp", file);
  }
  function create(id, legacy = false) {
    const owner = token(),
      edit = legacy ? id : token();
    records[id] = {
      owner,
      links: {
        [edit]: {
          role: "editor",
          label: legacy ? "原编辑链接" : "默认编辑链接",
        },
      },
    };
    save();
    return { id, owner, edit };
  }
  for (const id of fs.readdirSync(dir))
    if (valid(id) && !records[id]) create(id, true);
  function resolve(key) {
    if (!valid(key)) return;
    for (const [id, room] of Object.entries(records)) {
      if (room.owner === key) return { id, role: "owner" };
      if (room.links[key]) return { id, role: room.links[key].role };
    }
  }
  function manage(req, res) {
    res.setHeader("Cache-Control", "no-store");
    const key = req.headers["x-room-key"],
      access = resolve(key);
    if (!access) return res.writeHead(403).end();
    const { id, role } = access;
    const links = records[id].links;
    const action = req.headers["x-room-action"];
    if (action) {
      if (role !== "owner") return res.writeHead(403).end();
      const target = req.headers["x-link"],
        next = req.headers["x-role"];
      if (action === "remove" && valid(target) && links[target])
        delete links[target];
      else if (
        ["viewer", "editor"].includes(next) &&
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
        ["viewer", "editor"].includes(next)
      )
        links[target].role = next;
      else return res.writeHead(400).end();
      save();
      for (const ws of wss.clients)
        if (ws.invitation === target && target) {
          ws.denied = true;
          ws.close(4003, "permission changed");
        }
    }
    res.setHeader("Content-Type", "application/json");
    res.end(
      JSON.stringify({
        id: role === "owner" ? id : undefined,
        role,
        links: role === "owner" ? links : undefined,
      }),
    );
  }
  return { create, resolve, manage };
}

import net from "node:net";
import { deployment } from "./deployment.mjs";
import { accounts } from "./accounts.mjs";
import { pageRegion, proxyListener } from "./region.mjs";
import { accessControl, browserKey } from "./access.mjs";
import http from "node:http";
import fs from "node:fs";
import { homedir } from "node:os";
import { randomBytes } from "node:crypto";
import { WebSocketServer } from "ws";
import sirv from "sirv";
import { createRequire } from "node:module";
const Y = createRequire(import.meta.url)("yjs");
import {
  docs as activeDocs,
  setupWSConnection,
  setPersistence,
} from "y-websocket/bin/utils";

const dir = process.env.INK_ROOMS || homedir() + "/.config/inkleaf/rooms";
const publicURLFile = dir + "/public-url";
if (!process.env.INK_PUBLIC_URL && fs.existsSync(publicURLFile))
  process.env.INK_PUBLIC_URL = fs.readFileSync(publicURLFile, "utf8").trim();
const config = deployment(process.env);
fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
const metadata = (doc) => {
  const emoji = doc.getMap("meta").get("emoji");
  return {
    title: doc.getText("title").toString().slice(0, 200),
    emoji:
      typeof emoji === "string" && emoji.trim()
        ? emoji.slice(0, 32)
        : "📄",
  };
};
const save = (id, doc) => {
  const record = acl.records[id],
    { title, emoji } = metadata(doc);
  if (record && (record.title !== title || record.emoji !== emoji)) {
    record.title = title;
    record.emoji = emoji;
    acl.save();
  }
  const path = dir + "/" + id;
  fs.writeFileSync(path + ".tmp", Y.encodeStateAsUpdate(doc), { mode: 0o600 });
  fs.renameSync(path + ".tmp", path);
};
setPersistence({
  bindState(id, doc) {
    Y.applyUpdate(doc, fs.readFileSync(dir + "/" + id));
    let timer;
    doc.on("update", () => {
      timer ??= setTimeout(() => {
        timer = undefined;
        save(id, doc);
      }, 300);
    });
    doc.on("destroy", () => clearTimeout(timer));
  },
  async writeState(id, doc) {
    save(id, doc);
  },
});
const files = sirv(process.env.INK_SITE || "dist/site", {
  dev: true,
  gzip: true,
  etag: true,
  setHeaders(res, path) {
    if (/[-.][a-zA-Z0-9_-]{8}\.(js|css)(\.gz)?$/.test(path))
      res.setHeader("Cache-Control", "public,max-age=31536000,immutable");
  },
});
const same = (req) =>
  req.headers.origin === "http://" + req.headers.host ||
  req.headers.origin === "https://" + req.headers.host;
let count = 0;
setInterval(() => (count = 0), 60000).unref();
export const server = http.createServer(async (req, res) => {
  res.setHeader("Referrer-Policy", "no-referrer");
  if (
    ["/", "/index.html"].includes(req.url.split("?")[0]) &&
    ["GET", "HEAD"].includes(req.method)
  ) {
    let page;
    try {
      page = fs.readFileSync(
        (process.env.INK_SITE || "dist/site") + "/index.html",
        "utf8",
      );
    } catch {
      return res.writeHead(503, { "Retry-After": "1" }).end();
    }
    res.writeHead(200, {
      "Content-Type": "text/html; charset=utf-8",
      "Cache-Control": "private, no-store",
    });
    return res.end(
      page.replace(
        "<html ",
        '<html data-share="' +
          config.share +
          '" data-lan="' +
          (req.socket.lan ? config.lan.origin : "") +
          '" data-country="' +
          pageRegion(req.socket) +
          '" ',
      ),
    );
  }
  if (req.url === "/collab/search") {
    const u = auth.user(req),
      space = req.headers["x-space"];
    if (!same(req) || req.method !== "POST" || !u || !auth.member(space, u))
      return res.writeHead(403).end();
    res.setHeader("Cache-Control", "no-store");
    try {
      const term = decodeURIComponent(req.headers["x-query"] || "")
        .trim()
        .toLowerCase();
      if (!term || term.length > 256) throw Error();
      const view = auth.view(u),
        items = [
          ...view.spaces.find((x) => x.id === space).docs,
          ...view.external,
        ];
      const hits = [];
      for (const item of items) {
        if (res.destroyed) return;
        const access = acl.resolve(item.id, req);
        if (!access) continue;
        if (item.title.toLowerCase().includes(term)) {
          hits.push(item);
          continue;
        }
        const live = activeDocs.get(access.id);
        const doc = live || new Y.Doc();
        try {
          if (!live)
            Y.applyUpdate(
              doc,
              await fs.promises.readFile(dir + "/" + access.id),
            );
          const text = searchText(doc.getXmlFragment("document"));
          const at = text.toLowerCase().indexOf(term);
          if (at >= 0)
            hits.push({
              ...item,
              snippet: text.slice(Math.max(0, at - 16), at + term.length + 32),
            });
        } finally {
          if (!live) doc.destroy();
        }
      }
      return res.end(
        JSON.stringify(hits.filter((item) => acl.resolve(item.id, req))),
      );
    } catch {
      return res.writeHead(400).end();
    }
  }
  if (req.url === "/collab/account")
    return same(req) && req.method === "POST"
      ? auth.handle(req, res)
      : res.writeHead(403).end();
  if (req.url === "/collab/comment") {
    const key = req.headers["x-room-key"];
    const access = acl.resolve(key, req);
    if (!same(req) || req.method !== "POST" || access?.role !== "commenter")
      return res.writeHead(403).end();
    try {
      const chunks = [];
      let size = 0;
      for await (const chunk of req) {
        if ((size += chunk.length) > 12000) return res.writeHead(413).end();
        chunks.push(chunk);
      }
      const { name, body, thread, block, quote } = JSON.parse(
        Buffer.concat(chunks).toString(),
      );
      if (acl.resolve(key, req)?.role !== "commenter")
        return res.writeHead(403).end();
      const doc = activeDocs.get(access.id);
      if (
        !doc ||
        typeof name !== "string" ||
        typeof body !== "string" ||
        !body.trim() ||
        body.length > 1000
      )
        throw Error();
      const item = {
        name: name.slice(0, 60),
        body: body.trim(),
        time: Date.now(),
      };
      const comments = doc.getMap("discussion"),
        id = randomBytes(16).toString("hex");
      if (thread) {
        if (typeof thread !== "string" || comments.get(thread)?.done !== false)
          throw Error();
        doc.getMap("replies").set(id, { ...item, thread });
      } else {
        if (typeof block !== "string" || !block || block.length > 200)
          throw Error();
        comments.set(id, {
          ...item,
          block,
          quote: typeof quote === "string" ? quote.slice(0, 500) : "",
          done: false,
        });
      }
      return res.writeHead(204).end();
    } catch {
      return res.writeHead(400).end();
    }
  }
  if (req.url === "/collab/access")
    return req.method === "POST" && same(req)
      ? acl.manage(req, res)
      : res.writeHead(403).end();
  if (req.url !== "/collab") return files(req, res);
  if (
    req.method !== "POST" ||
    !same(req) ||
    req.headers["content-type"] !== "application/octet-stream"
  )
    return res.writeHead(403).end();
  // A folder/ZIP import creates one document per request. Keep a ceiling on
  // bursts, but leave enough room for the importer's 3000-document limit.
  if (++count > 3000) return res.writeHead(429).end();
  const doc = new Y.Doc();
  try {
    const chunks = [];
    let bytes = 0;
    for await (const chunk of req) {
      if ((bytes += chunk.length) > 16777216) return res.writeHead(413).end();
      chunks.push(chunk);
    }
    Y.applyUpdate(doc, Buffer.concat(chunks));
    if (!doc.getXmlFragment("document").length) throw Error();
    const local = req.headers["x-space"] === "local";
    const space = local ? undefined : req.headers["x-space"];
    const creator = local
      ? browserKey(req) || randomBytes(24).toString("hex")
      : undefined;
    if (local && !browserKey(req))
      res.setHeader(
        "Set-Cookie",
        "ink_browser=" +
          creator +
          "; Path=/collab; Max-Age=31536000; HttpOnly; SameSite=Lax" +
          (req.headers.origin.startsWith("https:") ? "; Secure" : ""),
      );
    const owner = local ? undefined : auth.user(req);
    if (!local && !auth.member(space, owner)?.edit)
      return res.writeHead(403).end();
    const zone = req.headers["x-zone"] === "collab" ? "collab" : "personal";
    const folder =
      typeof req.headers["x-folder"] === "string"
        ? req.headers["x-folder"].trim()
        : "";
    if (!local && folder && !auth.canPlace(owner, space, zone, folder))
      return res.writeHead(400).end();
    const guide = req.headers["x-guide"] === "1" ? zone : undefined;
    if (guide) {
      const target = owner && auth.view(owner).spaces.find(s => s.id === space);
      if (!target?.owner) return res.writeHead(403).end();
      if (!target.pendingGuides?.includes(zone)) return res.writeHead(204).end();
    }
    const id = randomBytes(24).toString("hex");
    save(id, doc);
    const created = acl.create(
      id,
      false,
      space,
      metadata(doc).title,
      creator,
      owner?.id,
      zone,
      guide,
    );
    const record = acl.records[id];
    record.emoji = metadata(doc).emoji;
    acl.save();
    if (!local && folder) auth.place(owner, space, id, zone, folder);
    res
      .writeHead(201, {
        "Cache-Control": "no-store",
        "Content-Type": "application/json",
      })
      .end(JSON.stringify(created));
  } catch {
    res.writeHead(400).end();
  } finally {
    doc.destroy();
  }
});
const wss = new WebSocketServer({
  noServer: true,
  perMessageDeflate: {
    serverNoContextTakeover: true,
    clientNoContextTakeover: true,
    threshold: 2048,
  },
  maxPayload: 25165824,
});
const acl = accessControl(dir, wss);
const auth = accounts(dir, wss, acl);
acl.connect(auth);
// Fill icon metadata for rooms created before icons were stored server-side.
for (const [id, record] of Object.entries(acl.records)) {
  if (record.deleted || !fs.existsSync(dir + "/" + id)) continue;
  const doc = new Y.Doc();
  try {
    Y.applyUpdate(doc, fs.readFileSync(dir + "/" + id));
    const { emoji } = metadata(doc);
    if (record.emoji !== emoji) {
      record.emoji = emoji;
      acl.save();
    }
  } catch {
    // Unreadable legacy files keep the default icon and title.
  } finally {
    doc.destroy();
  }
}
server.on("upgrade", (req, socket, head) => {
  const [path, query] = req.url.split("?");
  const key = /^\/collab\/([a-f0-9]{48})$/.exec(path)?.[1];
  const expected = new URLSearchParams(query).get("role");
  const access = acl.resolve(key, req);
  if (!same(req) || !key) return socket.destroy();
  wss.handleUpgrade(req, socket, head, (ws) => {
    if (
      !access ||
      !fs.existsSync(dir + "/" + access.id) ||
      (expected && access.role !== expected)
    )
      return ws.close(4003, "permission changed");
    ws.roomId = access.id;
    ws.invitation = key;
    const identity = auth.user(req)?.id;
    ws.invalid = () => {
      const next = acl.resolve(key, req);
      return (
        auth.user(req)?.id !== identity ||
        next?.role !== access.role ||
        next.manage !== access.manage ||
        next.space !== access.space
      );
    };

    setupWSConnection(ws, req, { docName: access.id });
    // Only awareness and Yjs sync step 1 are read-only. Never forward viewer updates.
    const [receive] = ws.listeners("message");
    ws.off("message", receive);
    ws.on("message", (data) => {
      if (ws.denied || ws.invalid()) return;
      const bytes = new Uint8Array(data);
      if (
        (access.role === "viewer" || access.role === "commenter") &&
        !(bytes[0] === 1 || (bytes[0] === 0 && bytes[1] === 0))
      )
        return;
      receive(data);
    });
  });
});
server.listen(config.port, "127.0.0.1");
if (config.lan)
  net
    .createServer((socket) => {
      socket.lan = true;
      server.emit("connection", socket);
    })
    .listen(config.port, config.lan.hostname);

if (process.env.INK_PROXY_PORT || !process.env.PORT)
  proxyListener(server, Number(process.env.INK_PROXY_PORT || 18142));

function searchText(node) {
  if (node instanceof Y.XmlText)
    return node
      .toDelta()
      .map((part) => (typeof part.insert === "string" ? part.insert : ""))
      .join("");
  const attrs = node.getAttributes?.() || {};
  return [
    attrs.title,
    attrs.description,
    attrs.caption,
    attrs.url,
    attrs.source,
    ...node.toArray().map(searchText),
  ]
    .filter(Boolean)
    .join(" ");
}

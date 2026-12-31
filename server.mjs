import { pageRegion, proxyListener } from "./region.mjs";
import { accessControl } from "./access.mjs";
import http from "node:http";
import fs from "node:fs";
import { homedir } from "node:os";
import { randomBytes } from "node:crypto";
import { WebSocketServer } from "ws";
import sirv from "sirv";
import { createRequire } from "node:module";
const Y = createRequire(import.meta.url)("yjs");
import { setupWSConnection, setPersistence } from "y-websocket/bin/utils";

const dir = process.env.INK_ROOMS || homedir() + "/.config/inkleaf/rooms";
fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
const save = (id, doc) => {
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
    const page = fs.readFileSync(
      (process.env.INK_SITE || "dist/site") + "/index.html",
      "utf8",
    );
    res.writeHead(200, {
      "Content-Type": "text/html; charset=utf-8",
      "Cache-Control": "private, no-store",
    });
    return res.end(
      page.replace(
        "<html ",
        '<html data-country="' + pageRegion(req.socket) + '" ',
      ),
    );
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
  if (++count > 30) return res.writeHead(429).end();
  const doc = new Y.Doc();
  try {
    const chunks = [];
    let bytes = 0;
    for await (const chunk of req) {
      if ((bytes += chunk.length) > 4194304) return res.writeHead(413).end();
      chunks.push(chunk);
    }
    Y.applyUpdate(doc, Buffer.concat(chunks));
    if (!doc.getXmlFragment("document").length) throw Error();
    const id = randomBytes(24).toString("hex");
    save(id, doc);
    res
      .writeHead(201, {
        "Cache-Control": "no-store",
        "Content-Type": "application/json",
      })
      .end(JSON.stringify(acl.create(id)));
  } catch {
    res.writeHead(400).end();
  } finally {
    doc.destroy();
  }
});
const wss = new WebSocketServer({ noServer: true, maxPayload: 8388608 });
const acl = accessControl(dir, wss);
server.on("upgrade", (req, socket, head) => {
  const [path, query] = req.url.split("?");
  const key = /^\/collab\/([a-f0-9]{48})$/.exec(path)?.[1];
  const expected = new URLSearchParams(query).get("role");
  const access = acl.resolve(key);
  if (!same(req) || !key) return socket.destroy();
  wss.handleUpgrade(req, socket, head, (ws) => {
    if (
      !access ||
      !fs.existsSync(dir + "/" + access.id) ||
      (expected && access.role !== expected)
    )
      return ws.close(4003, "permission changed");
    ws.invitation = key;
    setupWSConnection(ws, req, { docName: access.id });
    // Only awareness and Yjs sync step 1 are read-only. Never forward viewer updates.
    const [receive] = ws.listeners("message");
    ws.off("message", receive);
    ws.on("message", (data) => {
      if (ws.denied) return;
      const bytes = new Uint8Array(data);
      if (
        access.role === "viewer" &&
        !(bytes[0] === 1 || (bytes[0] === 0 && bytes[1] === 0))
      )
        return;
      receive(data);
    });
  });
});
server.listen(Number(process.env.PORT || 18141), "127.0.0.1");

if (process.env.INK_PROXY_PORT || !process.env.PORT)
  proxyListener(server, Number(process.env.INK_PROXY_PORT || 18142));

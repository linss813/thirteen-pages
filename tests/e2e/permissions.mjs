import { WebsocketProvider } from "y-websocket";
import { WebSocket } from "ws";
import * as Y from "yjs";
import assert from "node:assert/strict";
const origin = process.env.URL || "http://127.0.0.1:18141";
const seed = new Y.Doc();
seed.getXmlFragment("document").insert(0, [new Y.XmlText("sample")]);
const res = await fetch(origin + "/collab", {
  method: "POST",
  headers: { origin, "Content-Type": "application/octet-stream" },
  body: Y.encodeStateAsUpdate(seed),
});
const { owner, edit } = await res.json();
const response = await fetch(origin + "/collab/access", {
  method: "POST",
  headers: {
    origin,
    "X-Room-Key": owner,
    "X-Room-Action": "create",
    "X-Role": "viewer",
  },
});
const viewer = Object.entries((await response.json()).links).find(
  ([, v]) => v.role === "viewer",
)[0];
const clients = [];
async function connect(key) {
  const doc = new Y.Doc();
  const ws = new WebsocketProvider(
    origin.replace("http", "ws") + "/collab",
    key,
    doc,
    {
      disableBc: true,
      WebSocketPolyfill: class extends WebSocket {
        constructor(url) {
          super(url, { origin });
        }
      },
    },
  );
  clients.push(ws);
  await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(Error("sync timeout")), 4000);
    ws.once("sync", () => {
      clearTimeout(timer);
      resolve();
    });
  });
  return doc.getMap("meta");
}
try {
  const view = await connect(viewer),
    writer = await connect(edit);
  view.set("readonly", "ignored");
  writer.set("editable", "accepted");
  await new Promise((r) => setTimeout(r, 350));
  const verify = await connect(owner);
  assert.equal(verify.get("readonly"), undefined);
  assert.equal(verify.get("editable"), "accepted");
  assert.equal(view.get("editable"), "accepted");
  console.log("server enforces read-only and syncs writer changes");
} finally {
  for (const c of clients) {
    c.destroy();
    c.doc.destroy();
  }
  seed.destroy();
}

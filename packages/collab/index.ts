import * as Y from "yjs";
import {
  Awareness,
  applyAwarenessUpdate,
  encodeAwarenessUpdate,
} from "y-protocols/awareness";
import { CollaborationExtension } from "@blocknote/core/yjs";
export async function localRoom(
  room: string,
  user: { name: string; color: string },
): Promise<{
  extension: ReturnType<typeof CollaborationExtension>;
  destroy: () => void;
}> {
  const channel = new BroadcastChannel("ink:" + room),
    doc = new Y.Doc(),
    awareness = new Awareness(doc);
  const send = (kind: string, data?: Uint8Array) =>
    channel.postMessage({ kind, data });
  doc.on("update", (data, origin) => {
    if (origin !== channel) send("update", data);
  });
  awareness.on("update", ({ added, updated, removed }: any, origin: any) => {
    if (origin !== channel)
      send(
        "presence",
        encodeAwarenessUpdate(awareness, [...added, ...updated, ...removed]),
      );
  });
  channel.onmessage = ({ data: { kind, data } }) => {
    if (kind === "sync") {
      send("update", Y.encodeStateAsUpdate(doc));
      send("presence", encodeAwarenessUpdate(awareness, [doc.clientID]));
    }
    if (kind === "update") Y.applyUpdate(doc, data, channel);
    if (kind === "presence") applyAwarenessUpdate(awareness, data, channel);
  };
  send("sync");
  await new Promise((r) => setTimeout(r, 220));
  return {
    extension: CollaborationExtension({
      fragment: doc.getXmlFragment("document"),
      provider: { awareness },
      user,
    }),
    destroy() {
      awareness.destroy();
      doc.destroy();
      channel.close();
    },
  };
}

import { WebsocketProvider } from "y-websocket";
export function onlineRoom(
  server: string,
  id: string,
  user: { name: string; color: string },
  role?: "owner" | "editor" | "viewer" | "commenter",
  warm?: { socket: WebSocket; messages: MessageEvent[]; timer: number },
): {
  doc: Y.Doc;
  provider: WebsocketProvider;
  extension: ReturnType<typeof CollaborationExtension>;
  destroy: () => void;
} {
  const doc = new Y.Doc();
  const provider = new WebsocketProvider(server, id, doc, {
    // Hand the authenticated connection to y-websocket once. Reconnects use a fresh socket.
    WebSocketPolyfill: warm
      ? new Proxy(WebSocket, {
          construct(target, args) {
            const first = warm;
            warm = undefined;
            if (!first) return Reflect.construct(target, args);
            clearTimeout(first.timer);
            const ws = first.socket;
            if (ws.readyState >= 2) return Reflect.construct(target, args);
            if (ws.readyState === WebSocket.OPEN)
              queueMicrotask(() => {
                if (ws.readyState !== WebSocket.OPEN) return;
                ws.dispatchEvent(new Event("open"));
                for (const event of first.messages)
                  ws.onmessage?.call(ws, event);
              });
            return ws;
          },
        })
      : WebSocket,
    disableBc: true,
    params: role ? { role } : {},
  });
  provider.awareness.setLocalStateField("user", user);
  const extension = CollaborationExtension({
    fragment: doc.getXmlFragment("document"),
    provider,
    user,
  });
  return {
    doc,
    provider,
    extension,
    destroy() {
      provider.destroy();
      doc.destroy();
    },
  };
}

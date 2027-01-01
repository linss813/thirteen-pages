import net from "node:net";
import geo from "geoip-country";

// Accept PROXY v1 only on the loopback listener dedicated to frpc.
// The normal HTTP listener never trusts user-provided forwarding headers.
export function proxyListener(server, port) {
  const proxy = net.createServer((socket) => {
    socket.setTimeout(10000, () => socket.destroy());
    let buffer = Buffer.alloc(0);
    function read(chunk) {
      buffer = Buffer.concat([buffer, chunk]);
      const end = buffer.indexOf("\r\n");
      if (end < 0) {
        if (buffer.length > 108) socket.destroy();
        return;
      }
      const [signature, kind, source] = buffer
        .subarray(0, end)
        .toString("ascii")
        .split(" ");
      if (
        end > 106 ||
        signature !== "PROXY" ||
        !["TCP4", "TCP6"].includes(kind) ||
        !net.isIP(source)
      )
        return socket.destroy();
      socket.removeListener("data", read);
      socket.setTimeout(0);
      socket.inkProxy = true;
      socket.inkCountry = geo.lookup(source)?.country;
      socket.pause();
      if (buffer.length > end + 2) socket.unshift(buffer.subarray(end + 2));
      server.emit("connection", socket);
      socket.resume();
    }
    socket.on("error", () => socket.destroy());
    socket.on("data", read);
  });
  proxy.listen(port, "127.0.0.1");
}
export function pageRegion(socket) {
  const region = socket.inkCountry || geo.lookup(socket.remoteAddress)?.country;
  return /^[A-Z]{2}$/.test(region) ? region : "";
}

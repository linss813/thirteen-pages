const { app, BrowserWindow, dialog, shell } = require("electron");
const path = require("node:path");
const fs = require("node:fs");
const root = path.resolve(
  process.execPath,
  process.platform === "darwin" ? "../../../.." : "..",
);
const data = path.join(root, "ThirteenPagesData");
try {
  fs.mkdirSync(data, { recursive: true, mode: 0o700 });
  fs.accessSync(data, fs.constants.W_OK);
  app.setPath("userData", data);
  app.setPath("sessionData", path.join(data, "Profile"));
} catch {
  dialog.showErrorBox("十三页", "请将整个软件包解压至可写文件夹后启动。");
  app.exit(1);
}
let win;
if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.on("second-instance", () => {
    win?.restore();
    win?.focus();
  });
  app.on("window-all-closed", () => app.quit());
  app
    .whenReady()
    .then(async () => {
      process.env.PORT = "18713";
      delete process.env.INK_PROXY_PORT;
      process.env.INK_ROOMS = path.join(data, "rooms");
      process.env.INK_SITE = path.join(__dirname, "site");
      const { server } = await import("./server.mjs");
      if (!server.listening)
        await require("node:events").once(server, "listening");
      const origin = "http://127.0.0.1:18713";
      win = new BrowserWindow({
        width: 1280,
        height: 850,
        minWidth: 720,
        minHeight: 480,
        autoHideMenuBar: true,
        webPreferences: {
          sandbox: true,
          contextIsolation: true,
          nodeIntegration: false,
        },
      });
      const external = (url) => {
        if (/^https?:\/\//i.test(url)) shell.openExternal(url);
      };
      win.webContents.setWindowOpenHandler(({ url }) => {
        external(url);
        return { action: "deny" };
      });
      win.webContents.on("will-navigate", (event, url) => {
        if (new URL(url).origin !== origin) {
          event.preventDefault();
          external(url);
        }
      });
      win.webContents.session.setPermissionRequestHandler(
        (_wc, permission, cb) => cb(permission === "fullscreen"),
      );
      await win.loadURL(origin);
      if (process.argv.includes("--smoke-test")) {
        const ready = await win.webContents.executeJavaScript(
          "new Promise(resolve=>{let n=0;const t=setInterval(()=>{if(document.querySelector('#top')||++n>100){clearInterval(t);resolve(!!document.querySelector('#top'))}},100)})",
        );
        console.log("Workspace ready", ready);
        app.exit(ready ? 0 : 1);
      }
    })
    .catch((err) => {
      dialog.showErrorBox("十三页", String(err));
      app.exit(1);
    });
}

const {
  app,
  BrowserWindow,
  Menu,
  dialog,
  shell,
  ipcMain,
} = require("electron");
const path = require("node:path");
const fs = require("node:fs");
const cfg = require("./config.cjs");

const LOCAL_ORIGIN = "http://127.0.0.1:18713";
const SMOKE = process.argv.includes("--smoke-test");

function buildChannel() {
  try {
    const meta = JSON.parse(
      fs.readFileSync(path.join(__dirname, "package.json"), "utf8"),
    );
    return meta.thirteenPagesChannel === "installed" ? "installed" : "portable";
  } catch {
    return "portable";
  }
}

const installed = buildChannel() === "installed";
const paths = cfg.resolveDesktopPaths({
  installed,
  execPath: process.execPath,
  platform: process.platform,
  appData: app.getPath("appData"),
});

let win = null;
let setupWindow = null;
let currentState = { mode: "unset" };
let setupInfo = { error: "", current: "" };
let switching = false;
let relaunching = false;
let legacyLocal = false;
let dataReady = false;

try {
  fs.mkdirSync(paths.baseDirectory, { recursive: true, mode: 0o700 });
  fs.accessSync(paths.baseDirectory, fs.constants.W_OK);
  fs.mkdirSync(paths.profileDirectory, { recursive: true, mode: 0o700 });
  app.setPath("userData", paths.baseDirectory);
  app.setPath("sessionData", paths.profileDirectory);
  // Before server.txt existed, portable builds always used the embedded
  // server. Keep those existing local documents working without a migration.
  legacyLocal =
    !installed && fs.existsSync(path.join(paths.baseDirectory, "rooms"));
  dataReady = true;
} catch (error) {
  dialog.showErrorBox(
    "十三页",
    installed
      ? "无法创建应用数据目录：" + paths.baseDirectory + "\n" + String(error)
      : "请将整个软件包解压至可写文件夹后启动。",
  );
  app.exit(1);
}

if (dataReady && !app.requestSingleInstanceLock()) {
  app.quit();
} else if (dataReady) {
  app.on("second-instance", () => {
    const active =
      setupWindow && !setupWindow.isDestroyed() ? setupWindow : win;
    if (active) {
      if (active.isMinimized()) active.restore();
      active.show();
      active.focus();
    }
  });
  app.on("window-all-closed", () => {
    if (!switching && !relaunching && !setupWindow) app.quit();
  });
  app
    .whenReady()
    .then(async () => {
      installMenu();
      installSetupHandlers();
      await boot();
    })
    .catch((error) => {
      dialog.showErrorBox("十三页", String(error));
      app.exit(1);
    });
}

function installMenu() {
  const settingsItem = {
    label: "服务器设置…",
    accelerator: "CmdOrCtrl+,",
    click: () => openSettings(),
  };
  const editMenu = {
    label: "编辑",
    submenu: [
      { role: "undo", label: "撤销" },
      { role: "redo", label: "重做" },
      { type: "separator" },
      { role: "cut", label: "剪切" },
      { role: "copy", label: "复制" },
      { role: "paste", label: "粘贴" },
      { role: "selectAll", label: "全选" },
    ],
  };
  const viewMenu = {
    label: "视图",
    submenu: [
      { role: "resetZoom", label: "实际大小" },
      { role: "zoomIn", label: "放大" },
      { role: "zoomOut", label: "缩小" },
      { type: "separator" },
      { role: "togglefullscreen", label: "切换全屏" },
    ],
  };
  const template =
    process.platform === "darwin"
      ? [
          {
            label: app.name,
            submenu: [
              { role: "about", label: "关于十三页" },
              settingsItem,
              { type: "separator" },
              { role: "hide", label: "隐藏十三页" },
              { role: "hideOthers", label: "隐藏其他" },
              { role: "unhide", label: "全部显示" },
              { type: "separator" },
              { role: "quit", label: "退出十三页" },
            ],
          },
          editMenu,
          viewMenu,
          {
            label: "窗口",
            submenu: [
              { role: "minimize", label: "最小化" },
              { role: "zoom", label: "缩放" },
              { role: "close", label: "关闭窗口" },
            ],
          },
        ]
      : [
          {
            label: "文件",
            submenu: [
              settingsItem,
              { type: "separator" },
              { role: "quit", label: "退出" },
            ],
          },
          editMenu,
          viewMenu,
        ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

function isSetupSender(event) {
  return Boolean(
    setupWindow &&
      !setupWindow.isDestroyed() &&
      event.sender === setupWindow.webContents,
  );
}

function setupState() {
  return {
    mode: currentState.mode,
    address:
      currentState.mode === "remote"
        ? currentState.origin
        : setupInfo.current || "",
    error: setupInfo.error,
    configPath: paths.configFile,
    installed,
    canCancel: Boolean(win && !win.isDestroyed()),
  };
}

function installSetupHandlers() {
  ipcMain.handle("setup:get-state", (event) => {
    return isSetupSender(event) ? setupState() : null;
  });
  ipcMain.handle("setup:submit", (event, choice) => {
    if (!isSetupSender(event)) return { ok: false, error: "无效的请求。" };
    try {
      if (
        !choice ||
        (choice.action !== "local" && choice.action !== "remote")
      ) {
        throw new cfg.DesktopConfigError("请选择连接服务器或仅本机使用。");
      }
      const nextMode = choice.action === "local" ? "local" : "remote";
      const nextOrigin =
        nextMode === "remote"
          ? cfg.normalizeServerAddress(choice.address)
          : null;
      const unchanged =
        win &&
        !win.isDestroyed() &&
        ((currentState.mode === "local" && nextMode === "local") ||
          (currentState.mode === "remote" &&
            nextOrigin === currentState.origin));
      if (unchanged) {
        setImmediate(() => {
          if (setupWindow && !setupWindow.isDestroyed()) setupWindow.close();
        });
        return { ok: true, restarting: false };
      }
      cfg.writeConfig(
        paths.configFile,
        nextMode === "local"
          ? { action: "local" }
          : { action: "remote", address: nextOrigin },
      );
      relaunching = true;
      setImmediate(() => {
        app.relaunch();
        app.exit(0);
      });
      return { ok: true, restarting: true };
    } catch (error) {
      return {
        ok: false,
        error:
          error instanceof cfg.DesktopConfigError
            ? error.message
            : "保存服务器设置失败：" + String(error.message || error),
      };
    }
  });
  ipcMain.handle("setup:cancel", (event) => {
    if (!isSetupSender(event)) return;
    if (setupWindow && !setupWindow.isDestroyed()) setupWindow.close();
  });
  ipcMain.handle("setup:open-config", async (event) => {
    if (!isSetupSender(event)) return { ok: false, error: "无效的请求。" };
    try {
      fs.mkdirSync(paths.baseDirectory, { recursive: true });
      if (fs.existsSync(paths.configFile)) {
        shell.showItemInFolder(paths.configFile);
      } else {
        const failure = await shell.openPath(paths.baseDirectory);
        if (failure) return { ok: false, error: failure };
      }
      return { ok: true };
    } catch (error) {
      return { ok: false, error: String(error.message || error) };
    }
  });
}

async function boot() {
  try {
    currentState = cfg.readConfig(paths.configFile);
  } catch (error) {
    let raw = "";
    try {
      raw = fs.readFileSync(paths.configFile, "utf8").trim();
    } catch {}
    currentState = { mode: "invalid" };
    openSettings({ error: error.message, current: raw });
    return;
  }
  if (currentState.mode === "unset") {
    if (legacyLocal) {
      currentState = { mode: "local", implicit: true };
    } else {
      openSettings();
      return;
    }
  }
  if (currentState.mode === "local") {
    try {
      await startLocalServer();
    } catch (error) {
      openSettings({
        error: "无法启动本机服务：" + String(error.message || error),
      });
      return;
    }
    await openMain(LOCAL_ORIGIN);
    return;
  }
  await openMain(currentState.origin);
}

let localServerStarted = false;
async function startLocalServer() {
  if (localServerStarted) return;
  process.env.PORT = "18713";
  delete process.env.INK_PROXY_PORT;
  process.env.INK_ROOMS = path.join(paths.baseDirectory, "rooms");
  process.env.INK_SITE = path.join(__dirname, "site");
  const { server } = await import("./server.mjs");
  if (!server.listening) {
    await require("node:events").once(server, "listening");
  }
  localServerStarted = true;
}

function openSettings(info = {}) {
  if (relaunching) return;
  setupInfo = {
    error: info.error || "",
    current:
      info.current !== undefined
        ? info.current
        : currentState.mode === "remote"
          ? currentState.origin
          : currentState.mode === "local"
            ? "local"
            : "",
  };
  if (setupWindow && !setupWindow.isDestroyed()) {
    setupWindow.show();
    setupWindow.focus();
    return;
  }
  setupWindow = new BrowserWindow({
    width: 720,
    height: 800,
    minWidth: 600,
    minHeight: 580,
    title: "十三页 · 服务器设置",
    show: false,
    backgroundColor: "#f4f0e8",
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, "preload.cjs"),
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
    },
  });
  setupWindow.once("ready-to-show", () => {
    if (setupWindow && !setupWindow.isDestroyed()) setupWindow.show();
  });
  setupWindow.on("closed", () => {
    setupWindow = null;
  });
  setupWindow.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
  setupWindow.webContents.on("will-navigate", (event, url) => {
    if (!url.startsWith("file://" + path.join(__dirname, "setup.html"))) {
      event.preventDefault();
    }
  });
  setupWindow
    .loadFile(path.join(__dirname, "setup.html"))
    .then(() => {
      if (SMOKE) runSmoke(setupWindow, "Setup ready", "#setup-form");
    })
    .catch((error) => {
      dialog.showErrorBox("十三页", "无法打开服务器设置：" + String(error));
      app.exit(1);
    });
}

async function openMain(origin) {
  const remote = origin !== LOCAL_ORIGIN;
  win = new BrowserWindow({
    width: 1280,
    height: 850,
    minWidth: 720,
    minHeight: 480,
    title: "十三页",
    show: false,
    backgroundColor: "#f6f1e7",
    autoHideMenuBar: false,
    webPreferences: {
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
    },
  });
  win.once("ready-to-show", () => {
    if (win && !win.isDestroyed()) win.show();
  });
  win.on("closed", () => {
    win = null;
  });
  const external = (url) => {
    if (/^https?:\/\//i.test(url)) shell.openExternal(url);
  };
  win.webContents.setWindowOpenHandler(({ url }) => {
    external(url);
    return { action: "deny" };
  });
  win.webContents.on("will-navigate", (event, url) => {
    let sameOrigin = false;
    try {
      sameOrigin = new URL(url).origin === origin;
    } catch {}
    if (!sameOrigin) {
      event.preventDefault();
      external(url);
    }
  });
  win.webContents.session.setPermissionRequestHandler(
    (_wc, permission, cb) => cb(permission === "fullscreen"),
  );
  try {
    await win.loadURL(origin);
  } catch (error) {
    if (relaunching) return;
    const failed = origin;
    if (win && !win.isDestroyed()) {
      switching = true;
      win.destroy();
      win = null;
      switching = false;
    }
    openSettings({
      error: `无法连接服务器 ${failed}。请检查地址是否正确、网络是否可用，或稍后重试。`,
      current: remote ? failed : "",
    });
    return;
  }
  if (SMOKE) {
    runSmoke(win, remote ? "Remote ready" : "Workspace ready", "#top");
  }
}

async function runSmoke(target, label, selector) {
  let ready = false;
  try {
    const script = `new Promise(resolve => {
      let n = 0;
      const timer = setInterval(() => {
        const found = !!document.querySelector(${JSON.stringify(selector)});
        if (found || ++n > 300) {
          clearInterval(timer);
          resolve(found);
        }
      }, 100);
    })`;
    ready = await target.webContents.executeJavaScript(script);
  } catch (error) {
    console.error("Smoke check failed:", String(error));
  }
  console.log(label, ready);
  app.exit(ready ? 0 : 1);
}

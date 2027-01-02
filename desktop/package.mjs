import fs from "node:fs";
import path from "node:path";
import { execFileSync as run, spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { createRequire } from "node:module";
import { pathToFileURL } from "node:url";

const hashes = {
  "darwin-arm64":
    "84f1ec67f762bcdefc201c230cbbf289259e9e095ff7327094f6a3c9776a9cb2",
  "darwin-x64":
    "f95e531c5e2c6ecc4f867b9b8f3e5d636115e4f4cd55b34acc74ff43e6119a5b",
  "win32-x64":
    "ecd177071a451c969516cc945187ea1c9dcd5c95804c852081e8d36a994c7600",
};
const version = "45.8.3";
const appVersion = "0.3.1";
const selectedArch = process.argv.slice(2).find((arg) => !arg.startsWith("--"));
const skipInstallers = process.argv.includes("--portable-only");

for (const arch of Object.keys(hashes)) {
  if (selectedArch && arch !== selectedArch) continue;
  const mac = arch.startsWith("darwin");
  const portable = buildApp(arch, false);
  const zip = path.resolve("dist/release", portable.folder + ".zip");
  fs.rmSync(zip, { force: true });
  run("zip", ["-q", "-1", "-r", "-y", zip, portable.folder], {
    cwd: path.dirname(portable.dir),
  });
  console.log(zip);
  if (skipInstallers) continue;
  const installed = buildApp(arch, true);
  console.log(mac ? buildDmg(installed) : buildWindowsInstaller(installed));
}

function buildApp(arch, installed) {
  const mac = arch.startsWith("darwin");
  const name = "electron-v" + version + "-" + arch + ".zip";
  const archive = "dist/runtime/" + name;
  fs.mkdirSync("dist/runtime", { recursive: true });
  fs.mkdirSync("dist/release", { recursive: true });
  if (!fs.existsSync(archive))
    run(
      "curl",
      [
        "-fSL",
        "--retry",
        "3",
        "https://github.com/electron/electron/releases/download/v" +
          version +
          "/" +
          name,
        "-o",
        archive,
      ],
      { stdio: "inherit" },
    );
  if (
    createHash("sha256").update(fs.readFileSync(archive)).digest("hex") !==
    hashes[arch]
  )
    throw Error("Invalid archive " + archive);

  // Portable and installed builds are separate app bundles: their channel
  // marker decides whether data lives beside the app or in appData.
  const folder =
    "ThirteenPages-0.3.1-" + arch + (installed ? "-installed" : "");
  const dir = path.resolve("dist/desktop", folder);
  if (fs.existsSync(path.join(dir, "ThirteenPagesData")))
    throw Error("Move user data out of build directory first: " + dir);
  fs.rmSync(dir, { recursive: true, force: true });
  fs.mkdirSync(dir, { recursive: true });
  run("unzip", ["-q", archive, "-d", dir]);
  const app = dir + "/Thirteen Pages.app";
  if (mac) {
    fs.renameSync(dir + "/Electron.app", app);
    for (const [key, value] of Object.entries({
      CFBundleName: "Thirteen Pages",
      CFBundleDisplayName: "十三页",
      CFBundleIdentifier: "com.linss813.thirteenpages",
      CFBundleShortVersionString: appVersion,
      CFBundleVersion: "4",
    }))
      run("plutil", [
        "-replace",
        key,
        "-string",
        value,
        app + "/Contents/Info.plist",
      ]);
  } else fs.renameSync(dir + "/electron.exe", dir + "/Thirteen Pages.exe");
  const resources = mac ? app + "/Contents/Resources" : dir + "/resources";
  fs.rmSync(resources + "/default_app.asar", { force: true });
  const dest = resources + "/app";
  fs.mkdirSync(dest, { recursive: true });
  fs.writeFileSync(
    dest + "/package.json",
    JSON.stringify({
      name: "thirteen-pages",
      version: appVersion,
      main: "main.cjs",
      thirteenPagesChannel: installed ? "installed" : "portable",
    }),
  );
  for (const file of [
    "desktop/main.cjs",
    "desktop/config.cjs",
    "desktop/preload.cjs",
    "desktop/setup.html",
    "server.mjs",
    "access.mjs",
    "accounts.mjs",
    "deployment.mjs",
  ])
    fs.copyFileSync(file, dest + "/" + path.basename(file));
  fs.writeFileSync(
    dest + "/region.mjs",
    'export const pageRegion=()=>"",proxyListener=()=>{};',
  );
  fs.cpSync(process.env.INK_BUILD_SITE || "dist/site", dest + "/site", {
    recursive: true,
  });
  const seen = new Set();
  function include(name, from) {
    const require = createRequire(pathToFileURL(from));
    let src;
    try {
      src = path.dirname(fs.realpathSync(require.resolve(name + "/package.json")));
    } catch {
      src = path.dirname(fs.realpathSync(require.resolve(name)));
      while (!fs.existsSync(src + "/package.json")) {
        if (path.dirname(src) === src) throw Error("Cannot locate " + name);
        src = path.dirname(src);
      }
    }
    const key = src + "->" + name;
    if (seen.has(key)) return;
    seen.add(key);
    const target = dest + "/node_modules/" + name;
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.cpSync(src, target, {
      recursive: true,
      filter: (p) => path.basename(p) !== "node_modules",
    });
    const meta = JSON.parse(fs.readFileSync(src + "/package.json"));
    for (const dep of Object.keys({
      ...meta.dependencies,
      ...meta.optionalDependencies,
    }))
      include(dep, src + "/package.json");
  }
  for (const dep of ["yjs", "y-websocket", "ws", "sirv", "nodemailer"])
    include(dep, path.resolve("package.json"));
  fs.copyFileSync("README.md", dir + "/README.md");
  if (mac) run("codesign", ["--force", "--deep", "--sign", "-", app]);
  return { arch, mac, installed, dir, folder, app };
}

function buildDmg(built) {
  const dmg = path.resolve(
    "dist/release",
    "ThirteenPages-0.3.1-" + built.arch + ".dmg",
  );
  const stage = path.resolve(
    "dist/desktop",
    ".dmg-stage-" + built.arch + "-installed",
  );
  fs.rmSync(stage, { recursive: true, force: true });
  fs.mkdirSync(stage, { recursive: true });
  run("ditto", [built.app, path.join(stage, "Thirteen Pages.app")]);
  fs.symlinkSync("/Applications", path.join(stage, "Applications"));
  fs.rmSync(dmg, { force: true });
  run(
    "hdiutil",
    [
      "create",
      "-quiet",
      "-volname",
      "十三页 " + appVersion,
      "-srcfolder",
      stage,
      "-ov",
      "-format",
      "UDZO",
      dmg,
    ],
    { stdio: "inherit" },
  );
  fs.rmSync(stage, { recursive: true, force: true });
  return dmg;
}

function buildWindowsInstaller(built) {
  const output = path.resolve(
    "dist/release",
    "ThirteenPages-0.3.1-" + built.arch + "-setup.exe",
  );
  const script = path.resolve("dist/desktop", ".installer-win32-x64.nsi");
  const source = built.dir.split(path.sep).join("/");
  fs.writeFileSync(
    script,
    "\uFEFF" +
      `Unicode true
ManifestDPIAware true
SetCompressor /SOLID lzma
Name "十三页"
Caption "十三页 v${appVersion} 安装程序"
BrandingText "十三页 · thirteen-pages"
OutFile "${output.replaceAll(path.sep, "/")}"
InstallDir "$LOCALAPPDATA\\Programs\\Thirteen Pages"
InstallDirRegKey HKCU "Software\\ThirteenPages" "InstallDir"
RequestExecutionLevel user

!include "MUI2.nsh"
!define MUI_ABORTWARNING
!define MUI_WELCOMEPAGE_TITLE "欢迎安装十三页"
!define MUI_WELCOMEPAGE_TEXT "这个向导将把十三页 v${appVersion} 安装到你的电脑。\\r\\n\\r\\n安装版会把文档、账号和登录状态保存在当前用户的应用数据目录中；卸载时不会删除这些数据。"
!define MUI_FINISHPAGE_RUN "$INSTDIR\\Thirteen Pages.exe"
!define MUI_FINISHPAGE_RUN_TEXT "启动十三页"
!insertmacro MUI_PAGE_WELCOME
!insertmacro MUI_PAGE_DIRECTORY
!insertmacro MUI_PAGE_INSTFILES
!insertmacro MUI_PAGE_FINISH
!insertmacro MUI_LANGUAGE "SimpChinese"
!insertmacro MUI_LANGUAGE "English"

Section "十三页" SecMain
  SectionIn RO
  SetOutPath "$INSTDIR"
  File /r "${source}/*.*"
  WriteUninstaller "$INSTDIR\\Uninstall.exe"
  WriteRegStr HKCU "Software\\ThirteenPages" "InstallDir" "$INSTDIR"
  WriteRegStr HKCU "Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\ThirteenPages" "DisplayName" "十三页"
  WriteRegStr HKCU "Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\ThirteenPages" "DisplayVersion" "${appVersion}"
  WriteRegStr HKCU "Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\ThirteenPages" "Publisher" "linss813"
  WriteRegStr HKCU "Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\ThirteenPages" "DisplayIcon" "$INSTDIR\\Thirteen Pages.exe"
  WriteRegStr HKCU "Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\ThirteenPages" "InstallLocation" "$INSTDIR"
  WriteRegStr HKCU "Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\ThirteenPages" "UninstallString" '"$INSTDIR\\Uninstall.exe"'
  WriteRegStr HKCU "Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\ThirteenPages" "QuietUninstallString" '"$INSTDIR\\Uninstall.exe" /S'
  WriteRegDWORD HKCU "Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\ThirteenPages" "NoModify" 1
  WriteRegDWORD HKCU "Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\ThirteenPages" "NoRepair" 1
  CreateDirectory "$SMPROGRAMS\\十三页"
  CreateShortCut "$SMPROGRAMS\\十三页\\十三页.lnk" "$INSTDIR\\Thirteen Pages.exe"
  CreateShortCut "$SMPROGRAMS\\十三页\\卸载十三页.lnk" "$INSTDIR\\Uninstall.exe"
  CreateShortCut "$DESKTOP\\十三页.lnk" "$INSTDIR\\Thirteen Pages.exe"
SectionEnd

Section "Uninstall"
  Delete "$DESKTOP\\十三页.lnk"
  Delete "$SMPROGRAMS\\十三页\\十三页.lnk"
  Delete "$SMPROGRAMS\\十三页\\卸载十三页.lnk"
  RMDir "$SMPROGRAMS\\十三页"
  DeleteRegKey HKCU "Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\ThirteenPages"
  DeleteRegKey HKCU "Software\\ThirteenPages"
  RMDir /r "$INSTDIR"
SectionEnd
`,
  );
  try {
    const makensis = findMakensis();
    run(makensis.path, [script], {
      stdio: "inherit",
      env: {
        ...process.env,
        ...makensis.env,
        // Legacy makensis on macOS refuses non-ASCII text under the C locale.
        LANG: "en_US.UTF-8",
        LC_ALL: "en_US.UTF-8",
      },
    });
  } finally {
    fs.rmSync(script, { force: true });
  }
  return output;
}

function findMakensis() {
  const candidates = [
    { path: process.env.INK_MAKENSIS },
    { path: "makensis" },
  ];
  const cache = path.join(osHomedir(), "Library/Caches/electron-builder");
  if (fs.existsSync(cache)) {
    for (const entry of fs.readdirSync(cache).sort().reverse()) {
      if (!entry.startsWith("nsis-")) continue;
      const root = path.join(cache, entry);
      for (const child of fs.readdirSync(root)) {
        const bundle = path.join(root, child);
        for (const relative of ["mac/makensis", "makensis"])
          candidates.push({
            path: path.join(bundle, relative),
            env: { NSISDIR: bundle },
          });
      }
    }
  }
  for (const candidate of candidates) {
    if (!candidate.path) continue;
    if (candidate.path !== "makensis" && !fs.existsSync(candidate.path))
      continue;
    const probe = spawnSync(candidate.path, ["-VERSION"], {
      encoding: "utf8",
      env: { ...process.env, ...candidate.env },
    });
    if (probe.status === 0) return candidate;
  }
  throw Error(
    "未找到 makensis。请先安装 NSIS（例如 macOS 执行 brew install nsis，或设置 INK_MAKENSIS 指向 makensis 可执行文件）。",
  );
}

function osHomedir() {
  return process.env.HOME || "";
}

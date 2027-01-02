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
const appVersion = JSON.parse(fs.readFileSync("package.json", "utf8")).version;
const selectedArch = process.argv.slice(2).find((arg) => !arg.startsWith("--"));
const skipInstallers = process.argv.includes("--portable-only");

for (const arch of Object.keys(hashes)) {
  if (selectedArch && arch !== selectedArch) continue;
  const mac = arch.startsWith("darwin");
  const portable = buildApp(arch, false);
  console.log(mac ? buildMacDmg(portable, "portable") : buildWindowsPortable(portable));
  if (skipInstallers) continue;
  const installed = buildApp(arch, true);
  console.log(
    mac ? buildMacDmg(installed, "installed") : buildWindowsInstaller(installed),
  );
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
    "ThirteenPages-" + appVersion + "-" + arch + (installed ? "-installed" : "");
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
      CFBundleVersion: "5",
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
    // Packaged workspaces are served on localhost. The .gz siblings in
    // dist/site are transport copies for the public server, not runtime input.
    filter: (source) => !source.endsWith(".gz"),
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
    const discardedDirectories = new Set([
      "test",
      "tests",
      "__tests__",
      "spec",
      "docs",
      "doc",
      "example",
      "examples",
      "benchmark",
      "benchmarks",
      "coverage",
      ".github",
    ]);
    const discardedExtensions = new Set([
      ".map",
      ".ts",
      ".tsx",
      ".md",
      ".markdown",
      ".cc",
      ".cpp",
      ".c",
      ".h",
      ".hpp",
      ".gyp",
      ".gypi",
      ".mk",
      ".yml",
      ".yaml",
      ".toml",
      ".log",
      ".flow",
    ]);
    fs.cpSync(src, target, {
      recursive: true,
      filter: (p) => {
        const relative = path.relative(src, p);
        if (!relative) return true;
        const base = path.basename(p);
        if (base === "node_modules" || discardedDirectories.has(base))
          return false;
        // The embedded server only loads the CommonJS yjs build.
        if (
          (name === "yjs" && base === "src") ||
          (name === "yjs" &&
            relative === path.join("dist", "yjs.mjs"))
        )
          return false;
        if (discardedExtensions.has(path.extname(base).toLowerCase()))
          return false;
        if (/^(?:test|tests|spec|bench)[._-].*\.(?:js|cjs|mjs)$/i.test(base))
          return false;
        return true;
      },
    });
    const meta = JSON.parse(fs.readFileSync(src + "/package.json"));
    // Optional modules are not used by the local server (notably
    // y-leveldb/leveldown, which y-websocket can load only when explicitly
    // configured). Do not ship their native builds and development trees.
    for (const dep of Object.keys(meta.dependencies || {})) include(dep, src + "/package.json");
  }
  for (const dep of ["yjs", "y-websocket", "ws", "sirv", "nodemailer"])
    include(dep, path.resolve("package.json"));
  fs.copyFileSync("README.md", dir + "/README.md");
  if (mac) pruneMacRuntime(app);
  else pruneWindowsRuntime(dir);
  if (mac) run("codesign", ["--force", "--deep", "--sign", "-", app]);
  return { arch, mac, installed, dir, folder, app };
}

function pruneMacRuntime(app) {
  const resources =
    app +
    "/Contents/Frameworks/Electron Framework.framework/Versions/A/Resources";
  const keptLocales = new Set(["en.lproj", "zh_CN.lproj", "zh_TW.lproj"]);
  for (const entry of fs.readdirSync(resources))
    if (entry.endsWith(".lproj") && !keptLocales.has(entry))
      fs.rmSync(path.join(resources, entry), { recursive: true, force: true });
  // The optional Vulkan software fallback is not used by the normal macOS
  // renderer and costs ~16 MB per architecture. The application is re-signed
  // below after these two sealed files are removed.
  const libraries =
    app +
    "/Contents/Frameworks/Electron Framework.framework/Versions/A/Libraries";
  for (const name of ["libvk_swiftshader.dylib", "vk_swiftshader_icd.json"])
    fs.rmSync(path.join(libraries, name), { force: true });
  // Squirrel/Mantle/ReactiveObjC are linked by Electron and must remain in
  // the bundle; deleting them causes a dyld failure at launch.
}

function pruneWindowsRuntime(dir) {
  const locales = path.join(dir, "locales");
  const kept = new Set(["en-US.pak", "zh-CN.pak", "zh-TW.pak"]);
  for (const entry of fs.readdirSync(locales))
    if (!kept.has(entry)) fs.rmSync(path.join(locales, entry), { force: true });
}

function buildWindowsPortable(built) {
  const output = path.resolve(
    "dist/release",
    "ThirteenPages-" + appVersion + "-" + built.arch + "-portable.7z",
  );
  fs.rmSync(output, { force: true });
  const sevenZip = findSevenZip();
  run(
    sevenZip,
    [
      "a",
      "-t7z",
      "-mx=9",
      "-m0=lzma2:d=256m",
      "-mmt=on",
      output,
      built.folder,
    ],
    { cwd: path.dirname(built.dir), stdio: "inherit" },
  );
  return output;
}

function buildMacDmg(built, channel) {
  const portable = channel === "portable";
  const dmg = path.resolve(
    "dist/release",
    "ThirteenPages-" +
      appVersion +
      "-" +
      built.arch +
      (portable ? "-portable.dmg" : ".dmg"),
  );
  const stage = path.resolve(
    "dist/desktop",
    ".dmg-stage-" + built.arch + "-" + channel,
  );
  fs.rmSync(stage, { recursive: true, force: true });
  fs.mkdirSync(stage, { recursive: true });
  try {
    const installer = path.join(stage, portable ? "十三页便携版.app" : "安装十三页.app");
    const contents = installer + "/Contents";
    const macOS = contents + "/MacOS";
    const resources = contents + "/Resources";
    fs.mkdirSync(macOS, { recursive: true });
    fs.mkdirSync(resources, { recursive: true });
    const payload = resources + "/payload.tar.xz";
    compressMacPayload(built, payload);
    fs.copyFileSync(
      built.app + "/Contents/Resources/electron.icns",
      resources + "/AppIcon.icns",
    );
    fs.writeFileSync(
      contents + "/Info.plist",
      `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
  <key>CFBundleDevelopmentRegion</key><string>zh_CN</string>
  <key>CFBundleDisplayName</key><string>${portable ? "十三页便携版" : "安装十三页"}</string>
  <key>CFBundleExecutable</key><string>ThirteenPagesSetup</string>
  <key>CFBundleIconFile</key><string>AppIcon.icns</string>
  <key>CFBundleIdentifier</key><string>com.linss813.thirteenpages.installer</string>
  <key>CFBundleInfoDictionaryVersion</key><string>6.0</string>
  <key>CFBundleName</key><string>Thirteen Pages Setup</string>
  <key>CFBundlePackageType</key><string>APPL</string>
  <key>CFBundleShortVersionString</key><string>${appVersion}</string>
  <key>CFBundleVersion</key><string>1</string>
  <key>LSMinimumSystemVersion</key><string>12.0</string>
  <key>NSHighResolutionCapable</key><true/>
  <key>NSPrincipalClass</key><string>NSApplication</string>
  <key>TPChannel</key><string>${channel}</string>
</dict></plist>
`,
    );
    const executable = macOS + "/ThirteenPagesSetup";
    // Objective-C only needs the system Cocoa SDK, so either macOS
    // architecture can be built even with Command Line Tools alone.
    const clangEnvironment = { ...process.env };
    if (
      !clangEnvironment.DEVELOPER_DIR &&
      fs.existsSync("/Library/Developer/CommandLineTools")
    )
      clangEnvironment.DEVELOPER_DIR = "/Library/Developer/CommandLineTools";
    run(
      "/usr/bin/clang",
      [
        "-O",
        "-fobjc-arc",
        "-target",
        built.arch === "darwin-arm64"
          ? "arm64-apple-macos12.0"
          : "x86_64-apple-macos12.0",
        "-framework",
        "Cocoa",
        "desktop/mac-installer.m",
        "-o",
        executable,
      ],
      { env: clangEnvironment, stdio: "inherit" },
    );
    fs.chmodSync(executable, 0o755);
    run("codesign", ["--force", "--deep", "--sign", "-", installer]);
    fs.rmSync(dmg, { force: true });
    run(
      "hdiutil",
      [
        "create",
        "-quiet",
        "-volname",
        "十三页 " + appVersion + (portable ? " 便携版" : " 安装程序"),
        "-srcfolder",
        stage,
        "-ov",
        "-format",
        "UDZO",
        dmg,
      ],
      { stdio: "inherit" },
    );
  } finally {
    fs.rmSync(stage, { recursive: true, force: true });
  }
  return dmg;
}

function compressMacPayload(built, output) {
  const xz = findXz();
  const filter = built.arch === "darwin-arm64" ? "--arm64" : "--x86";
  const command =
    "set -o pipefail; " +
    "/usr/bin/tar -cf - -C " +
    shellQuote(path.dirname(built.app)) +
    " " +
    shellQuote(path.basename(built.app)) +
    " | " +
    shellQuote(xz) +
    " " +
    filter +
    " --lzma2=preset=9e,dict=256MiB -c > " +
    shellQuote(output);
  run("/bin/bash", ["-c", command], { stdio: "inherit" });
}

function shellQuote(value) {
  return "'" + String(value).replaceAll("'", "'\\''") + "'";
}

function findSevenZip() {
  for (const candidate of [
    process.env.INK_7ZZ,
    "7zz",
    "/opt/homebrew/bin/7zz",
    "/usr/local/bin/7zz",
  ]) {
    if (!candidate) continue;
    const probe = spawnSync(candidate, ["i"], { encoding: "utf8" });
    if (probe.status === 0) return candidate;
  }
  throw Error(
    "未找到 7zz。请先安装 7-Zip（例如 macOS 执行 brew install sevenzip，或设置 INK_7ZZ 指向 7zz 可执行文件）。",
  );
}

function findXz() {
  for (const candidate of [
    process.env.INK_XZ,
    "xz",
    "/opt/homebrew/bin/xz",
    "/usr/local/bin/xz",
    "/usr/bin/xz",
  ]) {
    if (!candidate) continue;
    const probe = spawnSync(candidate, ["--version"], { encoding: "utf8" });
    if (probe.status === 0) return candidate;
  }
  throw Error(
    "未找到支持 ARM64/BCJ 的 xz。请先安装 xz（例如 macOS 执行 brew install xz，或设置 INK_XZ）。",
  );
}

function buildWindowsInstaller(built) {
  const output = path.resolve(
    "dist/release",
    "ThirteenPages-" + appVersion + "-" + built.arch + "-setup.exe",
  );
  const script = path.resolve("dist/desktop", ".installer-win32-x64.nsi");
  const source = built.dir.split(path.sep).join("/");
  fs.writeFileSync(
    script,
    "\uFEFF" +
      `Unicode true
ManifestDPIAware true
SetCompressor /SOLID /FINAL lzma
SetCompressorDictSize 128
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

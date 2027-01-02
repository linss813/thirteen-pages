#!/usr/bin/env node
// Build the self-contained desktop packages from the release-known checkout.
// The bundled web app and server are copied from this tree; Electron is downloaded
// from the official release matching the workspace's installed version.
import { execFileSync } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const out = path.join(root, "dist", "release");
const desktopOut = path.join(root, "dist", "desktop");
const required = ["dist/site/index.html", "dist/site/app.js", "server.mjs", "accounts.mjs", "access.mjs"];
for (const file of required) if (!fs.existsSync(path.join(root, file))) {
  console.error(`Missing ${file}. Run the web and server builds first.`);
  process.exit(1);
}

const pkg = JSON.parse(fs.readFileSync(path.join(root, "package.json"), "utf8"));
const electronVersion = JSON.parse(fs.readFileSync(path.join(root, "node_modules", "electron", "package.json"), "utf8")).version;
const arch = { arm64: "arm64", x64: "x64" };
const targets = process.argv.slice(2).filter(arg => !arg.startsWith("--"));
const requested = targets.length ? targets : [`darwin-${arch[process.arch] || "arm64"}`, "win32-x64"];
const portableOnly = process.argv.includes("--portable-only");

function run(command, args, options = {}) {
  return execFileSync(command, args, { cwd: root, stdio: "inherit", ...options });
}
function capture(command, args, options = {}) {
  return execFileSync(command, args, { cwd: root, encoding: "utf8", maxBuffer: 32 * 1024 * 1024, ...options }).trim();
}
async function download(url, destination) {
  if (fs.existsSync(destination)) return;
  console.log(`Downloading ${url}`);
  const response = await fetch(url, { redirect: "follow" });
  if (!response.ok) throw new Error(`Download failed: ${response.status} ${url}`);
  fs.mkdirSync(path.dirname(destination), { recursive: true });
  fs.writeFileSync(destination, Buffer.from(await response.arrayBuffer()));
}
function sha256(file) {
  return crypto.createHash("sha256").update(fs.readFileSync(file)).digest("hex");
}
async function verifiedDownload(url, checksumUrl, destination, filename) {
  const expected = (await (await fetch(checksumUrl)).text()).split(/\r?\n/)
    .find(line => line.trim().split(/\s+/).pop() === filename)?.trim().split(/\s+/)[0];
  if (!expected) throw new Error(`No checksum for ${filename}`);
  await download(url, destination);
  const actual = sha256(destination);
  if (actual !== expected) {
    fs.rmSync(destination, { force: true });
    throw new Error(`Checksum mismatch for ${filename}: ${actual} != ${expected}`);
  }
}

function copyApp(source, destination) {
  fs.cpSync(source, destination, { recursive: true, preserveTimestamps: true });
}
function runtimeFiles(targetDir) {
  const resources = path.join(targetDir, "resources");
  fs.mkdirSync(path.join(resources, "site"), { recursive: true });
  fs.cpSync(path.join(root, "dist", "site"), path.join(resources, "site"), { recursive: true });
  for (const file of ["server.mjs", "accounts.mjs", "access.mjs", "room-owner.mjs"]) {
    const source = path.join(root, file);
    if (fs.existsSync(source)) fs.copyFileSync(source, path.join(resources, file));
  }
  fs.copyFileSync(path.join(root, "desktop", "runtime-server.mjs"), path.join(resources, "runtime-server.mjs"));
  for (const name of ["room-blobs", "room-grants.mjs", "room-account.mjs", "room-policy.mjs", "ip-region.mjs", "mail-delivery.mjs", "geoip-country"]) {
    const source = path.join(root, name);
    if (fs.existsSync(source)) fs.cpSync(source, path.join(resources, name), { recursive: true, dereference: true });
  }
  fs.writeFileSync(path.join(resources, "package.json"), JSON.stringify({ name: "thirteen-pages-runtime", version: pkg.version, private: true, type: "module" }, null, 2));
  fs.writeFileSync(path.join(resources, "public-url"), "https://example.invalid\n");
  fs.rmSync(path.join(resources, "default_app.asar"), { force: true });
  trimNodeModules(resources);
}

// Keep only runtime files for the server's production dependencies. This does
// not alter node_modules in the checkout and preserves package licenses.
function trimNodeModules(resources) {
  const dest = path.join(resources, "node_modules");
  fs.mkdirSync(dest, { recursive: true });
  const runtimeDeps = ["ws", "yjs", "y-protocols", "lib0", "nodemailer"];
  const copied = new Set();
  function copyDependency(name) {
    if (copied.has(name)) return;
    const source = path.join(root, "node_modules", name);
    if (!fs.existsSync(source)) throw new Error(`Missing runtime dependency ${name}`);
    fs.mkdirSync(path.dirname(path.join(dest, name)), { recursive: true });
    fs.cpSync(source, path.join(dest, name), {
      recursive: true, dereference: true,
      filter: src => !/(?:^|\/)(?:\.cache|test|tests|__tests__|docs?|example|examples)(?:\/|$)|\.d\.ts$|\.map$|\.md$/i.test(src.slice(source.length).replaceAll(path.sep, "/")),
    });
    copied.add(name);
    const manifest = JSON.parse(fs.readFileSync(path.join(source, "package.json"), "utf8"));
    for (const dependency of Object.keys(manifest.dependencies || {})) copyDependency(dependency);
  }
  for (const dependency of runtimeDeps) copyDependency(dependency);
}

function xmlEscape(value) {
  return value.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
}

function buildMacInstaller(archName, portable, outputDir, payload, iconFile) {
  const build = path.join(desktopOut, `installer-${archName}-${portable ? "portable" : "installed"}`);
  fs.rmSync(build, { recursive: true, force: true });
  const app = path.join(build, "Thirteen Pages Setup.app");
  const contents = path.join(app, "Contents");
  fs.mkdirSync(path.join(contents, "MacOS"), { recursive: true });
  fs.mkdirSync(path.join(contents, "Resources"), { recursive: true });
  fs.copyFileSync(path.join(root, "desktop", `installer-${archName}`), path.join(contents, "MacOS", "ThirteenPagesSetup"));
  fs.chmodSync(path.join(contents, "MacOS", "ThirteenPagesSetup"), 0o755);
  if (iconFile) fs.copyFileSync(iconFile, path.join(contents, "Resources", "AppIcon.icns"));
  fs.copyFileSync(payload, path.join(contents, "Resources", "payload.tar.xz"));
  fs.writeFileSync(path.join(contents, "PkgInfo"), "APPL????");
  const plist = `<?xml version="1.0" encoding="UTF-8"?>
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
  <key>CFBundleShortVersionString</key><string>${xmlEscape(pkg.version)}</string>
  <key>CFBundleVersion</key><string>${xmlEscape(pkg.version)}</string>
  <key>LSMinimumSystemVersion</key><string>12.0</string>
  <key>NSHighResolutionCapable</key><true/>
  <key>TPChannel</key><string>${portable ? "portable" : "installed"}</string>
</dict></plist>
`;
  fs.writeFileSync(path.join(contents, "Info.plist"), plist);
  run("codesign", ["--force", "--deep", "--sign", "-", app]);
  const dmg = path.join(outputDir, `${portable ? "ThirteenPages" : "ThirteenPages-Installer"}-${pkg.version}-darwin-${archName}${portable ? "-portable" : ""}.dmg`);
  fs.rmSync(dmg, { force: true });
  try {
    run("hdiutil", ["create", "-volname", portable ? "十三页便携版" : "安装十三页", "-srcfolder", build, "-ov", "-format", "UDZO", "-imagekey", "lzma", dmg]);
  } catch (error) {
    // The UDZO format with LZMA is not supported on every macOS version.
    run("hdiutil", ["create", "-volname", portable ? "十三页便携版" : "安装十三页", "-srcfolder", build, "-ov", "-format", "UDZO", dmg]);
  }
  return dmg;
}

function buildMacDmg(targetDir, archName, outputDir) {
  const portable = Boolean(targetDir._portable);
  // All mac targets use the tiny, AppKit-only Objective-C launcher. It can be
  // cross-compiled for both arm64 and x64 with the installed Command Line Tools.
  const launcher = path.join(desktopOut, `installer-${archName}`);
  fs.mkdirSync(desktopOut, { recursive: true });
  const env = { ...process.env };
  if (!env.DEVELOPER_DIR && fs.existsSync("/Library/Developer/CommandLineTools/usr/bin/clang")) {
    env.DEVELOPER_DIR = "/Library/Developer/CommandLineTools";
  }
  run("clang", ["-O", "-fobjc-arc", "-target", `${archName}-apple-macos12.0`, "-framework", "Cocoa", path.join(root, "desktop", "mac-installer.m"), "-o", launcher], { env });
  const payload = path.join(desktopOut, `payload-${archName}-${portable ? "portable" : "installed"}.tar.xz`);
  console.log(`Compressing macOS ${archName} ${portable ? "portable" : "installed"} payload...`);
  run("tar", ["-cJf", payload, "-C", targetDir, "Thirteen Pages.app"]);
  const iconSource = path.join(targetDir, "Thirteen Pages.app", "Contents", "Resources", "default_app.ico");
  const logoPath = fs.existsSync(iconSource) ? iconSource : path.join(targetDir, "Thirteen Pages.app", "Contents", "Resources", "app", "app.png");
  const iconset = path.join(desktopOut, `installer-${archName}-${portable ? "portable" : "installed"}.iconset`);
  fs.rmSync(iconset, { recursive: true, force: true });
  fs.mkdirSync(iconset, { recursive: true });
  for (const size of [16, 32, 128, 256, 512]) {
    run("sips", ["-z", String(size), String(size), logoPath, "--out", path.join(iconset, `icon_${size}x${size}.png`)], { stdio: "ignore" });
    if (size <= 512) run("sips", ["-z", String(size * 2), String(size * 2), logoPath, "--out", path.join(iconset, `icon_${size}x${size}@2x.png`)], { stdio: "ignore" });
  }
  const iconFile = path.join(desktopOut, `installer-${archName}.icns`);
  run("iconutil", ["-c", "icns", iconset, "-o", iconFile]);
  const dmg = buildMacInstaller(archName, portable, outputDir, payload, iconFile);
  const name = path.basename(dmg);
  const finalDmg = path.join(outputDir, `ThirteenPages-${pkg.version}-darwin-${archName}${portable ? "-portable" : ""}.dmg`);
  fs.renameSync(dmg, finalDmg);
  // Keep the launcher and payload for release diagnostics, but never publish raw .app zips.
  fs.rmSync(path.join(outputDir, name), { force: true });
  return finalDmg;
}

async function buildMac(platformArch) {
  const archName = platformArch.split("-")[1];
  const outputDir = out;
  fs.mkdirSync(outputDir, { recursive: true });
  fs.mkdirSync(desktopOut, { recursive: true });
  const zipName = `electron-v${electronVersion}-darwin-${archName}-zip.zip`;
  const cache = path.join(desktopOut, "cache");
  const zipPath = path.join(cache, zipName);
  await verifiedDownload(`https://github.com/electron/electron/releases/download/v${electronVersion}/${zipName}`, `https://github.com/electron/electron/releases/download/v${electronVersion}/SHASUMS256.txt`, zipPath, zipName);
  for (const portable of [true, false]) {
    const targetDir = path.join(desktopOut, `ThirteenPages-${platformArch}-${portable ? "portable" : "installed"}`);
    fs.rmSync(targetDir, { recursive: true, force: true });
    fs.mkdirSync(targetDir, { recursive: true });
    run("unzip", ["-q", zipPath, "-d", targetDir]);
    const appName = fs.readdirSync(targetDir).find(name => name.endsWith(".app"));
    if (!appName) throw new Error("Electron archive did not contain an app");
    const originalApp = path.join(targetDir, appName);
    const finalApp = path.join(targetDir, "Thirteen Pages.app");
    if (originalApp !== finalApp) fs.renameSync(originalApp, finalApp);
    const contents = path.join(finalApp, "Contents");
    const resources = path.join(contents, "Resources");
    runtimeFiles(path.join(targetDir, "_runtime"));
    fs.cpSync(path.join(targetDir, "_runtime"), resources, { recursive: true });
    fs.rmSync(path.join(targetDir, "_runtime"), { recursive: true, force: true });
    fs.copyFileSync(path.join(root, "desktop", "main.mjs"), path.join(resources, "main.mjs"));
    fs.mkdirSync(path.join(resources, "app"), { recursive: true });
    for (const file of ["preload.cjs", "setup.html", "setup.js", "setup.css", "icon.png", "icon.icns", "icon.ico"]) {
      const source = path.join(root, "desktop", file);
      if (fs.existsSync(source)) fs.copyFileSync(source, path.join(resources, "app", file));
    }
    const infoPath = path.join(contents, "Info.plist");
    let infoText = capture("/usr/libexec/PlistBuddy", ["-c", "Print", infoPath], { stdio: ["ignore", "pipe", "ignore"] });
    const replaceValue = (key, value) => {
      infoText = infoText.replace(new RegExp(`<key>${key}</key>\\s*<string>[^<]*</string>`), `<key>${key}</key><string>${value}</string>`);
    };
    replaceValue("CFBundleDisplayName", "十三页");
    replaceValue("CFBundleName", "Thirteen Pages");
    replaceValue("CFBundleIdentifier", "com.linss813.thirteenpages");
    replaceValue("CFBundleShortVersionString", pkg.version);
    replaceValue("CFBundleVersion", pkg.version);
    infoText = infoText.replace("</dict>", `  <key>LSMinimumSystemVersion</key><string>12.0</string>\n  <key>TPChannel</key><string>${portable ? "portable" : "installed"}</string>\n</dict>`);
    fs.writeFileSync(infoPath, infoText);
    fs.copyFileSync(path.join(root, "desktop", "icon.icns"), path.join(resources, "icon.icns"));
    const helperName = `Electron Helper${archName === "arm64" ? "" : ""}`;
    // Rename the standard helpers without touching their code signatures yet; we sign ad-hoc afterwards.
    for (const name of fs.readdirSync(path.join(contents, "Frameworks"))) {
      if (name.includes("Electron Helper")) {
        const renamed = name.replaceAll("Electron Helper", "Thirteen Pages Helper");
        if (name !== renamed) fs.renameSync(path.join(contents, "Frameworks", name), path.join(contents, "Frameworks", renamed));
      }
    }
    // Rename the main executable, then prune optional libraries, docs, tests,
    // source maps, and duplicate compressed static files before signing.
    const electronBinary = path.join(contents, "MacOS", "Electron");
    const mainBinary = path.join(contents, "MacOS", "Thirteen Pages");
    const binaryPayload = path.join(contents, "MacOS", "Thirteen Pages Helper");
    if (fs.existsSync(mainBinary)) fs.rmSync(mainBinary);
    fs.renameSync(electronBinary, mainBinary);
    replaceValue("CFBundleExecutable", "Thirteen Pages");
    fs.writeFileSync(infoPath, infoText);
    for (const name of fs.readdirSync(path.join(contents, "Frameworks"), { withFileTypes: true })) {
      if (name.isDirectory() && name.name.includes("Thirteen Pages Helper")) {
        const helperContents = path.join(contents, "Frameworks", name.name, "Contents");
        if (fs.existsSync(path.join(helperContents, "Info.plist"))) {
          const helperInfo = path.join(helperContents, "Info.plist");
          try {
            run("/usr/libexec/PlistBuddy", ["-c", "Set :CFBundleIdentifier com.linss813.thirteenpages.helper", helperInfo], { stdio: "ignore" });
          } catch {}
        }
      }
    }
    // Main app and helper bundle IDs: Electron validates helper IDs against the main bundle.
    const helperApps = fs.readdirSync(path.join(contents, "Frameworks")).filter(name => name.startsWith("Thirteen Pages Helper") && name.endsWith(".app"));
    for (const helper of helperApps) {
      const suffix = helper === "Thirteen Pages Helper.app" ? "" : "." + helper.replace("Thirteen Pages Helper (", "").replace(").app", "").toLowerCase();
      const helperInfo = path.join(contents, "Frameworks", helper, "Contents", "Info.plist");
      try {
        run("/usr/libexec/PlistBuddy", ["-c", `Set :CFBundleIdentifier com.linss813.thirteenpages.helper${suffix}`, helperInfo], { stdio: "ignore" });
      } catch {}
    }
    // Remove unused locales and developer resources to reduce package size.
    const lprojDir = path.join(resources, "lproj");
    if (fs.existsSync(lprojDir)) {}
    for (const locale of fs.readdirSync(resources).filter(name => name.endsWith(".lproj") && !/^(zh_CN|zh_TW|en|Base)\.lproj$/.test(name))) {
      fs.rmSync(path.join(resources, locale), { recursive: true, force: true });
    }
    for (const name of ["LICENSE", "LICENSES.chromium.html"]) {
      const file = path.join(contents, "Resources", name);
      if (fs.existsSync(file) && name === "LICENSE") fs.rmSync(file, { force: true });
    }
    if (fs.existsSync(binaryPayload)) {
      // no-op legacy placeholder
    }
    // Remove the main executable's linked dependencies on unused optional modules.
    const trimEngine = path.join(root, "desktop", "trim-runtime.mjs");
    if (fs.existsSync(trimEngine)) run(process.execPath, [trimEngine, resources, finalApp]);
    run("codesign", ["--force", "--deep", "--sign", "-", finalApp]);
    const dmg = buildMacDmg(Object.assign(finalApp, { _portable: portable }), archName, outputDir);
    if (!portable) {
      // Installed edition additionally produces a compact payload DMG name expected by release assets.
    }
    if (portable) {
      const portableDmg = path.join(outputDir, `ThirteenPages-${pkg.version}-darwin-${archName}-portable.dmg`);
      if (dmg !== portableDmg) {
        fs.rmSync(portableDmg, { force: true });
        fs.copyFileSync(dmg, portableDmg);
      }
      // Keep the lightweight payload DMG only (it is the portable launcher itself).
      if (dmg !== portableDmg) fs.rmSync(dmg, { force: true });
    }
    // Final naming: installed edition is ThirteenPages-<version>-darwin-<arch>.dmg
    const expected = path.join(outputDir, `ThirteenPages-${pkg.version}-darwin-${archName}${portable ? "-portable" : ""}.dmg`);
    if (fs.existsSync(dmg) && dmg !== expected) {
      fs.renameSync(dmg, expected);
      const alias = path.join(outputDir, `ThirteenPages-Installer-${pkg.version}-darwin-${archName}.dmg`);
      if (fs.existsSync(alias)) fs.rmSync(alias, { force: true });
    }
  }
}

async function buildWindows() {
  const archName = "x64";
  fs.mkdirSync(out, { recursive: true });
  fs.mkdirSync(desktopOut, { recursive: true });
  const zipName = `electron-v${electronVersion}-win32-${archName}-zip.zip`;
  const cache = path.join(desktopOut, "cache");
  const zipPath = path.join(cache, zipName);
  await verifiedDownload(`https://github.com/electron/electron/releases/download/v${electronVersion}/${zipName}`, `https://github.com/electron/electron/releases/download/v${electronVersion}/SHASUMS256.txt`, zipPath, zipName);
  const targetDir = path.join(desktopOut, `ThirteenPages-win32-${archName}`);
  fs.rmSync(targetDir, { recursive: true, force: true });
  fs.mkdirSync(targetDir, { recursive: true });
  run("unzip", ["-q", zipPath, "-d", targetDir]);
  const electronExe = path.join(targetDir, "electron.exe");
  const mainExe = path.join(targetDir, "Thirteen Pages.exe");
  if (fs.existsSync(mainExe)) fs.rmSync(mainExe, { force: true });
  fs.renameSync(electronExe, mainExe);
  const resources = path.join(targetDir, "resources");
  fs.rmSync(resources, { recursive: true, force: true });
  runtimeFiles(path.join(targetDir, "_runtime"));
  fs.cpSync(path.join(targetDir, "_runtime"), resources, { recursive: true });
  fs.rmSync(path.join(targetDir, "_runtime"), { recursive: true, force: true });
  fs.copyFileSync(path.join(root, "desktop", "main.mjs"), path.join(resources, "main.mjs"));
  fs.mkdirSync(path.join(resources, "app"), { recursive: true });
  for (const file of ["preload.cjs", "setup.html", "setup.js", "setup.css", "icon.png", "icon.icns", "icon.ico"]) {
    const source = path.join(root, "desktop", file);
    if (fs.existsSync(source)) fs.copyFileSync(source, path.join(resources, "app", file));
  }
  const trimEngine = path.join(root, "desktop", "trim-runtime.mjs");
  if (fs.existsSync(trimEngine)) run(process.execPath, [trimEngine, resources, targetDir]);
  // Remove unused locales and optional binaries from the Windows payload.
  for (const locale of fs.readdirSync(path.join(targetDir, "locales")).filter(name => !/^(zh-CN|zh-TW|en-US)\.pak$/.test(name))) {
    fs.rmSync(path.join(targetDir, "locales", locale), { force: true });
  }
  for (const name of ["LICENSE", "LICENSES.chromium.html", "version"]) {
    const file = path.join(targetDir, name);
    if (fs.existsSync(file) && name !== "LICENSE") fs.rmSync(file, { force: true });
  }
  const portable = path.join(out, `ThirteenPages-${pkg.version}-win32-${archName}-portable.7z`);
  fs.rmSync(portable, { force: true });
  const sevenZip = process.env.INK_7ZZ || "7zz";
  run(sevenZip, ["a", "-t7z", "-m0=lzma2", "-mx=9", "-md=128m", "-mfb=273", "-mmt=on", "-bd", "-y", portable, "."], { cwd: targetDir });
  if (!portableOnly) {
    const installer = path.join(out, `ThirteenPages-${pkg.version}-win32-${archName}-setup.exe`);
    fs.rmSync(installer, { force: true });
    const script = path.join(desktopOut, "installer.nsi");
    const escaped = source => source.replaceAll("$", "$$");
    fs.writeFileSync(script, `Unicode True
SetCompressor /SOLID /FINAL lzma
SetCompressorDictSize 128
Name "十三页 ${pkg.version}"
InstallDir "$LOCALAPPDATA\\Programs\\Thirteen Pages"
OutFile "${escaped(installer)}"
RequestExecutionLevel user
Page directory
Page instfiles
Section "Install"
  SetOutPath "$INSTDIR"
  File /r "${escaped(targetDir)}\\*"
  CreateShortcut "$DESKTOP\\十三页.lnk" "$INSTDIR\\Thirteen Pages.exe"
  CreateDirectory "$SMPROGRAMS\\十三页"
  CreateShortcut "$SMPROGRAMS\\十三页\\十三页.lnk" "$INSTDIR\\Thirteen Pages.exe"
  CreateShortcut "$SMPROGRAMS\\十三页\\Uninstall.lnk" "$INSTDIR\\Uninstall.exe"
  WriteUninstaller "$INSTDIR\\Uninstall.exe"
SectionEnd
Section "Uninstall"
  Delete "$DESKTOP\\十三页.lnk"
  RMDir /r "$SMPROGRAMS\\十三页"
  RMDir /r "$INSTDIR"
SectionEnd
`);
    const makensis = process.env.INK_MAKENSIS || "makensis";
    run(makensis, ["-V3", script]);
  }
}

// Package all requested targets. Runtime-server handles relative resources in
// both installed and portable builds.
try {
  for (const target of requested) {
    if (target === "darwin-arm64" || target === "darwin-x64") await buildMac(target);
    else if (target === "win32-x64") await buildWindows();
    else throw new Error(`Unknown target: ${target}`);
  }
  console.log(`Desktop packages are in ${path.relative(root, out)}`);
} catch (error) {
  console.error(error.message || error);
  process.exitCode = 1;
}

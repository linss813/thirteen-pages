import fs from "node:fs";
import path from "node:path";
import { execFileSync as run } from "node:child_process";
import { createHash } from "node:crypto";
const hashes = {
  "darwin-arm64":
    "84f1ec67f762bcdefc201c230cbbf289259e9e095ff7327094f6a3c9776a9cb2",
  "darwin-x64":
    "f95e531c5e2c6ecc4f867b9b8f3e5d636115e4f4cd55b34acc74ff43e6119a5b",
  "win32-x64":
    "ecd177071a451c969516cc945187ea1c9dcd5c95804c852081e8d36a994c7600",
};
const version = "45.8.3";
for (const arch of Object.keys(hashes)) {
  if (process.argv[2] && arch !== process.argv[2]) continue;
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
  const mac = arch.startsWith("darwin");
  const folder = "ThirteenPages-0.2-" + arch;
  const dir = path.resolve("dist/desktop", folder);
  if (fs.existsSync(path.join(dir, "ThirteenPagesData")))
    throw Error("Move user data out of build directory first");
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
      CFBundleShortVersionString: "0.2.0",
      CFBundleVersion: "2",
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
      version: "0.2.0",
      main: "main.cjs",
    }),
  );
  for (const file of [
    "desktop/main.cjs",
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
  function include(name, base) {
    if (seen.has(name)) return;
    seen.add(name);
    const src = fs.realpathSync(base + "/node_modules/" + name);
    fs.cpSync(src, dest + "/node_modules/" + name, {
      recursive: true,
      filter: (p) => path.basename(p) !== "node_modules",
    });
    const meta = JSON.parse(fs.readFileSync(src + "/package.json"));
    for (const dep of Object.keys(meta.dependencies || {}))
      include(dep, path.dirname(path.dirname(src)));
  }
  for (const dep of ["yjs", "y-websocket", "ws", "sirv", "nodemailer"])
    include(dep, ".");
  fs.copyFileSync("README.md", dir + "/README.md");
  if (mac) run("codesign", ["--force", "--deep", "--sign", "-", app]);
  const zip = path.resolve("dist/release", folder + ".zip");
  fs.rmSync(zip, { force: true });
  run("zip", ["-q", "-1", "-r", "-y", zip, folder], { cwd: path.dirname(dir) });
  console.log(zip);
}

"use strict";

// Pure helpers shared by the desktop main process and unit tests. No Electron
// imports here: paths are supplied by the caller so every build channel can be
// checked without launching a window.
const fs = require("node:fs");
const path = require("node:path");

const DATA_DIRECTORY = "ThirteenPagesData";
const CONFIG_FILENAME = "server.txt";
const LOCAL_MODE = "local";

class DesktopConfigError extends Error {
  constructor(message) {
    super(message);
    this.name = "DesktopConfigError";
  }
}

/** Accept a domain, host:port, or full URL and return its http(s) origin. */
function normalizeServerAddress(input) {
  let raw = String(input ?? "").trim();
  if (!raw) {
    throw new DesktopConfigError(
      "请填写服务器地址，例如 https://luenote.luen0511.com",
    );
  }
  if (raw.length > 2048) {
    throw new DesktopConfigError("服务器地址过长，请只填写网址的域名部分。");
  }
  const hasScheme = /^[a-z][a-z\d+.-]*:\/\//i.test(raw);
  const localLooking =
    /^(localhost|127(?:\.\d{1,3}){3}|\[::1\])(?::\d{1,5})?(?:[/?#]|$)/i.test(
      raw,
    );
  if (!hasScheme) raw = (localLooking ? "http://" : "https://") + raw;
  let url;
  try {
    url = new URL(raw);
  } catch {
    throw new DesktopConfigError(
      "服务器地址格式不正确，请输入域名或完整网址，例如 https://example.com",
    );
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") {
    throw new DesktopConfigError("服务器地址只支持 http:// 或 https:// 开头。");
  }
  if (!url.hostname) {
    throw new DesktopConfigError("服务器地址中缺少域名。");
  }
  if (url.username || url.password) {
    throw new DesktopConfigError("请不要在服务器地址中填写用户名或密码。");
  }
  // A pasted workspace link is fine: desktop always loads the site root.
  return url.origin;
}

/**
 * Parse server.txt. Blank lines and lines starting with # are ignored; the
 * single meaningful line is either a server address or "local".
 */
function parseConfigText(text) {
  const lines = String(text ?? "")
    .replace(/^\uFEFF/, "")
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line && !line.startsWith("#"));
  if (lines.length === 0) return { mode: "unset" };
  if (lines.length > 1) {
    throw new DesktopConfigError(
      "配置文件 server.txt 只能填写一行服务器地址（或 local）；说明文字请以 # 开头。",
    );
  }
  if (lines[0].toLowerCase() === LOCAL_MODE) return { mode: "local" };
  try {
    return { mode: "remote", origin: normalizeServerAddress(lines[0]) };
  } catch (error) {
    if (error instanceof DesktopConfigError) {
      throw new DesktopConfigError(
        "配置文件中的服务器地址无效：" + error.message,
      );
    }
    throw error;
  }
}

function readConfig(file) {
  let text;
  try {
    text = fs.readFileSync(file, "utf8");
  } catch (error) {
    if (error && error.code === "ENOENT") return { mode: "unset" };
    throw new DesktopConfigError("无法读取服务器配置文件：" + error.message);
  }
  if (text.length > 4096) {
    throw new DesktopConfigError("服务器配置文件过大，请只保留一行服务器地址。");
  }
  return parseConfigText(text);
}

/** Persist the setup window's choice atomically. Returns the file's first line. */
function writeConfig(file, choice) {
  let line;
  if (choice && choice.action === "local") {
    line = LOCAL_MODE;
  } else if (choice && choice.action === "remote") {
    line = normalizeServerAddress(choice.address);
  } else {
    throw new DesktopConfigError("无法识别的服务器设置。");
  }
  const directory = path.dirname(file);
  fs.mkdirSync(directory, { recursive: true, mode: 0o700 });
  const temporary = file + ".tmp-" + process.pid;
  try {
    fs.writeFileSync(temporary, line + "\n", { encoding: "utf8", mode: 0o600 });
    fs.renameSync(temporary, file);
  } catch (error) {
    try {
      fs.rmSync(temporary, { force: true });
    } catch {}
    throw error;
  }
  return line;
}

function portableBaseDirectory(execPath, platform) {
  if (platform === "darwin") return path.resolve(execPath, "../../../..");
  return path.resolve(execPath, "..");
}

/**
 * Portable builds keep data next to the software package. Installed builds
 * keep data in the user's application-data directory, which is writable even
 * when the program itself lives in /Applications or Program Files.
 */
function resolveDesktopPaths({ installed, execPath, platform, appData }) {
  const baseDirectory = installed
    ? path.join(appData, DATA_DIRECTORY)
    : path.join(portableBaseDirectory(execPath, platform), DATA_DIRECTORY);
  return {
    installed: Boolean(installed),
    baseDirectory,
    profileDirectory: path.join(baseDirectory, "Profile"),
    configFile: path.join(baseDirectory, CONFIG_FILENAME),
  };
}

module.exports = {
  DATA_DIRECTORY,
  CONFIG_FILENAME,
  LOCAL_MODE,
  DesktopConfigError,
  normalizeServerAddress,
  parseConfigText,
  readConfig,
  writeConfig,
  portableBaseDirectory,
  resolveDesktopPaths,
};

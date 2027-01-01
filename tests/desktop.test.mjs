import { createRequire } from "node:module";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";

const require = createRequire(import.meta.url);
const cfg = require("../desktop/config.cjs");
const temporaryDirectories = [];

function temporaryDirectory() {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), "thirteen-desktop-"));
  temporaryDirectories.push(directory);
  return directory;
}

afterEach(() => {
  for (const directory of temporaryDirectories.splice(0)) {
    fs.rmSync(directory, { recursive: true, force: true });
  }
});

describe("desktop server address", () => {
  it("accepts the deployed domain with or without a scheme and keeps the origin", () => {
    expect(cfg.normalizeServerAddress("https://notes.example.com")).toBe(
      "https://notes.example.com",
    );
    expect(cfg.normalizeServerAddress("notes.example.com")).toBe(
      "https://notes.example.com",
    );
    expect(
      cfg.normalizeServerAddress(
        "  https://notes.example.com/c/docs?x=1#top  ",
      ),
    ).toBe("https://notes.example.com");
    expect(cfg.normalizeServerAddress("example.com:8443")).toBe(
      "https://example.com:8443",
    );
  });

  it("uses plain HTTP for loopback shorthand and preserves explicit HTTP", () => {
    expect(cfg.normalizeServerAddress("localhost:18141")).toBe(
      "http://localhost:18141",
    );
    expect(cfg.normalizeServerAddress("127.0.0.1:18713")).toBe(
      "http://127.0.0.1:18713",
    );
    expect(cfg.normalizeServerAddress("http://192.168.1.8:18141/")).toBe(
      "http://192.168.1.8:18141",
    );
    expect(cfg.normalizeServerAddress("https://Example.COM/")).toBe(
      "https://example.com",
    );
  });

  it("rejects empty input, other protocols, credentials, and malformed addresses", () => {
    for (const address of [
      "",
      "   ",
      "ftp://example.com",
      "file:///etc/passwd",
      "javascript:alert(1)",
      "https://user:secret@example.com",
      "https://exa mple.com",
      "example.com:99999",
    ]) {
      expect(() => cfg.normalizeServerAddress(address)).toThrow(
        cfg.DesktopConfigError,
      );
    }
    expect(() => cfg.normalizeServerAddress("")).toThrow(
      "请填写服务器地址，例如 https://example.com",
    );
  });
});

describe("desktop server.txt", () => {
  it("parses comments, BOM, CRLF, and the local keyword", () => {
    expect(cfg.parseConfigText("")).toEqual({ mode: "unset" });
    expect(cfg.parseConfigText("# 说明\n\r\n")).toEqual({ mode: "unset" });
    expect(
      cfg.parseConfigText(
        "\uFEFF# 十三页服务器\r\n\r\nhttps://notes.example.com/\r\n",
      ),
    ).toEqual({ mode: "remote", origin: "https://notes.example.com" });
    expect(cfg.parseConfigText("\uFEFF  LOCAL  \n")).toEqual({
      mode: "local",
    });
  });

  it("points to server.txt in a clear error for invalid files", () => {
    expect(() =>
      cfg.parseConfigText("https://a.example\nhttps://b.example"),
    ).toThrow(/只能填写一行/);
    expect(() => cfg.parseConfigText("ftp://example.com")).toThrow(
      /配置文件中的服务器地址无效/,
    );
  });

  it("reads a missing file as unset and round-trips both choices", () => {
    const directory = temporaryDirectory();
    const file = path.join(directory, "ThirteenPagesData", "server.txt");
    expect(cfg.readConfig(file)).toEqual({ mode: "unset" });

    expect(
      cfg.writeConfig(file, {
        action: "remote",
        address: "notes.example.com/",
      }),
    ).toBe("https://notes.example.com");
    expect(fs.readFileSync(file, "utf8")).toBe(
      "https://notes.example.com\n",
    );
    expect(cfg.readConfig(file)).toEqual({
      mode: "remote",
      origin: "https://notes.example.com",
    });

    expect(cfg.writeConfig(file, { action: "local" })).toBe("local");
    expect(cfg.readConfig(file)).toEqual({ mode: "local" });
    expect(fs.readdirSync(path.dirname(file))).toEqual(["server.txt"]);
  });

  it("does not overwrite a good config when the new choice is invalid", () => {
    const directory = temporaryDirectory();
    const file = path.join(directory, "server.txt");
    cfg.writeConfig(file, { action: "local" });
    expect(() =>
      cfg.writeConfig(file, { action: "remote", address: "ftp://bad" }),
    ).toThrow(cfg.DesktopConfigError);
    expect(fs.readFileSync(file, "utf8")).toBe("local\n");
    expect(fs.readdirSync(directory)).toEqual(["server.txt"]);
  });
});

describe("desktop data directories", () => {
  it("keeps portable data beside the macOS app and Windows executable", () => {
    const mac = cfg.resolveDesktopPaths({
      installed: false,
      platform: "darwin",
      execPath:
        "/Users/example/Apps/ThirteenPages-0.2-darwin-arm64/Thirteen Pages.app/Contents/MacOS/Thirteen Pages",
      appData: "/Users/example/Library/Application Support",
    });
    expect(mac.baseDirectory).toBe(
      "/Users/example/Apps/ThirteenPages-0.2-darwin-arm64/ThirteenPagesData",
    );
    expect(mac.configFile).toBe(path.join(mac.baseDirectory, "server.txt"));
    expect(mac.profileDirectory).toBe(path.join(mac.baseDirectory, "Profile"));

    const windows = cfg.resolveDesktopPaths({
      installed: false,
      platform: "win32",
      execPath: "/Users/example/Desktop/ThirteenPages-0.2-win32-x64/Thirteen Pages.exe",
      appData: "/Users/example/AppData/Roaming",
    });
    expect(windows.baseDirectory).toBe(
      "/Users/example/Desktop/ThirteenPages-0.2-win32-x64/ThirteenPagesData",
    );
  });

  it("puts installed data under the user's application-data directory", () => {
    const mac = cfg.resolveDesktopPaths({
      installed: true,
      platform: "darwin",
      execPath: "/Applications/Thirteen Pages.app/Contents/MacOS/Thirteen Pages",
      appData: "/Users/example/Library/Application Support",
    });
    expect(mac.baseDirectory).toBe(
      "/Users/example/Library/Application Support/ThirteenPagesData",
    );
    expect(mac.configFile).toBe(
      "/Users/example/Library/Application Support/ThirteenPagesData/server.txt",
    );
    expect(mac.installed).toBe(true);
  });
});

describe("desktop settings appearance", () => {
  it("keeps the original white, blue and system-font workspace palette", () => {
    const html = fs.readFileSync("desktop/setup.html", "utf8");
    const main = fs.readFileSync("desktop/main.cjs", "utf8");
    expect(html).toContain("--background: #ffffff;");
    expect(html).toContain("--ink: #222934;");
    expect(html).toContain("--accent: #346ee8;");
    expect(html).toContain("--accent-hover: #2862de;");
    expect(html).toContain("--accent-soft: #edf3ff;");
    expect(html).toContain('"PingFang SC"');
    expect(html).not.toMatch(/Songti|Noto Serif|--paper|--accent-dark/i);
    expect(html).not.toMatch(/#f4f0e8|#f6f1e7|#285a4b|#1d4338|#e5ecdf/i);
    expect(html).toContain('placeholder="https://example.com"');
    expect(html).not.toContain("luenote.luen0511.com");
    expect(main.match(/backgroundColor: "#ffffff"/g)).toHaveLength(2);
    expect(main).toContain("autoHideMenuBar: true");
    expect(main).not.toMatch(/#f4f0e8|#f6f1e7/i);
  });
});

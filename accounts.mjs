import { deployment, allowAccount } from "./deployment.mjs";
import fs from "node:fs";
import {
  randomBytes,
  randomInt,
  scrypt,
  timingSafeEqual,
  createHash,
} from "node:crypto";
import { promisify } from "node:util";
import nodemailer from "nodemailer";
import { collectionStore } from "./collections.mjs";
const derive = promisify(scrypt),
  token = () => randomBytes(32).toString("hex");
const digest = (s) => createHash("sha256").update(s).digest("hex");
const check = (ok, msg = "没有权限") => {
  if (!ok) throw Error(msg);
};
const clean = (v) => (typeof v === "string" ? v.trim() : "");
const email = (v) => clean(v).toLowerCase();
const valid = (v) =>
  /^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}$/i.test(v) && v.length <= 254;
export function accounts(dir, wss, rooms, sendMail, now = Date.now) {
  const config = deployment(process.env);
  const path = dir + "/accounts.json",
    admin = dir + "/admin.token";
  if (!fs.existsSync(admin))
    fs.writeFileSync(admin, token(), { mode: 0o600, flag: "wx" });
  const temporary = dir + "/../temporary-smtp.json";
  const bootstrapMail = () =>
    fs.existsSync(temporary)
      ? JSON.parse(fs.readFileSync(temporary, "utf8"))
      : null;
  const systemMail = () =>
    db.systemMail || bootstrapMail();
  // Global mail is an optional shared sender. It never becomes the sender for
  // account recovery or login codes: those always belong to systemMail.
  const globalMail = () => db.globalMail || systemMail();
  const spaceMail = (space) => space?.mail || globalMail();
  const db = fs.existsSync(path)
    ? JSON.parse(fs.readFileSync(path, "utf8"))
    : { users: {}, spaces: {} };
  function save() {
    fs.writeFileSync(path + ".tmp", JSON.stringify(db), { mode: 0o600 });
    fs.renameSync(path + ".tmp", path);
  }
  // Upgrades from the unified sender always become the dedicated system
  // sender. Existing per-space senders remain space overrides.
  if (Object.prototype.hasOwnProperty.call(db, "mail")) {
    if (!db.systemMail) db.systemMail = db.mail;
    delete db.mail;
    save();
  }
  // Sessions are bearer credentials, so persist only their SHA-256 digests.
  // Keeping them on disk lets a server restart or deployment preserve logins.
  const sessionFile = dir + "/sessions.json",
    SESSION_TTL = 30 * 86400000,
    sessions = new Map(),
    codes = new Map(),
    limits = new Map(),
    mailLimits = new Map();
  const MAIL_INTERVAL = 60000,
    MAIL_MAX_CONSECUTIVE = 5,
    MAIL_COOLDOWN = 900000,
    LOGIN_CODE_TTL = 600000;
  const sid = (req) =>
    req.headers.cookie?.match(
      /(?:^|; *)ink_session=([a-f0-9]{64})(?:;|$)/,
    )?.[1];
  const sessionKey = (req) => {
    const id = sid(req);
    return id ? digest(id) : undefined;
  };
  function saveSessions() {
    const active = {};
    for (const [key, value] of sessions)
      if (value.until > now()) active[key] = value;
    try {
      fs.writeFileSync(
        sessionFile + ".tmp",
        JSON.stringify({ version: 1, sessions: active }),
        { mode: 0o600 },
      );
      fs.chmodSync(sessionFile + ".tmp", 0o600);
      fs.renameSync(sessionFile + ".tmp", sessionFile);
    } catch (e) {
      console.error("无法保存登录会话:", e.message);
    }
  }
  try {
    const saved = JSON.parse(fs.readFileSync(sessionFile, "utf8"));
    for (const [key, value] of Object.entries(saved.sessions || {})) {
      if (
        !/^[a-f0-9]{64}$/.test(key) ||
        !value ||
        typeof value !== "object" ||
        !Number.isFinite(value.until) ||
        value.until <= now()
      )
        continue;
      sessions.set(key, {
        id: typeof value.id === "string" ? value.id : undefined,
        manager: typeof value.manager === "string" ? value.manager : null,
        admin: value.admin === true,
        room: typeof value.room === "string" ? value.room : undefined,
        until: value.until,
      });
    }
  } catch (e) {
    if (e.code !== "ENOENT") console.error("无法读取登录会话:", e.message);
  }
  function user(req) {
    const s = sessions.get(sessionKey(req));
    return s?.until > now() ? db.users[s.id] : undefined;
  }
  function revoke(filter) {
    let changed = false;
    for (const [key, s] of sessions)
      if (filter(s)) {
        sessions.delete(key);
        changed = true;
      }
    for (const key of sessions.keys())
      if (sessions.get(key).until <= now()) {
        sessions.delete(key);
        changed = true;
      }
    if (changed) saveSessions();
    for (const ws of wss.clients)
      if (ws.invalid?.()) {
        ws.denied = true;
        ws.close(4003);
      }
  }
  setInterval(() => {
    revoke((s) => s.until <= now());
    for (const map of [limits, codes])
      for (const [k, v] of map) if (v.until <= now()) map.delete(k);
    for (const [address, v] of mailLimits)
      if (v.last + MAIL_COOLDOWN <= now()) mailLimits.delete(address);
  }, 30000).unref();
  function limit(key, n) {
    let v = limits.get(key);
    if (!v || v.until < now())
      limits.set(key, (v = { until: now() + 60000, n: 0 }));
    check(++v.n <= n, "请求频繁，请稍后再试");
  }
  // One outbound-mail budget per address across every kind of system mail.
  // Five accepted sends (each at least a minute apart) trigger a 15-minute
  // pause; the next accepted send starts a fresh streak.
  function takeMail(address) {
    const at = now();
    let v = mailLimits.get(address);
    if (!v) mailLimits.set(address, (v = { last: 0, count: 0, blockedUntil: 0 }));
    const wait = (until) => Math.max(1, Math.ceil((until - at) / 1000));
    function tooSoon(seconds) {
      const error = Error("发送过于频繁，请稍后再试");
      error.retryAfter = seconds;
      return error;
    }
    if (v.blockedUntil > at) throw tooSoon(wait(v.blockedUntil));
    if (v.last && at - v.last < MAIL_INTERVAL)
      throw tooSoon(wait(v.last + MAIL_INTERVAL));
    if (v.blockedUntil && v.blockedUntil <= at) {
      v.blockedUntil = 0;
      v.count = 0;
    } else if (v.last && at - v.last >= MAIL_COOLDOWN) v.count = 0;
    v.last = at;
    v.count += 1;
    if (v.count >= MAIL_MAX_CONSECUTIVE) {
      v.blockedUntil = at + MAIL_COOLDOWN;
      v.count = 0;
      return { retryAfter: MAIL_COOLDOWN / 1000 };
    }
    return { retryAfter: MAIL_INTERVAL / 1000 };
  }
  function member(id, u) {
    const s = db.spaces[id];
    return u && s?.members?.[u.id];
  }
  const isPersonal = (r) =>
    Boolean(r.space && r.createdBy && r.visibility === "personal");
  function personalLayout(u, spaceId, create = false) {
    if (create) {
      u.layouts ??= {};
      u.layouts[spaceId] ??= { folders: [], locations: {} };
    }
    return u.layouts?.[spaceId] || { folders: [], locations: {} };
  }
  function canDeleteDoc(u, spaceId, room) {
    const rights = member(spaceId, u);
    if (!rights || !room || room.space !== spaceId || room.deleted) return false;
    return isPersonal(room)
      ? room.createdBy === u.id && (rights.edit || rights.manage)
      : rights.manage || (room.createdBy === u.id && rights.edit);
  }
  function discardDocs(u, spaceId, ids) {
    const s = db.spaces[spaceId];
    const unique = [...new Set(ids)];
    for (const id of unique) {
      const room = rooms.records[id];
      if (!room || room.deleted || room.space !== spaceId) continue;
      check(canDeleteDoc(u, spaceId, room), "文件夹内有其他成员创建的协作文档，只有空间所有者可以连同删除");
    }
    const gone = new Set();
    for (const id of unique) {
      const room = rooms.records[id];
      if (!room || room.deleted || room.space !== spaceId) continue;
      room.deleted = now();
      room.links = {};
      gone.add(id);
      if (s.locations) delete s.locations[id];
      for (const account of Object.values(db.users))
        if (account.layouts?.[spaceId]?.locations)
          delete account.layouts[spaceId].locations[id];
    }
    if (gone.size) {
      for (const collection of Object.values(db.collections || {}))
        for (const id of gone) delete collection.items?.[id];
      rooms.save();
      for (const ws of wss.clients)
        if (gone.has(ws.roomId)) {
          ws.denied = true;
          ws.close(4003, "document removed");
        }
    }
  }
  function canPlace(u, spaceId, zone, folderId) {
    if (!member(spaceId, u)) return false;
    if (!folderId) return true;
    const layout =
      zone === "personal" ? personalLayout(u, spaceId) : db.spaces[spaceId];
    return !!layout.folders?.some((f) => f.id === folderId);
  }
  function place(u, spaceId, docId, zone, folderId) {
    const room = rooms.records[docId];
    if (!canPlace(u, spaceId, zone, folderId) || !room || room.space !== spaceId)
      return false;
    const layout =
      zone === "personal" ? personalLayout(u, spaceId, true) : db.spaces[spaceId];
    const locations = (layout.locations ??= {});
    if (folderId) locations[docId] = folderId;
    else delete locations[docId];
    save();
    return true;
  }
  const collectionsStore = collectionStore({
    db, rooms, member, isPersonal, personalLayout, check, canDeleteDoc,
    discardDocs, now,
  });
  function view(u) {
    if (!u) return {};
    const spaces = Object.values(db.spaces)
      .filter((s) => member(s.id, u))
      .map((s) => {
        const owner = s.creator === u.id;
        const layout = personalLayout(u, s.id);
        return {
          id: s.id,
          name: s.name,
          currentUserId: u.id,
          owner,
          ...(owner && s.guides ? {
            pendingGuides: ["personal", "collab"].filter(zone =>
              !Object.values(rooms.records).some(room =>
                room.space === s.id && room.guide === zone)),
          } : {}),
          ...member(s.id, u),
          team: Object.keys(s.members).length > 1,
          people: Object.entries(s.members).map(([id, p]) => ({
            id, name: db.users[id]?.name || "已移除成员", ...p,
          })),
          members: owner
            ? Object.entries(s.members).map(([id, p]) => ({
                name: db.users[id].name,
                ...p,
              }))
            : [],
          folders: s.folders || [],
          personalFolders: layout.folders || [],
          docs: Object.entries(rooms.records)
            .filter(
              ([, r]) =>
                !r.deleted &&
                r.space === s.id &&
                (!isPersonal(r) || r.createdBy === u.id),
            )
            .map(([id, r]) => {
              const zone = isPersonal(r) ? "personal" : "collab";
              return {
                id,
                title: r.title,
                emoji: r.emoji || "📄",
                zone,
                mine: !!r.createdBy && r.createdBy === u.id,
                folderId:
                  zone === "personal"
                    ? layout.locations?.[id]
                    : s.locations?.[id],
                favorite: u.favorites?.includes(id),
              };
            }),
          collections: collectionsStore.list(u, s),
        };
      });
    return {
      name: u.name,
      shareOrigin: config.share,
      email: u.email,
      spaces: spaces.sort((a, b) => Number(b.owner) - Number(a.owner)),
      external: Object.keys(u.links || {}).flatMap((key) => {
        const entry = rooms.find(key);
        if (!entry?.link) return [];
        const privateInvite =
          isPersonal(entry.room) && entry.room.createdBy !== u.id;
        return !member(entry.room.space, u) || privateInvite
          ? [
              {
                id: key,
                title: entry.room.title,
                zone: isPersonal(entry.room) ? "personal" : "collab",
                mine: false,
                invitation: true,
                role: entry.link.role,
              },
            ]
          : [];
      }),
    };
  }
  function remember(u, key) {
    if (!u.links[key]) {
      u.links[key] = true;
      save();
    }
  }
  function newSpace(u, name) {
    check(name && name.length <= 60, "请填写空间名称");
    const id = token();
    db.spaces[id] = {
      id,
      name,
      creator: u.id,
      guides: true,
      members: { [u.id]: { edit: true, manage: true } },
    };
    return id;
  }
  const find = (name) =>
    Object.values(db.users).find(
      (u) => u.email === email(name) || u.name.toLowerCase() === email(name),
    );
  function publicMail(scope, space) {
    const own =
      scope === "system"
        ? db.systemMail
        : scope === "global"
          ? db.globalMail
          : space?.mail;
    const current =
      scope === "system"
        ? systemMail()
        : scope === "global"
          ? globalMail()
          : spaceMail(space);
    if (!current) return null;
    return {
      host: current.host,
      port: current.port,
      from: current.from,
      login: current.login,
      hasPassword: !!current.password,
      scope,
      source: own
        ? "saved"
        : scope === "system"
          ? "bootstrap"
          : scope === "global"
            ? db.systemMail
              ? "system"
              : "bootstrap"
            : db.globalMail
              ? "global"
              : db.systemMail
                ? "system"
                : "bootstrap",
      inherited: !own,
    };
  }
  function mailCandidate(b, stored) {
    const host = clean(b.host).toLowerCase(),
      port = Number(b.port),
      from = email(b.email ?? b.from),
      login = clean(b.name ?? b.login),
      pass = typeof b.password === "string" ? b.password : "";
    check(
      valid(from) &&
        login &&
        [465, 587].includes(port) &&
        /^[a-z0-9.-]+\.[a-z]+$/.test(host),
      "请检查 SMTP 参数",
    );
    const password = pass || stored?.password;
    check(password, "请填写 SMTP 密码或授权码");
    return { host, port, from, login, password, requireTLS: true };
  }
  async function mail(config, to, subject, text) {
    check(config, "尚未配置发件邮箱");
    const { host, port, login, password, from } = config;
    const message = { from, to, subject, text };
    if (sendMail) return sendMail(message);
    const transport = nodemailer.createTransport({
      host,
      port,
      secure: port === 465,
      name: config.name,
      requireTLS: config.requireTLS !== false,
      auth: { user: login, pass: password },
      connectionTimeout: 8000,
      socketTimeout: 15000,
    });
    await transport.sendMail(message).catch(() => {
      throw Error("邮件发送失败，请检查 SMTP 设置");
    });
  }
  async function handle(req, res) {
    res.setHeader("Cache-Control", "no-store");
    res.setHeader("Content-Type", "application/json");
    try {
      const origin = req.headers.origin;
      check(allowAccount(req, config), "请通过 HTTPS 或本机地址登录");
      let raw = "";
      req.setEncoding("utf8");
      for await (const chunk of req) {
        raw += chunk;
        // Collection schemas and saved views can legitimately be larger than
        // other account actions. Keep the tight limit for everything else.
        check(raw.length <= 512 * 1024, "请求过大");
      }
      const b = JSON.parse(raw),
        a = b.action;
      if (a !== "collection") check(raw.length <= 8192, "请求过大");
      let u = user(req),
        selected,
        createdFolder,
        createdCollection;
      const address = email(b.email),
        pass = typeof b.password === "string" ? b.password : "",
        name = clean(b.name);
      const s = /^[a-f0-9]{64}$/.test(b.space) ? db.spaces[b.space] : null;
      function login(account, room, admin = false) {
        if (!room) u = account;
        const key = token();
        const previous = sessionKey(req);
        if (previous) sessions.delete(previous);
        sessions.set(digest(key), {
          id: u?.id,
          manager: room ? account.id : null,
          admin,
          room,
          until: now() + SESSION_TTL,
        });
        saveSessions();
        res.setHeader(
          "Set-Cookie",
          "ink_session=" +
            key +
            "; Path=/collab; HttpOnly; SameSite=Lax; Max-Age=" +
            Math.floor(SESSION_TTL / 1000) +
            (origin.startsWith("https:") ? "; Secure" : ""),
        );
        revoke(() => false);
      }
      // Folder creation and multi-document import issue one account action per
      // document/folder. Login, registration and email keep their own limits.
      if (a !== "state") limit("total", 10000);
      if (a === "register") limit("registrations", 20);
      if (a === "register" || a === "reset") {
        check(pass.length >= 10 && pass.length <= 256, "密码需为 10–256 位");
        const salt = token(),
          hash = (await derive(pass, salt, 64)).toString("hex");
        if (a === "register") {
          check(
            valid(address) && /^[\p{L}\p{N}_.-]{2,32}$/u.test(name),
            "请填写有效邮箱和 2–32 位账号",
          );
          check(!find(address) && !find(name), "账号或邮箱已使用");
          const id = token();
          db.users[id] = { id, name, email: address, salt, hash, links: {} };
          selected = newSpace(db.users[id], name + " 的空间");
          save();
          login(db.users[id]);
        } else {
          const key = digest(clean(b.token)),
            ticket = codes.get(key);
          check(
            ticket?.kind === "reset" && ticket.until > now(),
            "链接无效或已过期",
          );
          const account = db.users[ticket.id];
          Object.assign(account, { salt, hash });
          save();
          for (const [k, t] of codes) if (t.id === ticket.id) codes.delete(k);
          revoke((s) => s.id === ticket.id || s.manager === ticket.id);
          login(account);
        }
      } else if (a === "login") {
        limit("login" + email(name), 10);
        const account = find(name),
          hash = await derive(pass, account?.salt || token(), 64);
        check(
          account && timingSafeEqual(hash, Buffer.from(account.hash, "hex")),
          "账号或密码错误",
        );
        login(account);
      } else if (a === "login-code") {
        check(valid(address), "请填写有效邮箱");
        const config = systemMail();
        check(config, "尚未配置系统发件邮箱");
        const budget = takeMail(address);
        const account = Object.values(db.users).find(
          (item) => item.email === address,
        );
        // Unknown addresses get the same response and consume the same budget,
        // so this endpoint cannot be used to probe registered emails or to
        // flood arbitrary inboxes.
        if (account) {
          const code = String(randomInt(100000, 1000000)),
            key = "login" + account.id;
          codes.set(key, {
            id: account.id,
            kind: "login",
            hash: digest(code),
            until: now() + LOGIN_CODE_TTL,
            tries: 0,
          });
          try {
            await mail(
              config,
              address,
              "十三页 · 登录验证码",
              `登录验证码 ${code}，${LOGIN_CODE_TTL / 60000} 分钟内有效。\n请勿将验证码转发给他人。`,
            );
          } catch (error) {
            codes.delete(key);
            throw error;
          }
        }
        res.end(JSON.stringify({ ok: true, retryAfter: budget.retryAfter }));
        return;
      } else if (a === "email-login") {
        check(valid(address), "请填写有效邮箱");
        limit("login" + address, 10);
        const account = Object.values(db.users).find(
          (item) => item.email === address,
        );
        const key = account && "login" + account.id,
          ticket = key && codes.get(key);
        let accepted =
          !!ticket &&
          ticket.kind === "login" &&
          ticket.until > now() &&
          ticket.tries < 5;
        if (accepted) {
          ticket.tries += 1;
          accepted = ticket.hash === digest(clean(b.code));
          if (!accepted && ticket.tries >= 5) codes.delete(key);
        }
        check(account && accepted, "验证码错误或已失效");
        codes.delete(key);
        login(account);
      } else if (a === "logout") {
        revoke((v) => v === sessions.get(sessionKey(req)));
        u = null;
        res.setHeader(
          "Set-Cookie",
          "ink_session=; Path=/collab; HttpOnly; SameSite=Lax; Max-Age=0",
        );
      } else if (a === "forgot") {
        check(valid(address), "请填写邮箱");
        const config = systemMail();
        check(config, "尚未配置系统发件邮箱");
        takeMail(address);
        const account = find(address);
        if (account) {
          const key = token();
          codes.set(digest(key), {
            id: account.id,
            kind: "reset",
            until: now() + 900000,
          });
          await mail(
            config,
            address,
            "十三页 · 重置密码",
            "15 分钟内打开以下链接重置密码\n" +
              (process.env.INK_PUBLIC_URL || origin) +
              "/#reset=" +
              key,
          );
        }
      } else if (a === "token") {
        const entry = rooms.find(b.room);
        check(entry && entry.room.owner === b.token, "管理密钥与房间不匹配");
        login({}, entry.id, true);
      } else if (a === "code" || a === "recover") {
        const entry = rooms.find(b.room),
          account = find(address);
        check(
          entry &&
            account &&
            account.email === address &&
            member(entry.room.space, account)?.manage,
          "该邮箱不是文档管理者邮箱",
        );
        const key = "manager" + account.id + entry.id;
        if (a === "code") {
          const config = systemMail();
          check(config, "尚未配置系统发件邮箱");
          takeMail(address);
          const code = String(randomInt(100000, 1000000));
          codes.set(key, {
            id: account.id,
            hash: digest(code),
            until: now() + 300000,
            tries: 0,
          });
          await mail(
            config,
            address,
            "十三页 · 管理验证",
            "管理验证码 " + code + "，5 分钟内有效。",
          );
        } else {
          const t = codes.get(key);
          check(
            t &&
              t.until > now() &&
              ++t.tries <= 5 &&
              t.hash === digest(clean(b.code)),
            "验证码错误或已失效",
          );
          codes.delete(key);
          login(account, entry.id);
        }
      } else if (a === "mail" || a === "mailTest") {
        // System mail is reserved for account security. Global mail is an
        // optional shared default, and every space may override it. Inherited
        // credentials are only reused for the same SMTP endpoint/account and
        // are never copied into another scope without an explicit password.
        const scope =
          b.scope === undefined ? "system" : clean(b.scope);
        check(
          ["system", "global", "space"].includes(scope),
          "未知邮箱配置范围",
        );
        if (scope === "space") {
          check(
            u && s && s.creator === u.id,
            "只有空间所有者可以配置空间邮箱",
          );
        } else {
          let authorized = false;
          try {
            authorized =
              clean(b.admin) === fs.readFileSync(admin, "utf8").trim();
          } catch {}
          check(authorized, "管理令牌不正确");
        }
        const status = () =>
          publicMail(scope, scope === "space" ? s : undefined);
        const reply = (extra = {}) =>
          res.end(JSON.stringify({ ...view(u), mail: status(), ...extra }));
        if (a === "mail" && b.read === true) return reply();
        if (a === "mail" && b.clear === true) {
          if (scope === "system") delete db.systemMail;
          else if (scope === "global") delete db.globalMail;
          else delete s.mail;
          save();
          return reply();
        }
        const own =
          scope === "system"
            ? db.systemMail
            : scope === "global"
              ? db.globalMail
              : s.mail;
        const inherited =
          scope === "system"
            ? bootstrapMail()
            : scope === "global"
              ? systemMail()
              : globalMail();
        const requestedHost = clean(b.host).toLowerCase(),
          requestedPort = Number(b.port),
          requestedLogin = clean(b.name ?? b.login);
        const canReuseInherited =
          !own &&
          inherited &&
          inherited.host === requestedHost &&
          inherited.port === requestedPort &&
          inherited.login === requestedLogin;
        const config = mailCandidate(b, own || (canReuseInherited ? inherited : null));
        if (a === "mailTest") {
          const recipient = email(b.testEmail) || u?.email;
          check(valid(recipient), "请填写测试收件邮箱");
          limit("mailtest", 20);
          const label =
            scope === "system"
              ? "系统发件邮箱"
              : scope === "global"
                ? "全局邮箱配置"
                : `空间「${s.name}」的邮箱配置`;
          await mail(
            config,
            recipient,
            `十三页 · ${scope === "system" ? "系统邮件" : scope === "global" ? "全局邮箱" : "空间邮箱"}测试`,
            `如果你收到这封邮件，说明${label}可以正常发信。\n此邮件为配置测试，无需回复。`,
          );
          return reply({ tested: recipient });
        }
        if (scope === "system") db.systemMail = config;
        else if (scope === "global") db.globalMail = config;
        else s.mail = config;
        save();
        return reply();
      } else if (a !== "state") {
        check(u, "请先登录");
        if (a === "collection") {
          check(s, "空间不存在");
          createdCollection = collectionsStore.act(u, s, b).collection;
        } else if (a === "space") selected = newSpace(u, name);
        else if (a === "deleteDoc") {
          const room = typeof b.doc === "string" && rooms.records[b.doc];
          const rights = s && member(s.id, u);
          check(
            s &&
              rights &&
              room &&
              room.space === s.id &&
              !room.deleted &&
              canDeleteDoc(u, s.id, room),
          );
          discardDocs(u, s.id, [b.doc]);
        } else if (
          a === "folder" ||
          a === "move" ||
          a === "favorite" ||
          a === "zone"
        ) {
          const rights = s && member(s.id, u);
          check(rights);
          const zone = b.zone === "personal" ? "personal" : "collab";
          if (a === "favorite" || a === "zone") {
            const room = typeof b.doc === "string" && rooms.records[b.doc];
            check(room && room.space === s.id && !room.deleted);
            check(!isPersonal(room) || room.createdBy === u.id);
            if (a === "favorite") {
              const ids = new Set(u.favorites);
              if (b.enabled === true) ids.add(b.doc);
              else ids.delete(b.doc);
              u.favorites = [...ids];
            } else {
              check(
                room.createdBy === u.id && (rights.edit || rights.manage),
                "只有分享者可以更改文档区域",
              );
              check(
                b.zone === "personal" || b.zone === "collab",
                "未知文档区域",
              );
              collectionsStore.detachDoc(b.doc);
              room.visibility = b.zone;
              if (b.zone === "collab" && u.layouts?.[s.id]?.locations)
                delete u.layouts[s.id].locations[b.doc];
              if (b.zone === "personal" && s.locations) delete s.locations[b.doc];
              rooms.save();
            }
          } else if (a === "folder") {
            check(rights.edit || rights.manage);
            const layout =
              zone === "personal" ? personalLayout(u, s.id, true) : s;
            const folders = (layout.folders ??= []);
            const folder = folders.find((f) => f.id === b.folder);
            const locations = (layout.locations ??= {});
            if (b.remove) {
              check(folder);
              const doomed = new Set([folder.id]);
              let found = true;
              while (found) {
                found = false;
                for (const f of folders)
                  if (!doomed.has(f.id) && doomed.has(f.parentId)) {
                    doomed.add(f.id);
                    found = true;
                  }
              }
              const affected = Object.keys(locations).filter((key) =>
                doomed.has(locations[key]),
              );
              for (const id of affected) {
                const room = rooms.records[id];
                if (room && !room.deleted && room.space === s.id)
                  check(
                    canDeleteDoc(u, s.id, room),
                    "文件夹内有其他成员创建的协作文档，只有空间所有者可以连同删除",
                  );
              }
              for (const key of affected) delete locations[key];
              discardDocs(u, s.id, affected);
              layout.folders = folders.filter((f) => !doomed.has(f.id));
            } else {
              check(name && name.length <= 80, "请输入文件夹名称");
              if (b.folder) {
                check(folder);
                check(
                  !folders.some(
                    (f) =>
                      f !== folder &&
                      (f.parentId || null) === (folder.parentId || null) &&
                      f.title === name,
                  ),
                  "已存在同名文件夹",
                );
                folder.title = name;
              } else {
                check(folders.length < 500);
                const parentId = b.parent || undefined;
                if (parentId)
                  check(
                    folders.some((f) => f.id === parentId),
                    "上级文件夹不存在",
                  );
                check(
                  !folders.some(
                    (f) =>
                      (f.parentId || undefined) === parentId && f.title === name,
                  ),
                  "已存在同名文件夹",
                );
                createdFolder = token();
                folders.push({ id: createdFolder, title: name, parentId });
              }
            }
          } else {
            check(rights.edit || rights.manage);
            const room = typeof b.doc === "string" && rooms.records[b.doc];
            check(room && room.space === s.id && !room.deleted);
            const docZone = isPersonal(room) ? "personal" : "collab";
            if (docZone === "personal") check(room.createdBy === u.id);
            const layout =
              docZone === "personal" ? personalLayout(u, s.id, true) : s;
            const folder = (layout.folders || []).find(
              (f) => f.id === b.folder,
            );
            const locations = (layout.locations ??= {});
            if (b.folder) {
              check(folder);
              locations[b.doc] = folder.id;
            } else delete locations[b.doc];
            if (docZone === "collab" && u.layouts?.[s.id]?.locations)
              delete u.layouts[s.id].locations[b.doc];
          }
        } else if (a === "member") {
          check(s && s.creator === u.id);
          const target = find(name);
          check(
            target &&
              target.name.toLowerCase() === name.toLowerCase() &&
              target !== u,
            "请输入其他已注册账号",
          );
          if (b.remove) delete s.members[target.id];
          else
            s.members[target.id] = {
              edit: b.edit === true,
              manage: b.manage === true,
            };
        } else if (a === "bind") {
          check(s && s.creator === u.id);
          const r = rooms.find(b.room)?.room;
          check(
            r && !r.space && !r.creator && r.owner === b.token,
            "仅能凭管理令牌接管未绑定的旧文档",
          );
          r.space = s.id;
          rooms.save();
        } else throw Error("未知操作");
        save();
        revoke(() => false);
      }
      res.end(JSON.stringify({ ...view(u), selected, createdFolder, createdCollection }));
    } catch (e) {
      const result = { error: e.message };
      if (Number.isFinite(e.retryAfter)) result.retryAfter = e.retryAfter;
      res
        .writeHead(e.retryAfter ? 429 : 400)
        .end(JSON.stringify(result));
    }
  }
  function recovered(req, id, space) {
    const s = sessions.get(sessionKey(req));
    return (
      s?.room === id &&
      s.until > now() &&
      (s.admin || member(space, db.users[s.manager])?.manage)
    );
  }
  return { user, handle, member, view, remember, recovered, canPlace, place };
}

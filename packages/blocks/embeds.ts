import type { Plugin } from "./index";
import { asset, valid } from "../io";
import { tr } from "../i18n";
import purify from "dompurify";

export const formats: Record<string, string[]> = {
  htmlEmbed: [
    tr("嵌入 HTML"),
    '<section style="padding:24px;background:#eef4ff;border-radius:12px"><h2>Hello world</h2><p>HTML + CSS</p></section>',
  ],
  treeDiagram: [
    tr("树状图"),
    "Project\n  src\n    index.ts\n    styles.css\n  README.md",
  ],
  videoEmbed: [
    tr("嵌入视频"),
    "https://…/video.mp4 · YouTube · Vimeo · Bilibili",
  ],
  audioEmbed: [
    tr("嵌入音频"),
    "MP3 · Spotify · Apple Music · SoundCloud · 网易云音乐 · QQ 音乐",
  ],
};
export function tree(source: string) {
  const root = document.createElement("div");
  root.className = "ink-tree";
  const stack: HTMLDetailsElement[] = [];
  const lines = source
    .replace(/\t/g, "  ")
    .split(/\r?\n/)
    .filter((x) => x.trim());
  if (!lines.length || lines.length > 500)
    throw Error(tr("树状图限 1 至 500 行"));
  for (const line of lines) {
    const depth = (line.length - line.trimStart().length) / 2;
    if (!Number.isInteger(depth) || depth > stack.length || depth > 20)
      throw Error(tr("每级缩进两个空格，最多 20 级"));
    stack.length = depth;
    const node = document.createElement("details"),
      title = document.createElement("summary");
    node.open = true;
    title.textContent = line.trim();
    title.addEventListener("mousedown", (event) => event.stopPropagation());
    title.addEventListener("keydown", (event) => event.stopPropagation());
    title.addEventListener("click", (event) => {
      event.preventDefault();
      event.stopPropagation();
      if (node.children.length > 1) node.open = !node.open;
    });
    node.append(title);
    (stack.at(-1) || root).append(node);
    stack.push(node);
  }
  return root;
}
function player(u: URL) {
  const host = u.hostname.replace(/^(www|m)\./, "");
  if (["youtube.com", "youtu.be", "youtube-nocookie.com"].includes(host)) {
    const id = u.searchParams.get("v") || u.pathname.split("/").pop();
    if (id && /^[\w-]{11}$/.test(id))
      return "https://www.youtube-nocookie.com/embed/" + id;
  }
  const bv = u.pathname.match(/\/(BV[\w]+)\/?$/);
  if (host === "bilibili.com" && bv)
    return "https://player.bilibili.com/player.html?autoplay=0&bvid=" + bv[1];
  if (host === "vimeo.com" || host === "player.vimeo.com") {
    const id = u.pathname.match(/^\/(?:video\/)?(\d+)$/)?.[1];
    if (id) return "https://player.vimeo.com/video/" + id;
  }
  if (
    host === "player.bilibili.com" &&
    /^BV[\w]+$/.test(u.searchParams.get("bvid") || "")
  )
    return (
      "https://player.bilibili.com/player.html?autoplay=0&bvid=" +
      u.searchParams.get("bvid")
    );
}

function neteasePlayer(url: URL) {
  const route = url.hash.startsWith("#/")
    ? new URL(url.origin + url.hash.slice(1))
    : url;
  const match = route.pathname.match(
    /^\/(?:m\/|share\/)?(song|album|playlist|program)(?:\/(\d+))?\/?$/,
  );
  const id = match?.[2] || route.searchParams.get("id");
  const type = match
    ? new Map([
        ["song", "2"],
        ["album", "1"],
        ["playlist", "0"],
        ["program", "3"],
      ]).get(match[1])
    : route.pathname === "/outchain/player"
      ? route.searchParams.get("type")
      : null;
  if (!id || !/^[1-9]\d{0,19}$/.test(id) || !type || !/^[0123]$/.test(type))
    return;
  const height = type === "0" || type === "1" ? 430 : 66;
  return {
    src:
      "https://music.163.com/outchain/player?type=" +
      type +
      "&id=" +
      id +
      "&auto=0&height=" +
      height,
    height: height + 20,
  };
}

function audioPreview(
  source: string,
  resolve?: (url: string) => Promise<string>,
) {
  if (!asset(source) && !valid(source, false)) throw Error(tr("无效链接"));
  const url = asset(source) ? undefined : new URL(source);
  const host = url?.hostname.replace(/^www\./, "");
  const netease = host === "music.163.com" || host === "y.music.163.com";
  const player = netease && url ? neteasePlayer(url) : undefined;
  let embed = player?.src;
  if (
    host === "open.spotify.com" &&
    /^\/(?:intl-[a-z]+\/)?(?:embed\/)?(track|album|playlist|episode|show)\/[a-zA-Z0-9]+\/?$/.test(
      url!.pathname,
    )
  ) {
    embed =
      "https://open.spotify.com/embed/" +
      url!.pathname.replace(/^\/(?:intl-[a-z]+\/)?(?:embed\/)?/, "");
  } else if (host === "music.apple.com" || host === "embed.music.apple.com") {
    embed = "https://embed.music.apple.com" + url!.pathname + url!.search;
  } else if (host === "soundcloud.com") {
    const widget = new URL("https://w.soundcloud.com/player/");
    widget.searchParams.set("url", "https://soundcloud.com" + url!.pathname);
    embed = widget.href;
  }
  if (
    embed ||
    (host &&
      [
        "music.163.com",
        "y.music.163.com",
        "music.apple.com",
        "y.qq.com",
        "c.y.qq.com",
        "kugou.com",
        "kuwo.cn",
        "on.soundcloud.com",
        "spotify.link",
      ].includes(host))
  ) {
    const wrapper = document.createElement("div");
    if (embed) {
      const frame = document.createElement("iframe");
      frame.title = tr("嵌入音频");
      if (player) {
        frame.style.height = player.height + "px";
        frame.title = tr("网易云音乐");
      }
      frame.src = embed;
      frame.loading = "lazy";
      frame.setAttribute(
        "sandbox",
        "allow-scripts allow-same-origin allow-presentation",
      );
      wrapper.append(frame);
    }
    const link = document.createElement("a");
    link.className = "ink-audio-link";
    link.href = source;
    link.target = "_blank";
    link.rel = "noopener noreferrer";
    link.title = netease ? tr("网易云音乐") : host!;
    link.textContent = tr("在原平台打开") + " ↗";
    wrapper.append(link);
    return wrapper;
  }
  const widget = document.createElement("div");
  widget.className = "ink-audio-player";
  const audio = document.createElement("audio");
  audio.controls = true;
  audio.preload = "metadata";
  audio.dataset.mediaSource = source;
  const wave = document.createElement("div");
  wave.className = "ink-audio-wave";
  wave.ariaHidden = "true";
  for (let i = 0; i < 24; i++) {
    const bar = document.createElement("i");
    bar.style.setProperty("--bar-height", 5 + ((i * 13 + i * i) % 23) + "px");
    bar.style.animationDelay = -i * 0.071 + "s";
    wave.append(bar);
  }
  const hint = document.createElement("small");
  hint.hidden = true;
  hint.textContent = tr("媒体无法播放，请检查链接");
  audio.addEventListener("playing", () => widget.classList.add("playing"));
  for (const event of ["pause", "ended", "waiting", "error"])
    audio.addEventListener(event, () => widget.classList.remove("playing"));
  audio.addEventListener("error", () => (hint.hidden = false));
  for (const event of ["mousedown", "click", "keydown"])
    audio.addEventListener(event, (e) => e.stopPropagation());
  widget.append(wave, audio, hint);
  if (asset(source)) {
    if (!resolve) hint.hidden = false;
    else
      resolve(source).then(
        (url) => {
          if (url) audio.src = url;
          else hint.hidden = false;
        },
        () => (hint.hidden = false),
      );
  } else audio.src = source;
  return widget;
}

function preview(type: string, source: string) {
  if (type === "treeDiagram") return tree(source);
  const frame = document.createElement("iframe");
  frame.title = formats[type][0];
  frame.loading = "lazy";
  frame.referrerPolicy = "no-referrer";
  if (type === "htmlEmbed") {
    const template = document.createElement("template");
    template.innerHTML = source;
    const embedded = template.content.querySelectorAll("iframe");
    if (embedded.length === 1 && !template.content.textContent?.trim()) {
      const src = embedded[0].getAttribute("src") || "";
      if (valid(src, false) && player(new URL(src)))
        return preview("videoEmbed", src);
      throw Error(tr("此 iframe 无法预览，请使用受支持的视频链接"));
    }
    frame.setAttribute("sandbox", "");
    frame.srcdoc =
      `<!doctype html><meta charset=utf-8><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; img-src data:; base-uri 'none'; form-action 'none'"><style>html,body{overflow:hidden!important}body{font:16px/1.6 system-ui;color:#263346;overflow-wrap:anywhere}img{max-width:100%}</style>` +
      purify.sanitize(source, {
        USE_PROFILES: { html: true },
        FORBID_TAGS: [
          "form",
          "input",
          "button",
          "textarea",
          "select",
          "iframe",
          "object",
          "embed",
          "base",
          "meta",
          "link",
          "audio",
          "video",
        ],
        FORBID_ATTR: [
          "href",
          "ping",
          "action",
          "target",
          "srcset",
          "srcdoc",
          "autofocus",
        ],
        ALLOWED_URI_REGEXP: /^data:image\/(png|gif|jpeg|webp);base64,/i,
      });
    return frame;
  }
  if (!valid(source, false)) throw Error(tr("无效链接"));
  const url = type === "videoEmbed" && player(new URL(source));
  if (url) {
    frame.allowFullscreen = true;
    frame.referrerPolicy = "strict-origin-when-cross-origin";
    frame.setAttribute(
      "sandbox",
      "allow-scripts allow-same-origin allow-presentation",
    );
    frame.src = url;
    return frame;
  }
  const media = document.createElement(
    type === "videoEmbed" ? "video" : "audio",
  );
  media.controls = true;
  for (const event of ["mousedown", "click", "keydown"])
    media.addEventListener(event, (ev) => ev.stopPropagation());
  // Let the browser load the first frame instead of showing a dark empty box.
  // Playback still waits for the reader to press play.
  media.preload = type === "videoEmbed" ? "auto" : "none";
  if (media instanceof HTMLVideoElement) {
    media.playsInline = true;
    media.setAttribute("playsinline", "");
  }
  media.src = source;
  media.onerror = () => {
    const msg = document.createElement("p");
    msg.textContent = tr("媒体无法播放，请检查链接");
    media.replaceWith(msg);
  };
  return media;
}
export const embeds: Plugin[] = Object.entries(formats).map(
  ([type, [label]]) => ({
    type,
    label,
    version: 1,
    defaults: { source: "" },
    validate: (p) =>
      typeof p?.source === "string" &&
      p.source.length <= 100000 &&
      (!type.match(/^(audio|video)/) ||
        valid(p.source, false) ||
        (type === "audioEmbed" && asset(p.source))),
    markdown: (b) => b.props.source,
    render(b, { editor, resolveAsset }) {
      const dom = document.createElement("div"),
        head = document.createElement("div"),
        edit = document.createElement("button");
      dom.className = "ink-embed " + type;
      dom.contentEditable = "false";
      head.textContent = label;
      if (type === "videoEmbed" || type === "audioEmbed") head.className = "media-heading";
      edit.type = "button";
      edit.textContent = tr("编辑");
      edit.onclick = () => {
        if (editor.isEditable)
          dom.dispatchEvent(
            new CustomEvent("ink-edit-embed", { bubbles: true, detail: b.id }),
          );
      };
      head.append(edit);
      dom.append(head);
      try {
        const content =
          type === "audioEmbed"
            ? audioPreview(b.props.source, resolveAsset)
            : preview(type, b.props.source);
        if (type === "audioEmbed") {
          const link = content.querySelector("a");
          if (link) {
            head.textContent = link.title;
            head.append(link, edit);
            if (content.querySelector("iframe")) {
              const hint = document.createElement("button");
              hint.type = "button";
              hint.textContent = tr("平台音量") + " ⓘ";
              hint.title = tr("请通过系统或浏览器调节此播放器音量");
              const tip = document.createElement("small");
              tip.hidden = true;
              tip.textContent = hint.title;
              hint.onclick = () => {
                tip.hidden = !tip.hidden;
                hint.ariaExpanded = String(!tip.hidden);
              };
              head.insertBefore(hint, link);
              head.append(tip);
            }
          }
          const audio = content.querySelector("audio");
          if (audio) {
            const control = document.createElement("label");
            control.className = "ink-volume";
            const range = document.createElement("input");
            range.type = "range";
            range.ariaLabel = tr("音量");
            const value = document.createElement("span");
            control.append(tr("音量"), range, value);
            audio.volume = 0.5;
            const sync = () => {
              range.value = String(Math.round(audio.volume * 100));
              value.textContent = (audio.muted ? "0" : range.value) + "%";
            };
            sync();
            audio.onvolumechange = sync;
            range.oninput = () => {
              audio.muted = false;
              audio.volume = Number(range.value) / 100;
              sync();
            };
            for (const event of [
              "pointerdown",
              "mousedown",
              "keydown",
              "click",
            ])
              control.addEventListener(event, (e) => e.stopPropagation());
            head.insertBefore(control, edit);
          }
        }
        dom.append(content);
        if (type === "htmlEmbed") {
          const grip = document.createElement("button");
          grip.type = "button";
          grip.className = "html-preview-grip";
          grip.ariaLabel = grip.title = tr("调整预览高度");
          grip.textContent = "↕";
          grip.onpointerdown = (event) => {
            if (event.button !== 0) return;
            event.preventDefault();
            event.stopPropagation();
            const y = event.clientY;
            const height = content.getBoundingClientRect().height;
            grip.setPointerCapture(event.pointerId);
            grip.onpointermove = (move) => {
              content.style.height =
                Math.max(100, Math.min(900, height + move.clientY - y)) + "px";
            };
          };
          grip.onlostpointercapture = () => {
            grip.onpointermove = null;
          };
          grip.onkeydown = (event) => {
            if (!["ArrowUp", "ArrowDown"].includes(event.key)) return;
            event.preventDefault();
            event.stopPropagation();
            content.style.height =
              Math.max(
                100,
                Math.min(
                  900,
                  content.getBoundingClientRect().height +
                    (event.key === "ArrowDown" ? 16 : -16),
                ),
              ) + "px";
          };
          dom.append(grip);
        }
      } catch (err) {
        dom.append(String(err));
      }
      return { dom };
    },
  }),
);

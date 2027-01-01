# 十三页 · thirteen-pages

TypeScript 块编辑器 SDK 与在线与本地工作区。独立页面与嵌入入口共用 BlockNote Core、Tiptap 与 ProseMirror。宿主可单独使用原生 JS、React、Vue 或 Shadow DOM 入口。

## v0.2 发行测试版

- 登录后默认进入在线空间，新工作区默认使用服务器存储。已有本地文档保留在原设备，可单独选择本机目录。
- 在线文档可拖入文件夹或拖回根目录。管理者可删除文档，原有链接随即失效。服务端保留已删除文档数据，界面暂不提供恢复操作。
- 在标题栏直接改名。Ctrl/⌘ + F 查找正文，编辑者可单项或全部替换。侧栏搜索支持在线文档标题和正文。
- 在「更多 → 翻译文章」切换原文和译文。简繁转换在本机运行，其他语种依赖浏览器内置翻译和语言包。原文和代码不会改写。允许导出时可保存译文副本。

[下载桌面版和 SDK](https://github.com/linss813/thirteen-pages/releases/tag/v0.2) · [SDK 接入](docs/sdk.md)

| 文件 | 使用方式 |
| --- | --- |
| ThirteenPages-0.2-win32-x64-setup.exe | Windows x64 安装版，运行安装程序 |
| ThirteenPages-0.2-win32-x64.zip | Windows x64 便携版，解压后运行 Thirteen Pages.exe |
| ThirteenPages-0.2-darwin-arm64.dmg | Apple 芯片 Mac 安装版，打开磁盘映像并将十三页拖入 Applications |
| ThirteenPages-0.2-darwin-arm64.zip | Apple 芯片 Mac 便携版，解压后打开 Thirteen Pages.app |
| ThirteenPages-0.2-darwin-x64.dmg | Intel Mac 安装版，打开磁盘映像并将十三页拖入 Applications |
| ThirteenPages-0.2-darwin-x64.zip | Intel Mac 便携版，解压后打开 Thirteen Pages.app |
| inkleaf-0.2.0.tgz | 安装到前端项目，包含 ESM 入口与类型声明 |

便携版已包含运行环境。将整个目录解压到可写位置，保留所有配套文件。Windows 安装程序按当前用户安装，无需管理员权限，会创建开始菜单和桌面快捷方式，并可在「设置 → 应用」或安装目录的 Uninstall.exe 卸载。macOS 安装版将应用拖入「应用程序」即可，需在系统设置中为未公证应用允许打开。测试版未做 Windows 发行签名或 Apple 公证，系统可能提示无法验证；可用发行页的 SHA256SUMS.txt 校验文件。

便携版首次启动会在程序旁创建 `ThirteenPagesData`，移动前先退出程序，连同数据目录一起移动。安装版首次启动会在当前用户的应用数据目录创建 `ThirteenPagesData`：macOS 为 `~/Library/Application Support/ThirteenPagesData`，Windows 为 `%APPDATA%\ThirteenPagesData`。卸载不会删除该目录；升级请保留它，勿将个人数据随软件分发。

首次启动若还没有配置，会显示设置页，可填写服务器地址连接在线工作区，或选择仅本机使用。已经使用旧版便携版且存在本机文档的用户继续使用本机模式，原有数据不会移动。仅本机模式使用内嵌的本机服务（`127.0.0.1:18713`，协作链接限本机访问），文档保存在本地 `rooms`；连接服务器模式从所填站点加载在线工作区，账号、文档和协作者权限保存在该服务器，可跨设备协作。两种模式的文档库相互独立，可通过完整文档包迁移。

官方在线服务地址是 `https://luenote.luen0511.com`。连接自建服务器时，填写部署者配置的站点来源，即设置 `INK_PUBLIC_URL` 的地址；它应与浏览器访问十三页所用的 HTTPS 域名一致，只填协议、域名和可选端口，不带路径或末尾斜杠。设置页会提示当前地址，已经连接后也可从 macOS 菜单「十三页 → 服务器设置…」（⌘,）或 Windows 菜单「文件 → 服务器设置…」（Ctrl+,）打开。保存后程序会自动重启并加载所选模式；无法连接时会回到设置页并保留地址供修改。

也可以在退出程序后，直接编辑数据目录里的 `server.txt`。文件中只有一行有效内容：服务器地址，或写 `local` 表示仅本机使用；空行和以 `#` 开头的注释会被忽略。例如：

```text
https://luenote.luen0511.com
```

```text
# 仅本机使用
local
```

手动编辑后重新启动程序生效。地址必须以 `http://` 或 `https://` 访问；未写协议的普通域名会按 `https://` 处理，`localhost`、`127.0.0.1` 和 `[::1]` 默认使用 `http://`。粘贴具体文章链接时只保留来源地址。证书错误、拼写错误或格式错误的 `server.txt` 会在设置页提示，不会静默改用本机模式；设置页的「打开配置文件夹」可定位该文件。安装版与便携版使用同一套设置方式，只是数据目录不同。

### 写作与分享

- 从侧栏的加号新建文件夹和文档，拖动文档归类。拖动侧栏、章节目录或讨论栏的边缘调整宽度。
- 选中文字后右键评论，在正文浮窗回复、折叠或解决讨论。侧栏可按关键词、状态和时间查找评论。
- 音频块支持上传 10 MB 以内的文件或粘贴链接。直链和上传音频默认音量 50%。网易云音乐、Spotify 等外部播放器受平台权限限制。
- 导出单页 HTML 或 HTML 压缩包分享阅读版。解压后打开 index.html，保留样式表及资源目录。外部媒体仍需联网。需要继续编辑时请选择完整文档包。

### 构建发行文件

在 macOS 上完成下文的依赖安装与构建后，安装 NSIS（`brew install nsis`，也可用环境变量 `INK_MAKENSIS` 指向 makensis），再执行以下命令。打包脚本下载并校验 Electron 运行时，同时生成便携版和安装版，产物位于 `dist/release`。

```sh
node desktop/package.mjs
npm pack --pack-destination dist/release
```

上面的命令构建 Windows x64 与 macOS Intel / Apple 芯片三个平台。只重建某个平台可运行 `node desktop/package.mjs darwin-arm64`（也支持 `darwin-x64`、`win32-x64`）；加 `--portable-only` 则只生成便携 ZIP。每个平台生成便携 ZIP，Windows 还会生成 NSIS 安装程序 `-setup.exe`，macOS 生成包含应用程序和「应用程序」替身的 DMG。macOS 安装版与便携版使用不同的数据位置标记，打包脚本会分别构建，不能直接互换。

## 本地运行

使用近期 Node.js 和 pnpm。当前验证环境为 Node 26、pnpm 11。

```sh
pnpm install --frozen-lockfile
pnpm dev
```

- http://localhost:5173/ 打开工作区。标题旁的图标可更换。输入 / 插入块，选中文字调格式，左侧六点手柄拖动或单击。拖到目标行中部偏右，蓝线标注“嵌套”时松开。框选从正文左侧空白处开始。
- http://localhost:5173/apps/examples/ 同页查看 React、Vue 和 Web Component。输入 /task 插入示例插件。
- http://localhost:5173/apps/examples/?demo 在两个标签页打开同一地址测试 Yjs。此通道不持久化，关闭所有标签页后内容丢失。

工作区使用当前浏览器、当前源的 IndexedDB。切换端口、浏览器或设备不会同步数据。清除网站数据前请逐篇导出 ZIP。示例文档可直接编辑或删除。

## 构建与检查

```sh
pnpm test
pnpm build
npm pack
```

dist/site 是网站静态产物，部署到站点根目录。dist/sdk 是带类型声明的 ESM 包。安装本地 tgz 的方法与 SDK 契约见 [接入说明](docs/sdk.md)。

先启动开发服务器，安装 Chrome 以及 Playwright 浏览器，再从第二个终端运行浏览器回归。

```sh
pnpm exec playwright install webkit firefox
pnpm e2e
```

在无法启动 Firefox 的环境中使用 SKIP_FIREFOX=1 pnpm e2e，仅覆盖 Chrome 和 WebKit。详见 [验证记录](docs/verification.md)。

### 在线协作

运行 `pnpm build && pnpm serve`，打开 http://127.0.0.1:18141 。开发模式另开 `pnpm dev`，Vite 会代理同源 /collab 请求。反向代理需保留 Host 和 WebSocket Upgrade。生产使用 HTTPS，并在代理层限制访问和创建频率。

公网部署请设置 `INK_PUBLIC_URL=https://你的域名`（不带结尾斜杠），同时代理网页和 WebSocket。账号和找回功能只接受配置的 HTTPS 来源及本机开发地址。服务为单进程，重启需重新登录。默认数据目录为 `~/.config/inkleaf/rooms`，可设置 `INK_ROOMS`。请将整个目录置于静态目录和仓库之外，限制访问并备份。

### 账号、空间与协作权限

在侧栏底部登录或注册。每个账号有独立在线空间，可另建和切换空间。登录后优先打开在线空间。在「我的文档」旁点加号创建文档。顶栏「多人协作」将当前本机文档及附件复制为独立的服务器协作副本，本机原件保留。空间创建人按注册账号添加成员，分别授予创建和编辑正文、管理文档邀请链接的权限。成员基础权限为查看。移除成员后仍需撤销其持有的外部邀请链接。

本地分享默认允许持编辑链接者免登录编辑，创建浏览器通过 Cookie 管理链接。在线空间文档默认要求登录，不自动生成外部链接。管理者可逐条设置邀请链接是否需要登录，勾选即生效。访客侧栏不列出文件。成员按空间权限访问，外部账号按邀请授权，文档标注「外部」。管理者可调整编辑、评论、应用内导出及保存副本权限。仍能复制可见内容。编辑包含评论。权限变更后连接会重新鉴权。

### 邮件和管理恢复

- 系统发件邮箱设置需要服务器上的 `$INK_ROOMS/admin.token`。使用 SMTP 465 或 587。空间创建人可覆盖发件邮箱或恢复系统默认。额外允许的空间 SMTP 域名用环境变量 `INK_SMTP_HOSTS` 指定，以英文逗号分隔。系统未配置时可读取数据目录上一级的私有 `temporary-smtp.json`。发件凭据以明文保存在受限文件中，禁止提交或分发。
- 忘记密码时发送一次性重置链接，15 分钟有效。优先使用该账号本人创建且配置了邮箱的第一个空间，其他情况走系统发件邮箱。重置后旧会话失效。
- 在文档权限菜单选择「恢复管理权限」，通过该空间发件邮箱向已登记的管理者发送验证码。验证码 5 分钟有效，用于当前文档。旧文档可由服务器管理员执行 `node room-owner.mjs '<房间 ID 或完整邀请链接>'` 取得文档令牌，在恢复面板验证或绑定至自己创建的在线空间。令牌不可转发。

回归测试包括 `node tests/e2e/access.mjs`、`node tests/e2e/online.mjs` 和 `node tests/e2e/highlight.mjs`。建议在独立的 INK_ROOMS 目录中运行测试。

### 界面语言与地理位置

左侧「语言」可选择自动、简体中文、繁體中文或 English。浏览器单独保存选择。手动切换会在保存后重新加载当前文档。自动模式按 IP 所属地区选择，CN 和 SG 用简体，TW、HK、MO 用繁体，其他地区用英语。无地区数据时参考时区及浏览器语言。文档、评论和用户填写的名称不会自动翻译。

默认 HTTP 服务监听 127.0.0.1:18141。FRP 可连接专用回环端口 18142 并设置 `transport.proxyProtocolVersion = "v1"`。设置 PORT 时仅在显式指定 INK_PROXY_PORT 时开启该监听。该端口仅供受信任的本机代理使用。应用不采信浏览器传入的 X-Forwarded-For，地区查询在本机完成，不请求第三方 API。

This product includes GeoLite2 data created by MaxMind, available from [MaxMind](https://www.maxmind.com/). See [geoip-country](https://github.com/sapics/geoip-country) for licensing and updates. 繁體中文词条使用 OpenCC 进行初始转换。

## 嵌入内容和数据表格

在正文输入斜杠命令，或从常驻工具栏的「插入」菜单选择。

| 命令 | 用法 |
| --- | --- |
| `/html` | 预览静态 HTML 和内联样式。沙箱禁止脚本、表单和外部资源。 |
| `/video`、`/audio` | 粘贴 HTTP(S) 媒体直链。视频也支持常规 YouTube、Bilibili BV 和 Vimeo 链接，播放受平台嵌入策略限制。 |
| `/tree` | 一行一个节点，每级缩进两个空格或一个 Tab。点击父节点折叠。 |
| `/sql` | 插入 SQL 代码块，支持语法高亮、格式化和复制。 |
| `/table`、`/csv` | 插入空表格或导入 CSV、TSV，导入首行为表头，最多 500 行、50 列、10 万字符。 |

右键点击单元格显示行列操作。拖选相邻单元格后可以合并，选中合并后的单元格可以拆分。在普通表格内粘贴制表符分隔的数据，可以从当前单元格扩展表格。导出 CSV 时会转义可能被电子表格识别为公式的文本。

SDK 的 `htmlEmbed`、`treeDiagram`、`videoEmbed` 和 `audioEmbed` 通过 `props.source` 保存原始输入。JSON 和文档包保留块类型，Markdown 将 HTML 和树状图导出为代码块，将媒体导出为地址。外部媒体文件不会复制进文档包。

## 工作区与 Markdown 迁移（开发版）

点击侧栏底部的工作区名称创建或切换本地工作区。文档、媒体、文件夹和工作区图标分别保存。工作区用于整理资料，同一浏览器内的工作区之间没有身份验证。

将 Markdown 文件、目录或 ZIP 拖入页面，也可选择侧栏的「导入文档」或「导入文件夹」。批量导入会递归查找 Markdown 文件，统一放到「导入文档」文件夹。图片路径按各自 Markdown 所在目录解析，支持相对路径和中文文件名。请把本地图片一起放进文件夹或 ZIP。只选择一个 Markdown 文件时，浏览器无法访问旁边的图片，缺失图片会保留路径。每批最多 3000 项、128 MiB。原有的完整文档包仍可直接恢复。

在支持目录选择的浏览器中，以 localhost 或 HTTPS 打开工作区。先输入名称，再选择本地文件夹。现有工作区可点击「更改位置并迁移」。系统会在新目录写入并校验独立的 `.workspace.zip` 文件，保留旧副本。浏览器仍保存工作缓存，编辑后会更新当前目录中的文件。重新打开时若权限失效，请在工作区面板重新授权。通过「导入文档」导入此文件可恢复到一个新工作区。协作房间和邀请密钥不写入本地包。

### 工作空间存储和分享地址

未登录或显式选择本地工作区时，文档写入本机 IndexedDB，已选本地目录的工作区继续同步本地副本。在线空间中的文档和附件由协作服务写入 `INK_ROOMS`。空间有多名成员时显示「团队」，使用 Ctrl/⌘ + N 或侧栏「我的文档」右侧的加号，在当前空间新建文档。在线空间的收藏按账号保存，文件夹由空间成员共享。创建邀请链接后，文档会移到「协作文档」，撤销所有链接后回到原位置。成员加入和退出不会自动上传或删除个人文件。选择「多人协作 → 创建协作副本」只发布当前文档，后续协作编辑保存在服务端，本机原件独立保留。

分享地址优先使用 `INK_PUBLIC_URL`，其次是 `INK_LAN_URL`，未配置时用当前页面来源。地址应指向同一协作服务。FRP 只转发流量，数据保存在运行 Node 服务的机器上。要让本机关机后仍可访问，请在常开服务器部署服务并停机迁移完整的 `INK_ROOMS`，不要让两个实例同时写同一份数据。

- 本机 HTTP 默认使用 `http://127.0.0.1:18141`，本机回环链接仅限当前设备访问。
- 可信局域网示例为 `PORT=18141 INK_LAN_URL=http://192.168.1.20:18141 pnpm serve`。改为本机实际私网 IPv4，允许防火墙内网访问。另需保留 FRP 监听时设置 `INK_PROXY_PORT=18142`。HTTP 会明文传送密码、会话及内容，不适用于公共网络。更换来源后浏览器本地库不会自动跨域迁移。

### FRP 与 NGINX HTTPS

1. 将域名解析到运行 frps 的公网主机并取得证书。确认该机能通过 `127.0.0.1:20887` 访问 frps 的 TCP 代理。frpc 指向应用的 `127.0.0.1:18142` 并配置 `transport.proxyProtocolVersion = "v1"`。为 frpc 和 frps 启用 TLS 和服务端证书校验。
2. 将 [NGINX 示例](docs/nginx-frp.conf) 中的域名和证书路径换成实际值，放入 NGINX 的 http 配置目录。运行 `nginx -t && nginx -s reload`。在应用服务端设置 `INK_PUBLIC_URL=https://docs.example.com` 后重启。不要在地址末尾加斜杠。代理需保留 Host、Origin 和 WebSocket 升级头。
3. 验证 HTTPS 登录、邀请链接及浏览器中 WebSocket 的 101 响应。限制 20887 仅供本机 NGINX 访问，避免绕过 HTTPS。旧链接可保留 #room= 后的令牌并替换域名。

服务重启时也可从数据目录下的 `public-url` 文件读取单行 HTTPS 来源，显式设置的 `INK_PUBLIC_URL` 优先。

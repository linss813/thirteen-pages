# 十三页 · thirteen-pages

TypeScript 块编辑器 SDK 与浏览器本地工作区。独立页面与嵌入入口共用 BlockNote Core、Tiptap 与 ProseMirror。宿主可单独使用原生 JS、React、Vue 或 Shadow DOM 入口。

## 0.1 发行测试版

[下载便携版和 SDK](https://github.com/linss813/thirteen-pages/releases/tag/0.1) · [SDK 接入](docs/sdk.md)

| 文件 | 使用方式 |
| --- | --- |
| ThirteenPages-0.1-win32-x64.zip | Windows x64，解压后运行 Thirteen Pages.exe |
| ThirteenPages-0.1-darwin-arm64.zip | Apple 芯片 Mac，解压后打开 Thirteen Pages.app |
| ThirteenPages-0.1-darwin-x64.zip | Intel Mac，解压后打开 Thirteen Pages.app |
| inkleaf-0.1.4.tgz | 安装到前端项目，包含 ESM 入口与类型声明 |

便携版已包含运行环境。将整个目录解压到可写位置，保留所有配套文件。测试版未做 Windows 发行签名或 Apple 公证，系统可能提示无法验证。可用发行页的 SHA256SUMS.txt 校验文件。

首次启动会在程序旁创建 `ThirteenPagesData`。移动前先退出程序，连同数据目录一起移动。升级时保留此目录，勿将个人数据随软件分发。桌面版使用本机 18713 端口，协作链接限本机使用。跨设备协作请使用下文的在线服务。桌面版与浏览器的文档库相互独立，可通过完整文档包迁移。

### 写作与分享

- 从侧栏的加号新建文件夹和文档，拖动文档归类。拖动侧栏、章节目录或讨论栏的边缘调整宽度。
- 选中文字后右键评论，在正文浮窗回复、折叠或解决讨论。侧栏可按关键词、状态和时间查找评论。
- 音频块支持上传 3 MB 以内的文件或粘贴链接。直链和上传音频默认音量 50%。网易云音乐、Spotify 等外部播放器受平台权限限制。
- 导出单页 HTML 或 HTML 压缩包分享阅读版。解压后打开 index.html，保留样式表及资源目录。外部媒体仍需联网。需要继续编辑时请选择完整文档包。

### 构建发行文件

在 macOS 上完成下文的依赖安装与构建后执行以下命令。打包脚本下载并校验 Electron 运行时，产物位于 `dist/release`。

```sh
node desktop/package.mjs
npm pack --pack-destination dist/release
```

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

顶栏「多人协作」创建标题及正文的独立副本，可分别生成只读或编辑邀请链接。原文档仅在本机保存房间入口。协作快照默认保存在服务端 ~/.config/inkleaf/rooms，可通过 INK_ROOMS 修改。单进程运行，勿将快照放入静态目录。断线时保持页面打开等待重连。使用 `node tests/e2e/online.mjs` 测试两个独立浏览器上下文。

### 协作文档权限

新房间的创建者在本机保留所有者密钥。请使用「管理权限」生成独立的编辑或只读链接，地址栏中的所有者房间地址不授予管理权限。每条链接可以单独切换权限或撤销，已连接的客户端会重新鉴权。只读用户仍能看到文档内容并复制或导出。昵称仅用于显示，不作为身份凭据。当前按链接授权，无法阻止收件人转发。

升级前的链接保留原编辑权限，不推定访问者为所有者。服务器管理员可在服务端运行 `node room-owner.mjs <房间ID>`，在可信网络或 HTTPS 下打开对应的房间地址，点顶栏权限按钮，选「恢复管理权限」并输入管理密钥。旧房间用原链接的 48 位 ID，新房间用创建者地址中的 ID。该密钥等同所有者权限，请勿发给协作者。备份时同时保护房间目录下的 permissions.json。部署时请对网页和 WebSocket 一起启用 TLS。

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

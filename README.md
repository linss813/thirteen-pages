# 十三页 · thirteen-pages

TypeScript 块编辑器 SDK 与浏览器本地工作区。独立页面与嵌入入口共用 BlockNote Core、Tiptap 与 ProseMirror。宿主可单独使用原生 JS、React、Vue 或 Shadow DOM 入口。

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

顶栏「多人协作」创建标题及正文的独立副本，邀请链接授予读写权限。原文档仅在本机保存房间入口。协作快照默认保存在服务端 ~/.config/inkleaf/rooms，可通过 INK_ROOMS 修改。单进程运行，勿将快照放入静态目录。断线时保持页面打开等待重连。使用 `node tests/e2e/online.mjs` 测试两个独立浏览器上下文。

### 协作文档权限

新房间的创建者在本机保留所有者密钥。请使用「管理权限」生成独立的编辑或只读链接，地址栏中的所有者房间地址不授予管理权限。每条链接可以单独切换权限或撤销，已连接的客户端会重新鉴权。只读用户仍能看到文档内容并复制或导出。昵称仅用于显示，不作为身份凭据。当前按链接授权，无法阻止收件人转发。

升级前的链接保留原编辑权限，不推定访问者为所有者。服务器管理员可在服务端运行 `node room-owner.mjs <房间ID>`，在可信网络或 HTTPS 下打开对应的房间地址，点顶栏权限按钮，选「恢复管理权限」并输入管理密钥。旧房间用原链接的 48 位 ID，新房间用创建者地址中的 ID。该密钥等同所有者权限，请勿发给协作者。备份时同时保护房间目录下的 permissions.json。部署时请对网页和 WebSocket 一起启用 TLS。

回归测试包括 `node tests/e2e/access.mjs`、`node tests/e2e/online.mjs` 和 `node tests/e2e/highlight.mjs`。建议在独立的 INK_ROOMS 目录中运行测试。

### 界面语言与地理位置

左侧「语言」可选择自动、简体中文、繁體中文或 English。浏览器单独保存选择。手动切换会在保存后重新加载当前文档。自动模式按 IP 所属地区选择，CN 和 SG 用简体，TW、HK、MO 用繁体，其他地区用英语。无地区数据时参考时区及浏览器语言。文档、评论和用户填写的名称不会自动翻译。

默认 HTTP 服务监听 127.0.0.1:18141。FRP 可连接专用回环端口 18142 并设置 `transport.proxyProtocolVersion = "v1"`。设置 PORT 时仅在显式指定 INK_PROXY_PORT 时开启该监听。该端口仅供受信任的本机代理使用。应用不采信浏览器传入的 X-Forwarded-For，地区查询在本机完成，不请求第三方 API。

This product includes GeoLite2 data created by MaxMind, available from [MaxMind](https://www.maxmind.com/). See [geoip-country](https://github.com/sapics/geoip-country) for licensing and updates. 繁體中文词条使用 OpenCC 进行初始转换。

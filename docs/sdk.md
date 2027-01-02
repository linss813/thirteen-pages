# 十三页 · thirteen-pages SDK 接入

在宿主工程执行 `npm install /实际路径/inkleaf-0.3.2.tgz`。使用 ESM 打包工具，运行于浏览器。选用框架入口时，宿主分别安装 React 18+ 与 react-dom 或 Vue 3。SSR 项目在客户端挂载阶段加载组件。

## 原生 JavaScript

```ts
import {createEditor, type Doc} from 'inkleaf'

const initial:Doc = {
  schemaVersion:1, documentId:'notes', title:'笔记', revision:0,
  blocks:[{id:'intro',type:'paragraph',content:'试试输入 /'}]
}
const api=createEditor(document.querySelector('#notes')!,{
  defaultValue:initial,
  onChange(doc,origin){ console.log(origin,doc.revision) },
  toolbar:false,
  readOnly:false
})
api.insertBlock({type:'checkListItem',content:'记录下一步'})
// 宿主卸载时执行 api.destroy()
```

默认只在选中文字时显示格式栏。窄容器和触控设备会显示常驻栏，提供插块与块菜单。readOnly 阻止用户输入，宿主仍可调用数据接口。外部内容更新调用 api.setJSON(next,true)，手动导入使用 api.setJSON(next)。读取与编辑使用 getJSON、importMarkdown、exportMarkdown、focus、insertBlock、updateBlock(id,patch)、removeBlock(id)、undo、redo、setReadonly、destroy。editor 字段为底层实例，直接操作会绕过部分校验。

## 组件入口

```tsx
import {Editor} from 'inkleaf/react'
import {useState} from 'react'
function Notes({initial}) {
  const [doc,setDoc]=useState(initial)
  return <Editor key={doc.documentId} value={doc} onChange={setDoc}/>
}
```

```vue
<script setup>
import {Editor} from 'inkleaf/vue'
import {shallowRef} from 'vue'
const doc=shallowRef()
</script>
<template><Editor v-model="doc" :options="{toolbar:true}" /></template>
```

```js
import 'inkleaf/element'
const el=document.createElement('ink-editor')
el.options={toolbar:true}
el.addEventListener('change',event=>console.log(event.detail))
document.body.append(el)
el.instance.focus()
```

React ref 直接获取实例。Vue 模板引用和原生元素通过 instance 访问。原生元素设置 value 属性对象或 readonly 布尔特性。主题可覆盖 --ink-text、--ink-title、--ink-note、--ink-note-text、--ink-panel。仅原生组件使用 Shadow DOM。

受控模式按完整快照回传 value 或 v-model。文档 revision 单调递增，旧版本触发 onConflict。输入法组合期间延迟应用外部快照。onChange 第二参数为 local、history、remote 或 import。非受控模式使用 defaultValue。切换不同文档时建议以 documentId 重挂，避免共享撤销栈。工具栏、插件、上传函数等初始化配置变动时重挂。

## 插件

```ts
import type {Plugin} from 'inkleaf'
const task:Plugin={
  type:'taskCard',version:1,label:'任务卡片',shortcut:'t',
  defaults:{title:'新任务'},
  render(block) {
    const dom=document.createElement('div')
    dom.textContent='📌 '+block.props.title
    return {dom}
  },
  markdown:block=>'任务 '+block.props.title
}
```

传入 plugins:[task]。快捷键使用 Alt 加指定字符。类型名须唯一，属性默认值为字符串、数字或布尔值。inline 插件提供可编辑的 contentDOM。render 可返回 destroy 清理器；首次渲染时返回的 dom 可能尚未插入文档，需要异步取数时应等挂载后再操作，并在 destroy 中取消订阅、清理定时器或监听器。validate 校验导入属性，migrate(props,oldVersion) 处理旧数据，markdown 提供降级文字。可选 aliases 为插入菜单增加额外搜索词；可选 insert 覆盖默认的插入数据块流程，由宿主自行打开选择器或执行异步准备后再调用 api.insertBlock。未安装插件时用占位块保留原始 JSON。只加载可信宿主代码，不把文档内容交给 innerHTML。内置基础块使用 BlockNote 的块定义，提示和链接卡片使用同一插件适配层。

## 媒体、链接与交换

- uploadImage(file) 异步返回 HTTPS 地址或 asset:资源ID。后者还需要 resolveAsset(id) 返回可显示地址，宿主负责对象 URL 生命周期。
- resolveLink(url,{signal}) 异步返回 {title,description} 或 null。超时或失败保留轻量卡片。预览仅用于展示。部署代理时限制目标网络地址、跳转、超时和响应大小，禁止未经授权访问内网。
- JSON 使用 schemaVersion 1。每个块有 id、type、props、content、children 与扩展版本 version。复制时生成新 ID。Markdown 会简化高级块和部分层级，不含文档标题和本地资源。
- exportBundle(doc,readBlob) 返回 Promise<Uint8Array>，readBlob 接收完整 asset:ID。importBundle(bytes) 返回 {doc,resources}，resources 为 Map<string,Blob>。宿主负责持久化并处理 ID 冲突。文件名只允许约定的资源路径，解压上限 64 MiB、500 条目。外部 URL 仍需网络。工作区导入创建新文档。
- 从 inkleaf/collab 导入 localRoom，等待 localRoom(room,{name,color}) 返回后，将 extension 传给 collaboration。卸载时先销毁编辑器再调用房间 destroy。此入口仅供同源多标签调试。

## 0.1.2 输入和排版

输入 /dm、/tsk、/bg、/tp、/zd、/db 可筛选代码块、提示块、表格、图片、折叠块和待办。标题使用 /bt1、/bt2、/bt3 或 /yjbt、/ejbt、/sjbt，回车确认。反引号逐个录入，手动闭合单或双反引号才转换行内代码。

代码块的 language 选择语法，纯文本才提供自定义文字色。softWrap 默认 false，长行横向滚动，可通过复制按钮左侧的换行图标切换。JSON 与完整包保留换行设置。

## 0.1.3 代码块与语言选择

点击代码块左上角的语言名称即可输入筛选。支持 js、ts、py、sh、md 等别名，方向键移动，回车选择，Esc 关闭。右侧色卡按钮按块设置 codeTheme。可选 midnight、graphite、forest、plum、paper、sand、mint、ice，默认 midnight。浅色主题使用亮色语法配色，深色主题使用暗色语法配色。JSON 和 ZIP 保留主题，通用 Markdown 仅保留语言和代码。

## 0.1.4 工具栏

创建编辑器时设置 toolbar 为 true 可启用扩展常驻工具栏。段落样式可将当前块或选中段落转为标题、正文、列表、引用、提示或折叠块。插入菜单提供图片、表格、代码块等。颜色面板分别设置前景和背景，清除格式会移除选中文字的行内标记（含链接），保留段落类型。窄屏可横向滑动工具栏。

章节目录位于独立工作区的右侧，不会自动加入宿主页面。点击顶栏的目录按钮切换可见性。目录按非空且未折叠隐藏的标题生成，同名标题也能定位。滚动和跳转均不写入文档。

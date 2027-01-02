import { locale, tr } from "../../packages/i18n";
import { createId } from "../../packages/core/id";
import type { Doc } from "../../packages/core";
export function fresh(
  title = "",
  emoji = "📄",
  blocks: any[] = [],
  favorite = false,
  cover = false,
): Doc {
  const assign = (items: any[]): any[] =>
    items.map((b) => ({
      ...b,
      id: b.id || createId(),
      children: assign(b.children || []),
    }));
  return {
    title,
    emoji,
    blocks: assign(blocks),
    favorite,
    cover,
    documentId: createId(),
    schemaVersion: 1,
    revision: 0,
  };
}
const p = (content: string, type = "paragraph", props = {}) => ({
  type,
  content,
  props,
});
const h = (s: string) => p(s, "heading", { level: 2 });
const todo = (s: string, checked = false) => p(s, "checkListItem", { checked });
export function collaborationGuide() {
  const t = (cn: string, tw: string, en: string) =>
    locale === "en" ? en : locale === "zh-TW" ? tw : cn;
  return fresh(t("协作指南", "協作指南", "Collaboration guide"), "🤝", [
    p(
      t(
        "这份文档对空间成员可见。私人草稿请放在个人区。",
        "這份文件對空間成員可見。私人草稿請放在個人區。",
        "Everyone in this workspace can see this document. Keep private drafts in Personal.",
      ),
      "callout",
    ),
    h(t("邀请同事", "邀請同事", "Invite a teammate")),
    p(
      t(
        "打开管理权限，创建只读、评论或编辑链接。复制前检查是否要求登录，以及是否允许导出。",
        "開啟管理權限，建立唯讀、評論或編輯連結。複製前檢查是否要求登入，以及是否允許匯出。",
        "Open Manage access and create a viewer, comment or edit link. Check sign-in and export permissions before copying it.",
      ),
    ),
    h(t("一起修改", "一起修改", "Edit together")),
    p(
      t(
        "请在这段话里写下一个想法。选中需要讨论的文字，添加评论，邀请同事回复。",
        "請在這段話裡寫下一個想法。選取需要討論的文字，新增評論，邀請同事回覆。",
        "Add an idea to this paragraph. Select a phrase, add a comment and ask a teammate to reply.",
      ),
    ),
    todo(
      t(
        "确认负责人和完成日期",
        "確認負責人和完成日期",
        "Agree on an owner and due date",
      ),
    ),
    todo(
      t(
        "修改完成后将讨论标记为已解决",
        "修改完成後將討論標記為已解決",
        "Resolve the discussion after making the changes",
      ),
    ),
    todo(
      t(
        "评审结束后撤销临时邀请链接",
        "評審結束後撤銷臨時邀請連結",
        "Revoke temporary links after review",
      ),
    ),
  ]);
}
export function guide() {
  const media = (file: string) =>
    new URL(
      "/guide/" + file,
      document.documentElement.dataset.share || location.origin,
    ).href;
  const t = (cn: string, tw: string, en: string) =>
    locale === "en" ? en : locale === "zh-TW" ? tw : cn;
  const text = (text: string, styles = {}) => ({ type: "text", text, styles });
  const rows = [
    [
      t("内容", "內容", "Content"),
      t("输入命令", "輸入指令", "Command"),
      t("可以试试", "可以試試", "Try it"),
    ],
    [
      tr("表格"),
      "/table",
      t("右键插入一行", "右鍵插入一列", "Right-click to add a row"),
    ],
    [
      tr("代码块"),
      "/code",
      t("切换语言和配色", "切換語言和配色", "Change language and theme"),
    ],
    [tr("树状图"), "/tree", t("展开目录", "展開目錄", "Expand a branch")],
  ];
  const project = t("我的项目", "我的專案", "My project");
  return fresh(tr("使用指南"), "👋", [
    p(
      t(
        "欢迎使用十三页。在这里直接修改文字，或在空行输入 / 打开插入菜单。",
        "歡迎使用十三頁。直接修改文字，或在空行輸入 / 開啟插入選單。",
        "Welcome to Thirteen Pages. Edit this guide or type / on a blank line to insert a block.",
      ),
    ),
    p(
      t(
        "试一试下面的清单，点击方框就能改变完成状态。",
        "試試下面的清單，點擊方框就能改變完成狀態。",
        "Click the checkboxes to track your progress.",
      ),
      "callout",
    ),
    h(t("第一次编辑", "第一次編輯", "Your first edits")),
    todo(t("打开使用指南", "開啟使用指南", "Open this guide"), true),
    todo(t("勾选这一项", "勾選這一項", "Check this item")),
    todo(
      t(
        "拖动左侧六点手柄，调整清单顺序",
        "拖動左側六點手柄，調整清單順序",
        "Drag the six-dot handle to reorder this list",
      ),
    ),
    todo(
      t(
        "输入 /code，插入一个代码块",
        "輸入 /code，插入一個程式碼區塊",
        "Type /code to insert a code block",
      ),
    ),
    h(t("文字与层级", "文字與層級", "Text and structure")),
    {
      type: "paragraph",
      content: [
        text(t("选中文字，试试 ", "選取文字，試試 ", "Select text to try ")),
        text(t("加粗", "粗體", "Bold"), { bold: true }),
        text("  "),
        text(tr("斜体"), { italic: true }),
        text("  "),
        text(tr("下划线"), { underline: true }),
        text("  "),
        text(tr("删除线"), { strike: true }),
        text("  "),
        text(t("高亮", "醒目提示", "Highlight"), { backgroundColor: "yellow" }),
        text("  "),
        text("inline code", { code: true }),
      ],
    },
    p(
      t(
        "标题会自动进入章节目录。用 #、## 或 ### 加空格创建不同级别的标题。",
        "標題會自動加入章節目錄。用 #、## 或 ### 加空格建立不同層級的標題。",
        "Headings appear in the outline. Type #, ## or ### followed by a space to create one.",
      ),
      "quote",
    ),
    p(
      t("整理一次项目评审", "整理一次專案評審", "Plan a project review"),
      "heading",
      { level: 3 },
    ),
    {
      ...p(t("收集反馈", "收集回饋", "Gather feedback"), "numberedListItem"),
      children: [
        p(
          t("记录大家的建议", "記錄大家的建議", "Record suggestions"),
          "bulletListItem",
        ),
        p(
          t(
            "用 Tab 缩进，Shift + Tab 退级",
            "用 Tab 縮排，Shift + Tab 退級",
            "Indent with Tab and outdent with Shift + Tab",
          ),
          "bulletListItem",
        ),
      ],
    },
    p(
      t(
        "确定下一步和负责人",
        "確認下一步和負責人",
        "Agree on next steps and owners",
      ),
      "numberedListItem",
    ),
    {
      ...p(
        t("展开查看快捷操作", "展開查看快捷操作", "Expand for shortcuts"),
        "toggleListItem",
      ),
      children: [
        p(
          tr(
            "Tab 缩进，Shift + Tab 退级。输入 # 加空格创建标题，输入 [] 加空格创建待办。",
          ),
        ),
        p(
          tr(
            "拖动左侧六点手柄排序，点击打开块菜单。从正文左侧空白处拖动可批量选块。",
          ),
        ),
      ],
    },
    { type: "divider" },
    h(t("表格与数据", "表格與資料", "Tables and data")),
    p(
      t(
        "双击单元格编辑。试着粘贴电子表格里的几行数据，或用 /csv 导入表格。",
        "雙擊儲存格編輯。試著貼上試算表的資料，或用 /csv 匯入表格。",
        "Edit a cell, paste rows from a spreadsheet or import a table with /csv.",
      ),
    ),
    {
      type: "table",
      content: {
        type: "tableContent",
        headerRows: 1,
        rows: rows.map((cells) => ({ cells })),
      },
    },
    h(t("代码与目录", "程式碼與目錄", "Code and trees")),
    p(
      "const tasks = ['draft', 'review', 'publish'];\nconsole.log(tasks.join(' → '));",
      "codeBlock",
      { language: "javascript" },
    ),
    p(
      t(
        "点击格式化，观察 SQL 的排版变化。",
        "點擊格式化，觀察 SQL 的排版變化。",
        "Try formatting the SQL below.",
      ),
    ),
    p(
      "select title, updated_at from notes where published = true order by updated_at desc;",
      "codeBlock",
      { language: "sql" },
    ),
    {
      type: "treeDiagram",
      props: {
        source:
          project +
          "\n  README.md\n  docs\n    guide.md\n    assets\n      cover.png",
      },
    },
    h(t("图片、音视频与链接", "圖片、影音與連結", "Images, media and links")),
    p(
      t(
        "输入 /image 上传图片，双击放大，滚轮缩放。右键可添加边框。",
        "輸入 /image 上傳圖片，雙擊放大，滾輪縮放。右鍵可加上邊框。",
        "Use /image to upload an image. Double-click to preview, scroll to zoom and right-click to add a border.",
      ),
      "bulletListItem",
    ),
    {
      type: "image",
      props: {
        url: media("landscape.png"),
        name: "landscape.png",
        showPreview: true,
      },
    },
    p(
      t(
        "输入 /audio 上传录音或粘贴音乐平台链接，用 /video 插入视频链接。",
        "輸入 /audio 上傳錄音或貼上音樂平台連結，用 /video 插入影片連結。",
        "Use /audio for recordings or music links and /video for video links.",
      ),
      "bulletListItem",
    ),
    p(
      t(
        "试听 · 5 秒模拟海浪声",
        "試聽 · 5 秒模擬海浪聲",
        "Listen · Five seconds of simulated surf",
      ),
      "heading",
      { level: 3 },
    ),
    { type: "audioEmbed", props: { source: media("waves.mp3") } },
    p(
      t(
        "操作演示 · 勾选待办并插入代码",
        "操作示範 · 勾選待辦並插入程式碼",
        "Watch · Check a task and insert code",
      ),
      "heading",
      { level: 3 },
    ),
    { type: "videoEmbed", props: { source: media("insert.mp4") } },
    p(
      t(
        "在空行粘贴网址，生成下方这样的链接卡片。",
        "在空行貼上網址，產生下方這樣的連結卡片。",
        "Paste a URL on an empty line to create a card like this.",
      ),
      "bulletListItem",
    ),
    {
      type: "linkCard",
      props: {
        url: "https://luen0511.com/",
        title: "luen0511.com",
        description: "十三页",
      },
    },
    h(t("嵌入 HTML", "嵌入 HTML", "Embedded HTML")),
    p(
      t(
        "右键点击下方内容，把示例里的 75% 改成 100%。",
        "在下方內容按右鍵，把範例中的 75% 改成 100%。",
        "Right-click the example and change both instances of 75% to 100%.",
      ),
    ),
    {
      type: "htmlEmbed",
      props: {
        source:
          '<section style="padding:24px;background:#edf5ff;border-radius:12px"><b>' +
          t("项目进度", "專案進度", "Project progress") +
          ' · 75%</b><div style="margin-top:16px;background:white;border-radius:6px"><div style="width:75%;height:10px;background:#326ceb;border-radius:6px"></div></div></section>',
      },
    },
    h(
      t("保存、协作与备份", "儲存、協作與備份", "Storage, sharing and backups"),
    ),
    p(
      t(
        "导入 Markdown 时，将图片与文档按原目录一起拖入，或打成 ZIP 导入。",
        "匯入 Markdown 時，將圖片與文件按原目錄一起拖入，或壓縮為 ZIP 匯入。",
        "Drag in a Markdown folder or ZIP with its original image paths.",
      ),
    ),
    p(
      t(
        "个人区的文档仅自己可见。需要一起编辑时，将文档移到协作区，再通过管理权限创建邀请链接。",
        "個人區的文件僅自己可見。需要一起編輯時，將文件移到協作區，再透過管理權限建立邀請連結。",
        "Only you can see your personal documents. Move a document to Collaboration and open Manage access to create an invitation link.",
      ),
    ),
    p(
      t(
        "导出 HTML 便于阅读。换设备或清理浏览器前，请导出完整文档包，保留正文和附件。",
        "匯出 HTML 方便閱讀。換裝置或清理瀏覽器前，請匯出完整文件包，保留正文和附件。",
        "Export HTML for reading. Before switching devices or clearing browser data, export a complete document package with attachments.",
      ),
      "callout",
    ),
  ]);
}

import { fresh } from "./seed";
import type { Doc } from "../../packages/core";
import { messages } from "../../packages/messages";
// The original release stored random IDs without a built-in document flag.
// Require a full template match, including nested text, props and metadata.
const p = (content: string, type = "paragraph", props = {}) => ({
  type,
  content,
  props,
});
const h = (s: string) => p(s, "heading", { level: 2 });
const todo = (s: string, checked = false) => p(s, "checkListItem", { checked });
function originals(tr: (s: string) => string) {
  return [
    fresh(
      tr("富士山旅行计划"),
      "🗻",
      [
        p(tr("这一次，去河口湖住上几天。沿着湖岸骑行，在清晨等一场日照金山。")),
        p(
          tr("出发前记得查看富士山能见度预报，晴天优先安排户外行程。"),
          "callout",
        ),
        h(tr("行前清单")),
        todo(tr("预订东京往返河口湖的高速巴士"), true),
        todo(tr("确认湖畔温泉旅馆的入住时间"), true),
        todo(tr("准备相机、备用电池和存储卡")),
        todo(tr("下载离线地图，整理骑行路线")),
        h(tr("每日行程")),
        {
          ...p(tr("Day 1　东京出发 · 入住河口湖"), "toggleListItem"),
          children: [
            p(tr("从新宿乘坐高速巴士，到站后寄存行李。傍晚沿着湖边散步。")),
          ],
        },
        {
          ...p(tr("Day 2　湖畔骑行 · 大石公园"), "toggleListItem"),
          children: [p(tr("早起拍摄倒影，在车站附近租一辆自行车。"))],
        },
        {
          ...p(tr("Day 3　新仓山浅间公园 · 返程"), "toggleListItem"),
          children: [p(tr("上午登观景台，午后返回东京。"))],
        },
        h(tr("参考资料")),
        {
          type: "linkCard",
          props: {
            url: "https://www.fujisan-net.jp/",
            title: tr("富士山资讯"),
            description: "www.fujisan-net.jp",
          },
        },
      ],
      true,
      true,
    ),
    fresh(
      tr("灵感收集箱"),
      "💡",
      [
        h(tr("随手记")),
        p(tr("记录那些值得再想一想的点子。")),
        p(tr("给街角的小店做一张散步地图"), "bulletListItem"),
      ],
      true,
    ),
    fresh(tr("产品设计笔记"), "🎨", [
      h(tr("减少打扰")),
      p(tr("选中文字时再展示格式工具，留出更多空间给内容。")),
    ]),
    fresh(tr("每周计划"), "🗓️", [
      h(tr("本周重点")),
      todo(tr("整理项目进度")),
      todo(tr("安排周五复盘")),
    ]),
    fresh(tr("阅读清单"), "📚", [
      todo(tr("《山茶文具店》")),
      todo(tr("《旅行的艺术》")),
    ]),
    fresh(tr("会议纪要"), "📝", [
      h(tr("讨论事项")),
      p(tr("记录讨论内容和下一步行动。")),
      h(tr("待办事项")),
      todo(tr("同步会议结论")),
    ]),
    fresh(tr("使用指南"), "👋", [
      h(tr("开始写作")),
      p(tr("输入 / 插入块，选中文字调整格式。空行粘贴网址即可生成卡片。")),
      p(
        tr(
          "拖动左侧六点手柄排序，点击打开块菜单。从正文左侧空白处拖动可批量选块。",
        ),
      ),
      p(
        tr(
          "Tab 缩进，Shift + Tab 退级。输入 # 加空格创建标题，输入 [] 加空格创建待办。",
        ),
      ),
      p(
        tr("文档保存在本浏览器中。清除网站数据前请导出完整文档包。"),
        "callout",
      ),
    ]),
  ];
}

function signature(d: Doc) {
  return JSON.stringify(d, (k, v) =>
    k === "documentId" || k === "id" ? undefined : v,
  );
}
const templates = new Map<string, boolean>();
for (const translate of [
  (key: string) => key,
  ...[0, 1].map((i) => (key: string) => messages[key]?.[i] ?? key),
]) {
  const docs = originals(translate);
  docs.forEach((doc, i) =>
    templates.set(signature(doc), i === docs.length - 1),
  );
}
export function oldSample(doc: Doc) {
  if (doc.revision !== 0 || doc.folderId) return;
  const guide = templates.get(signature(doc));
  if (guide !== undefined) return guide ? "guide" : "sample";
}

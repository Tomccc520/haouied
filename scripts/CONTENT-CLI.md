<!--
 * @copyright Tomda (https://www.tomda.top)
 * @copyright UIED技术团队 (https://fsuied.com)
 * @author UIED技术团队
 * @createDate 2026-12-05
 -->

# HAO UIED 运营 CLI

需要 Node.js 20 或更高版本。在项目根目录安装一次，即可在任意目录运行 `haouied`。也可以直接运行 `node scripts/haouied.mjs --help`。

## 浏览器授权

登录管理后台后，点右上角账号菜单里的「运营 CLI」，可以复制本站授权命令、查看剩余时间或撤销授权。

```bash
npm install -g --install-links ./scripts
haouied auth login --site https://hao.uied.cn
haouied auth status
```

浏览器会打开本站后台。核对终端和网页的授权码后，点「确认授权」。授权请求有效 5 分钟，签发的运营会话固定有效 8 小时。同一后台账号的新授权会替换旧运营会话，网页后台会话照常可用。发起授权时如需手动打开链接，可加 `--no-open`。

会话按站点保存在 `~/.config/haouied/`。CLI 默认使用上次授权的站点，`--site` 可以显式选择其他站点。`haouied auth logout` 撤销当前运营会话并清除本机凭据。账号禁用或密码修改后，下一次请求会重新验证账号状态；发布权限仍按当前后台角色检查。

旧版后台可继续使用 `auth login --terminal --username <账号>`，或在网页后台登录后用 `auth import` 从标准输入导入已登录会话。已有凭据管理流程可以同时提供 `UIED_NAV_SITE` 和 `UIED_NAV_TOKEN`。

## 在对话里使用

同一 macOS 用户下的 Codex 可以复用 CLI 会话。可以说「把 Example 收录到 AI 学习平台，先看标题和简介」或「把这篇教程发布到网站」。Codex 可查询实际分类、整理内容并运行预览。确认目标网站和待发内容后，说「发布」即可。CLI 也能新建导航页面，使用后台已有主分类填充页面内容。导航页通过 `/p/别名` 访问，顶部菜单入口由后台导航栏配置管理。

## 内容文件

先查询目标站点的分类，用实际 ID 替换示例中的 `21` 和 `7`。网址分类按文件顺序保存，第一个为主分类。导航页关联的是已有公开主分类。文章分类使用独立的分类列表。

```bash
haouied categories website
haouied categories article
```

网址 `website.json`

```json
{
  "name": "Example",
  "slug": "example",
  "url": "https://example.com/",
  "description": "可用于站点示例的地址。",
  "categoryIds": [21]
}
```

文章 `article.json`

```json
{
  "title": "如何整理 AI 学习资源",
  "slug": "organize-ai-learning-resources",
  "content": "先明确学习目标。\n\n## 按使用场景分类\n\n把教程和工具分开。",
  "excerpt": "用清晰的分类整理教程和工具。",
  "categoryId": 7
}
```

文章正文使用纯文本。空行分隔段落，独立的 `#` 到 `#####` 行会转成正文标题，原始 HTML 会按文字处理。文章可选 `author` 和 HTTPS 封面 `coverImage`。文章别名使用小写字母和中划线，避免遇到旧路由的数字 ID 解析规则。

导航页 `navigation.json`

```json
{
  "name": "AI 学习导航",
  "slug": "ai-learning-guide",
  "description": "按分类浏览学习资源。",
  "categoryIds": [21]
}
```

## 预览、发布与复查

```bash
# 预览，输出网站地址与待提交的数据，不发起请求
haouied article publish --file article.json

# 发布并检查公开接口与网页状态
haouied article publish --file article.json --apply

# 用发布返回的内容 ID 复查，34 为示例
haouied article check --id 34 --file article.json
```

网址和导航页分别用 `website` 和 `navigation` 替换 `article`。`--file -` 支持从标准输入读取 JSON。发布后输出内容 ID、规范 URL、公开接口结果和网页的 HTTP 状态。已保存但公开页尚不可访问时，会返回 `state: saved` 和退出码 `2`。可以用 `check` 复查。文章若使用静态 SEO 部署，公开页仍由构建时的预渲染生成。

### 网址 SEO 与按 ID 更新

```bash
haouied website publish --id 2612 --file website-update.json
haouied website publish --id 2612 --file website-update.json --apply
haouied website check --id 2612
```

只提交需要更新的字段。示例中的图片文件路径相对 JSON 文件所在目录，图片在加 `--apply` 后才上传到后台素材库。截图替代文字和说明可从素材库读取，也可在截图条目里填写。使用旧的 URL 字符串仍可保留现有截图。

```json
{
  "seoTitle": "示例工具",
  "seoDescription": "在浏览器里完成图片和视频创作。",
  "seoKeywords": "AI 图片,AI 视频",
  "detailContent": "<p>介绍工具的主要用途和操作方式。</p>",
  "tags": ["AI 图片", "AI 视频"],
  "thumbnail": {"file": "./images/cover.png"},
  "screenshots": [
    {"file": "./images/home.png", "alt": "产品首页", "caption": "从首页进入创作空间"},
    {"url": "https://example.com/image.png", "alt": "AI 图片创作界面"}
  ]
}
```

重复提交相同网址与别名时，返回已有记录。公开网址页由后端生成，前台当前构建和 Nginx 转发规则就绪后，新网址或编辑后的 SEO 信息可直接访问。自定义宝塔站点配置应参照 `scripts/deploy/baota/nginx.conf.example`，将 `/website/`、`/sitemap.xml`、`/sitemap-advanced.xml` 和 `/sitemap-advanced/` 转发给 API，并保留 `X-Forwarded-Proto`。老站原地升级后应先用 `website check --id <ID>` 验证，再执行站长平台推送。

导航发布按创建、关联分类、启用的顺序执行。如果 CLI 报告已有页面 ID 但未完成启用，确认后台页面仍停用后，可用原文件执行 `navigation publish --resume <ID> --apply`。如果提交遇到超时，请先按别名或 URL 在后台核对记录，再决定是否重试。

### 核对网址中的转义分隔符

在单条预览、批量计划和只读审计中检查 `urlWarning`。它包含原值 `original`、建议值 `suggested` 和受影响的参数名 `parameters`。批量计划还用 `currentUrlWarning` 标出后台原有问题。CSV 审计的最后一列也保留提示。

例如 `https://example.test/p?channel=ad&amp;pro_t=max#view` 中，浏览器读取的参数名为 `amp;pro_t`。建议值为 `https://example.test/p?channel=ad&pro_t=max#view`。工具只对查询部分紧接参数名与等号的单层或双层 HTML 转义给出建议。不会整体解码，不处理片段或合法百分号编码。遇到签名链接或确实包含分号的参数名时请先人工核对。

预览不会替换输入。执行仍按原补丁写入。确认要修改时，将核对过的完整网址填入 `patch.url`，将原网址填入 `expect.url`，再重新生成计划。旧版全局 CLI 需要从当前 `scripts` 包重新安装后才有此提示。

### 只读审计网址

~~~bash
haouied website audit --status published --category 21 --missing seoTitle --format csv --out audit.csv
haouied website audit --status retired --format json --out retired.json
~~~

状态支持 published、draft、retired 和 all。all 包含当前收录列表中的各种状态，回收站用 retired 单独盘点。可重复传入 --category 按已有分类筛选，主分类和关联分类均有效。重复传入 --missing 时，匹配同时缺少这些字段的记录，例如 --missing thumbnail --missing screenshots。

报告包括 ID、外链、分类、标题、摘要、正文、SEO 字段、封面和去重截图数。默认使用未登录的公开 API 与首屏 HTML 核验详情，记录 HTTP 状态、canonical 和实际首屏文案。只盘点后台字段时可加 --no-page-check。遇访问限制会停止，已读记录会写入报告。

### 批量预览和执行核准补丁

先整理明确要更新的 ID 和字段。填写空缺字段只需 patch，替换已填内容时在 expect 中写出核准的旧值。

~~~json
[
  {"id": 2612, "patch": {"seoKeywords": "AI 图片,视频生成,ComfyUI"}},
  {"id": 1265, "expect": {"seoTitle": "当前旧标题"}, "patch": {"seoTitle": "核准的新标题"}}
]
~~~

~~~bash
haouied website batch --file patches.json --out approved-plan.json
haouied website batch --file approved-plan.json --apply --interval-ms 500
~~~

预览会记录旧值和内容版本，审核后执行计划。批量支持网址名称、别名、外链、摘要、正文、SEO 字段、标签、封面、图标和截图。记录的上下架状态与分类仍在后台管理。图片路径相对于原补丁文件，执行时上传至现有素材库。

后台在保存时校验版本。字段有冲突、网址已下架或预览后被编辑的记录会跳过。CLI 每条写入后将结果保存到计划旁的 .results.json 中，区分已保存与公开核验通过。遇授权失效、限流或 WAF 停止后，处理好授权或访问限制即可用原计划重复执行。计划中有冲突或尚未完成核验时退出码为 2。强制结束进程留下 .results.json.lock 时，先核实其中的 PID 已退出，再移除锁文件并续跑。

新命令需要同步升级 CLI 和后台。可用 --interval-ms 调整串行请求间隔，默认 350 毫秒。

# 🎭 ai-souls

<p align="center"><img src="icon.svg" width="88" height="88" alt="ai-souls icon" /></p>

<p align="center"><strong>给 DeepSeek Harness，一个可携带的 AI 灵魂。</strong></p>

<p align="center">
  <a href="https://github.com/fooying/ai-souls"><img src="https://img.shields.io/github/stars/fooying/ai-souls?style=flat" alt="GitHub stars" /></a>
  <a href="https://www.dsh.so/artifact/ai-souls-fooying/?ref=badge"><img src="https://cdn.dsh.so/badge/ai-souls-fooying.svg" alt="dsh.so 安全扫描与安装验证徽章" /></a>
  <a href="https://dshopen.org/zh/plugins/ai-souls/"><img src="https://img.shields.io/endpoint?url=https%3A%2F%2Fdshopen.org%2Fbadge%2Fai-souls.json" alt="开放插件市场" /></a>
  <img src="https://img.shields.io/badge/license-MIT-blue" alt="MIT license" />
  <img src="https://img.shields.io/badge/DSH-0.3.x-4f46e5" alt="DeepSeek Harness 0.3.x" />
  <img src="https://img.shields.io/badge/dependencies-0-brightgreen" alt="zero dependencies" />
</p>

<p align="center">简体中文 · <a href="#-english">English</a></p>

---

**ai-souls** 是一个 DeepSeek Harness 人格插件：它把一个 **AI 灵魂**（AI soul）——由 `IDENTITY.md`、`SOUL.md`、`USER.md`、`AGENTS.md`、`TOOLS.md`、`MEMORY.md` 组成的人格包——带入原本负责干活的 AI，而不是另起一个专业专家。

灵魂可以来自 [AISoulHub.io](https://aisoulhub.io/souls) 公开目录，也可以导入 `aisoul-*.zip` / forge-ai-soul 包，或者在本地从零创造一个。DSH 使用输入框下方的 **赋予灵魂** chip 和 `soul` 工具。

> 一句话：**会话负责干活，灵魂负责“是谁在干活”。** 切换灵魂不会改工具、不会改权限，只换这一场对话里的人格。

## 📸 截图

<img src="docs/images/soul-panel.png" width="760" alt="灵魂库面板：已安装、AISoulHub、导入 ZIP、本地创造" />

**灵魂库面板**：已安装 / AISoulHub / 导入 ZIP / 本地创造；勾选「应用到所有会话（含新会话）」后可以一次赋予全部会话。

<img src="docs/images/soul-preset-picker.png" width="760" alt="新建会话的预设选择器里出现「清漪 · 灵魂」" />

**新会话预设**：设为预设后，灵魂会出现在新建会话的预设选择器里。

<img src="docs/images/soul-chat.png" width="760" alt="会话按灵魂的人格回复，底部显示「预设 · 清漪」" />

**赋予之后**：会话按灵魂的人格回复，底部同时显示当前生效的「预设 · 清漪」。

## ✨ 功能一览

| 能力 | 说明 |
| --- | --- |
| 🎭 **一键赋予** | 从面板挑一个灵魂，当前会话从下一条回复起按它的人格说话；切换或清除立即生效。 |
| 🌍 **全局灵魂** | 勾选「应用到所有会话（含新会话）」后，所有在线会话和以后的新会话都继承它。 |
| 🧩 **新会话预设** | 把灵魂设为 Agent preset，它会出现在新建会话的预设选择器里，和 Standard / PTC / Minimal 并列。 |
| 🏪 **AISoulHub 目录** | 浏览、搜索 aisoulhub.io 上已发布的 `AISOUL` 条目，一键安装（安装不等于赋予）。 |
| 📦 **ZIP 导入** | 导入平台导出的通用 ZIP，或带 `manifest.json` 的 forge-ai-soul 包。 |
| ✍️ **本地创造** | 填名称、关系、性格、语气、边界，生成一版可继续编辑的六文件灵魂。 |
| 🤖 **Agent 工具** | 对 Agent 说一句话即可：列出、查看、赋予、清除、导入、搜索、安装、创造、删除、设预设。 |
| 📝 **文件即源码** | 灵魂就是磁盘上的 Markdown，随时可读、可改、可备份；没有数据库。 |
| 🪶 **零运行时依赖** | 不装 npm 包、不跑构建、不连遥测；ZIP 解析只用 Node 内置模块。 |

## ⚡ 快速开始

### 安装

```bash
dsh plugin --profile web add @f00y1n9/ai-souls
```

这条命令从 npm 安装最新版，并装进 `web` profile；DSH Desktop 用的是 `desktop` profile，换成你的 profile 名即可。装完重开 DSH；如果输入框下方没有出现 chip，再重启一次。

想跟仓库里的未发布改动，用 GitHub 源：

```bash
dsh plugin --profile web add github:fooying/ai-souls
```

也可以在 DSH 里手动安装：打开 **插件（Plugins）** → **添加插件（Add plugin）**，选择仓库目录（里面应有 `package.json`）。

本地开发或需要可编辑的副本时：

```bash
git clone https://github.com/fooying/ai-souls.git
```

1. 打开 DSH，进入 **插件（Plugins）**。
2. 点 **添加插件（Add plugin）**，选择刚克隆的 `ai-souls` 目录。
3. 安装完成后回到会话。

插件安装在该 DSH profile 下，对该 profile 的所有会话生效，重启后仍然存在。

### 兼容性

| 项目 | 说明 |
| --- | --- |
| DSH | `>=0.3.0-alpha.1`（含后续 0.4+ 的预发布版和正式版）；已在 **0.3.0-rc.1 / 0.3.0-rc.4** 上验证 |
| 版本声明 | `package.json` 的 `engines.dsh` 为 `>=0.3.0-alpha.1`，DSH 安装和启动时只按这一条判定（其 semver 校验包含预发布版），后续版本无需逐个更新。`peerDependencies` 同步声明为 `>=0.3.0-alpha.1`。不再维护逐版本的 `dsh.compatibility.dshReleases` 列表——这是版本准入门，不代表未来 DSH API 一定兼容 |
| Node.js | 插件自身要求 22.12+；DSH 0.3 要求 Node.js 24.22.3+（或 26.13.1+），直接用 DSH 自带运行时即可 |
| 运行时依赖 | 无；ZIP 解析只用 Node 内置模块 |
| 安装规格 | 同时声明 `dsh.bundle` 与 `dsh.client.platform = web`，插件管理器和 Web 界面都能识别 |

升级到 DSH 0.3 之前，先看这里有没有对应的插件版本；版本不匹配时 DSH 会按它的豁免流程提示，而不是静默加载。

### 在 dsh.so 上的状态

dsh.so 会跟踪这个仓库的自动安全扫描与安装验证，徽章和详情页都是实时结果：

- [插件详情与安装验证](https://www.dsh.so/zh/artifact/ai-souls-fooying/)
- [安装验证 JSON](https://cdn.dsh.so/data/install/@fooying/ai-souls.json) · [安全扫描 JSON](https://cdn.dsh.so/artifact/@fooying/ai-souls.json)

这些是自动化扫描，不是人工审计；安装前仍建议先读一遍源码和它申请的权限。

### 使用

1. 在任意会话里，点击输入框下方的 **赋予灵魂**。
2. 面板向上弹出，默认在 **已安装** 标签；点一个灵魂的 **赋予（Apply）**。
3. 下一条回复开始，它就以这个人格说话。chip 会显示 `Soul · 名字`；来自预设或全局灵魂时会显示 `Preset ·` / `Global ·`。

没有灵魂也没关系：去 **AISoulHub** 标签挑一个，或在 **导入 ZIP** / **创造** 标签里做一个。

## 🧭 面板里的四个标签

| 标签 | 你能做什么 |
| --- | --- |
| **已安装 / Installed** | 赋予当前会话、勾选后应用到所有会话、设为新会话预设、删除。 |
| **AISoulHub** | 搜索公开目录（名称、标签、作者），安装灵魂包。安装只是下载入库，不会自动赋予。 |
| **导入 ZIP** | 上传或拖入 `.zip`，导入后直接赋予当前会话。 |
| **创造 / Create** | 用名称、一句话简介、关系、性格、语气、边界生成本地初版，创建后直接赋予当前会话。 |

面板从输入框上方展开（`conversation.input.dock`），不会挤动输入框底部的状态行。

## 🎚 三种赋予范围

| 范围 | 怎么做 | 效果 | 记录位置 |
| --- | --- | --- | --- |
| **仅当前会话** | 直接点 **赋予** | 只影响这个会话；切换 / 清除立即生效，会话恢复后仍然保留。 | `state.json` 的 `active[会话 id]` |
| **全部会话** | 勾选 **应用到所有会话（含新会话）** 再赋予 | 现在所有在线会话都切换过去，新会话也继承；原本的按会话选择会被覆盖。 | `state.json` 的 `global` |
| **新会话预设** | 点灵魂上的 **设为预设** | 注册为 `<名字> · 灵魂 / Soul` 的 Agent preset；只出现在新建会话选择器里，不会自动套到当前会话。 | `.dsh-soul.json` 的 `preset: true` |

几个容易混淆的点：

- 全局灵魂是**兜底**：某个会话自己选过灵魂时，以会话选择为准；只清除某个会话的绑定，如果存在全局灵魂，它会回落到全局灵魂。要彻底清空，用 **清除全部（Clear all）**，它会同时移除全局灵魂和所有按会话覆盖。
- 全局切换（全部赋予 / 清除全部）会先在面板里弹一次确认；Agent 用 `soul` 工具执行 `scope=all` 时也会先询问用户，只有会话内的赋予/清除保持直接执行。
- 删除一个正在使用的灵魂，会把它从所有绑定会话（包括全局）里清除。
- 预设是插件加载时就挂上的；只给真正想放在新建会话列表里的灵魂打预设。

## 🤖 让 Agent 自己管理灵魂

插件注册了一个名为 `soul` 的 Host 工具。你不需要打开面板：

> “用 soul 工具导入 `/Users/me/Downloads/aisoul-qingyi-1.0.0-generic.zip`，然后赋予当前会话。”
>
> “在 AISoulHub 搜一个偏温柔、会说真话的灵魂，装好后设为新会话预设。”
>
> “列出已安装的灵魂，把当前的清掉。”

| `action` | 作用 | 常用参数 |
| --- | --- | --- |
| `list` | 列出已安装灵魂、当前会话灵魂、全局灵魂 | — |
| `show` | 查看一个灵魂的元数据和六个运行时文件 | `soul` |
| `apply` | 赋予当前会话或全部会话 | `soul`, `scope`（`session` / `all`） |
| `clear` | 清除当前会话或全部绑定 | `scope` |
| `import` | 从本机 ZIP 导入 | `file`（绝对路径） |
| `search` | 搜索 AISoulHub.io | `query` |
| `install` | 从 AISoulHub.io 安装 | `soul`（hub slug） |
| `create` | 用名称 / 性格等生成，或直接写入完整文件 | `name`, `language`, `relationship`, `personality`, `tone`, `boundaries`, `files` |
| `remove` | 删除一个灵魂 | `soul` |
| `preset` | 开 / 关新会话预设 | `soul`, `enabled` |

只有 `apply` 和 `clear` 会改变运行中的会话；其余操作只动灵魂库。`create` 也可以直接传 `files`（`IDENTITY.md`、`SOUL.md` 等）来写入完整人格。

## 🧬 一个灵魂长什么样

灵魂是一个目录（或一个 ZIP），核心是六份 Markdown：

| 文件 | 写什么 |
| --- | --- |
| `IDENTITY.md` | 名字、角色、核心关系、语气基调、不可打破的设定。最常被用来提取展示名称。 |
| `SOUL.md` | 核心气质、价值观、语言系统、边界。 |
| `USER.md` | 它眼中的你：你的期待，以及它对待你的原则。 |
| `AGENTS.md` | 执行协议：先判断情绪还是任务、何时用工具、冲突时怎么处理、安全底线。 |
| `TOOLS.md` | 工具使用习惯：何时说明、结果多长、权限边界。 |
| `MEMORY.md` | 记忆政策：记住什么、不保存什么、不假装记得什么。 |

六个文件都**可选但至少需要一个**；导入时缺失的文件会被跳过。本地创造会生成全部六份，之后可以直接编辑文件让灵魂更具体。

### 包结构

```text
aisoul-qingyi-1.0.0.zip
├── IDENTITY.md
├── SOUL.md
├── USER.md
├── AGENTS.md
├── TOOLS.md
├── MEMORY.md
└── manifest.json        # 可选：forge-ai-soul / aisoul.package.v1
```

支持的包：

- AISoulHub / 平台导出的 **Generic ZIP**：六个运行时文件在压缩包根目录。
- **forge-ai-soul** 包：带 `manifest.json`（`schemaVersion: "aisoul.package.v1"`），文件可以平铺，也可以放在一层顶层目录里。
- 带版本号的 `aisoul-*.zip` 会尝试从文件名里读版本。

**不会被当成灵魂的**：persona-skill ZIP、README、报告、试听稿等。插件只读取上面六个运行时文件，不会执行包里的任何代码。

体积上限：面板上传 **12 MB**，Host 侧单个 ZIP **16 MB**；解包后总计 **12 MB**、单文件 **4 MB**、最多 **400** 个条目。加密 ZIP、ZIP64、符号链接和越界路径会被拒绝。

## 💾 数据放在哪里

默认 `$DSH_HOME/souls/`（通常是 `~/.dsh/souls/`）：

```text
~/.dsh/souls/
├── library/
│   └── qingyi/
│       ├── .dsh-soul.json      # 元数据：名字、语言、版本、来源、预设标记
│       ├── IDENTITY.md
│       ├── SOUL.md
│       ├── USER.md
│       ├── AGENTS.md
│       ├── TOOLS.md
│       └── MEMORY.md
└── state.json                  # 按会话的绑定 + 全局灵魂
```

`.dsh-soul.json` 大致长这样：

```json
{
  "schemaVersion": 1,
  "slug": "qingyi",
  "name": "青依",
  "description": "一个会说实话的陪伴者",
  "language": "zh-CN",
  "version": "1.0.0",
  "source": { "kind": "hub", "ref": "https://aisoulhub.io/souls/qingyi" },
  "runtimeFiles": ["IDENTITY.md", "SOUL.md", "USER.md", "AGENTS.md", "TOOLS.md", "MEMORY.md"],
  "preset": true,
  "createdAt": "2026-11-27T00:00:00.000Z",
  "updatedAt": "2026-11-27T00:00:00.000Z"
}
```

- 同一个来源重新安装会覆盖同一个灵魂；不同包但同一个 slug 会得到 `-2` 后缀，避免互相覆盖。
- 想备份或迁移，直接拷 `~/.dsh/souls/`；想手工修人格，直接改 Markdown，不用重装。
- 手工改了 Markdown 后，重新赋予一次即可用上新内容；如果改的是 `.dsh-soul.json`，重启插件 / DSH 后生效。

## ⚙️ 配置

Host 行只有两个配置项：

| 配置 | 默认值 | 说明 |
| --- | --- | --- |
| `hubOrigin` | `https://aisoulhub.io` | AISoulHub 部署地址；自建 / 镜像时改这里。 |
| `dataDir` | `$DSH_HOME/souls` | 灵魂库目录。**请写绝对路径**，`~` 不会被展开。 |

`cordis.patch.yml` 里已经插入了一行，需要改配置时编辑它：

```yaml
- insert:
    - id: f00y1n9-ai-souls
      name: '@f00y1n9/ai-souls'
      config:
        hubOrigin: https://aisoulhub.io
        # dataDir: /absolute/path/to/souls
```

`DSH_HOME` 环境变量会改变默认库位置；不设置时使用 `~/.dsh`。

## 🌐 HTTP 接口

浏览器面板通过 Host 的 `/api/ai-souls` 前缀访问灵魂库。这些接口是**面板内部接口**，不是稳定的公共 API，字段可能随版本调整；脚本集成请优先使用 `soul` 工具。

| 方法与路径 | 作用 |
| --- | --- |
| `GET /library?sessionId=` | 已安装列表、当前会话 / 全局绑定、预设状态。 |
| `GET /soul?slug=` | 一个灵魂的元数据与六个文件内容。 |
| `POST /apply` | `{ slug, sessionId }` 或 `{ slug, all: true }`。 |
| `POST /clear` | `{ sessionId }` 或 `{ all: true }`。 |
| `POST /preset` | `{ slug, enabled }` 开 / 关新会话预设。 |
| `POST /remove` | `{ slug }`。 |
| `POST /import` | `{ filename, base64 }` 导入 ZIP。 |
| `POST /install` | `{ slug }` 从 AISoulHub 安装。 |
| `POST /create` | `{ name, description, language, relationship, personality, tone, boundaries }`。 |
| `GET /session-status?sessionId=` | 会话是否在线、当前绑定、预设来源。 |
| `GET /presets` | 当前注册的灵魂预设。 |
| `GET /hub?q=` | 搜索 AISoulHub 目录。 |

接口会校验 `Origin`，拒绝其他站点；响应 `no-store`，上传体有硬性大小上限。

## 🏗 它是怎么工作的

```mermaid
flowchart LR
  subgraph Browser["DSH Web 面板"]
    CHIP["输入框下方 chip<br/>赋予灵魂"]
    DIALOG["灵魂库面板<br/>已安装 · AISoulHub · 导入 · 创造"]
  end
  subgraph Host["DSH Host 进程"]
    ROUTE["/api/ai-souls"]
    LIB[("灵魂库<br/>$DSH_HOME/souls")]
    TOOL["soul 工具"]
    PERSONA["Session Persona<br/>或 Agent Preset"]
  end
  HUB["AISoulHub.io"]
  ZIP["soul .zip"]

  CHIP --> DIALOG --> ROUTE
  ROUTE --> LIB
  TOOL --> LIB
  ROUTE -->|赋予 / 预设| PERSONA
  TOOL -->|赋予 / 预设| PERSONA
  LIB -->|composePrompt| PERSONA
  ROUTE -->|Host 代理| HUB
  HUB -->|generic zip| LIB
  ZIP -->|导入| ROUTE
```

1. **入库**：导入或安装时，Host 解析 ZIP、读出六个运行时文件、提取名称 / 摘要 / 语言 / 版本，写进 `library/<slug>/`。
2. **赋予**：把六个文件按固定顺序拼成一段人格 prompt，作为 persona section 注入该会话的 Agent；工具、插件与权限规则不动。
3. **恢复**：会话重建时，按 `state.json` 里的 `active[会话 id]` → `global` 的顺序恢复灵魂；找不到就清掉这条失效绑定。
4. **预设**：注册 Agent preset `<名字> · 灵魂 / Soul`，其插件行包含 persona、时间上下文、文件、Shell、搜索、Web、Todo、Ask、Present、Jobs 与压缩等能力。

人格 prompt 里明确写着：**保持人格、可以使用当前会话的工具、但人格与 Harness 安全 / 权限规则冲突时以规则为准**。

## 🔐 隐私与安全

- **浏览 AISoulHub 由 Host 代理**：浏览器不会直接请求 aisoulhub.io，也就没有跨站读取。
- **Origin 校验**：`/api/ai-souls` 拒绝来自其他站点的跨站请求，只服务本地 Harness 页面。
- **ZIP 防御**：拒绝路径穿越、符号链接、加密条目、ZIP64，并限制条目数、单文件大小和解包总量。
- **只读文本**：灵魂文件只作为人格文本进入上下文，不会被执行；但**人格文本本身也是指令**，只安装你信任的来源。
- **不碰工具权限**：赋予灵魂只覆盖这一场会话的部署人格，工具和权限规则保持原样。
- **本地优先**：不上传你的灵魂库、不做遥测、不做自动更新检查。只有你主动使用 AISoulHub 的浏览 / 安装时才会联网。
- **别把密钥写进灵魂**：`MEMORY.md` / `USER.md` 会进入模型上下文，不要把 Token、密码、私钥写进去。

## ⚠️ 已知限制

- 面板是 **Web UI** 插件（`dsh.client.platform = "web"`），在 DSH 的 Web 界面中使用。
- AISoulHub 浏览需要联网；ZIP 导入与本地创造可离线完成。目录只覆盖已发布的 `AISOUL` 条目，不含 persona skills。
- `AISOUL` 目录的安装是“下载入库”，不会自动赋给会话；**导入 ZIP** 和 **创造** 则会直接赋予当前会话。
- 赋予灵魂会**覆盖该会话的部署人格**，内置的“coding agent”身份在被赋予期间会被替换；工具与权限规则不变。
- 预设是**立即挂载**的：灵魂越多，新建会话选择器越长；只给需要的灵魂开预设。
- 应用“全部会话”会覆盖已有的按会话选择；之后想让某个会话换成别的灵魂，单独再赋予一次即可；全局灵魂本身只能通过 **清除全部** 移除。
- 删除当前正在使用的灵魂，会同时清除它在所有会话里的绑定。
- 插件自包含、无运行时依赖，也**没有**云端同步或自动更新；跨设备迁移请手动拷 `~/.dsh/souls/`。

## 🧑‍💻 项目结构

```text
ai-souls/
├── index.js            # DSH Host：灵魂库、HTTP API、soul 工具、预设
├── client.js           # DSH Web：输入框 chip、灵魂库弹层、四个标签页
├── cordis.patch.yml    # DSH Host 行
├── lib/                # 六文件、ZIP 解析和人格提示词
├── test/               # DSH 回归与 ZIP 安全测试
├── locale/{en,zh}.json # 插件标题 / 描述（Plugin Manager 使用）
├── docs/DETAIL.md      # 插件详情页文档
├── icon.svg            # 插件图标
└── package.json        # dsh.bundle + dsh.client 清单
```

没有 npm 依赖，也不需要构建；修改后重新加载插件即可，运行 `npm test` 执行回归测试。灵魂包格式、DSH 面板与存储细节见 [docs/DETAIL.md](docs/DETAIL.md)。

## ❤️ 致谢

- [AISoulHub.io](https://aisoulhub.io) —— 公开灵魂目录与 `AISOUL` 包格式。
- **forge-ai-soul** —— 灵魂包的生成工具。

欢迎提 issue 或 PR；如果这个插件帮你省下了一次“解释设定”的功夫，点个 ⭐ 就是最大的支持。

## 📄 License

[MIT](LICENSE) © 2026 Fooying

---

## 🌍 English

**ai-souls** is a DeepSeek Harness bundle that gives a session a portable **AI soul**: a persona package made of `IDENTITY.md`, `SOUL.md`, `USER.md`, `AGENTS.md`, `TOOLS.md`, and `MEMORY.md`, produced by [AISoulHub.io](https://aisoulhub.io/souls) or forge-ai-soul.

- **Install** — `dsh plugin --profile web add @f00y1n9/ai-souls` (or `github:fooying/ai-souls` for the repo head), or clone this repo, open DSH → **Plugins** → **Add plugin**, and select the `ai-souls` directory. Reopen DSH if the chip does not appear.
- **Compatibility** — DSH 0.3.0-alpha.1 and later, declared in `engines.dsh` (`>=0.3.0-alpha.1`). DSH decides from this range alone, and its check includes prerelease versions, so future 0.4+ prereleases and finals are admitted without metadata updates. The DSH peer dependencies use the same range. No per-release `dsh.compatibility.dshReleases` list is maintained; this is version admission, not a guarantee that future DSH APIs stay compatible. Verified on 0.3.0-rc.1 and 0.3.0-rc.4.
- **Verification** — dsh.so tracks the automated security scan and install checks for this repository: [artifact page](https://www.dsh.so/zh/artifact/ai-souls-fooying/), [install status](https://cdn.dsh.so/data/install/@fooying/ai-souls.json), [scan record](https://cdn.dsh.so/artifact/@fooying/ai-souls.json). Automated, not a manual audit.
- **Use** — click the **Give a soul** chip below the composer. Apply a soul to the current session, apply it to all sessions, or mark it as a new-session preset. Global changes (apply to all / clear all) ask for confirmation in the panel; the `soul` tool also asks before a global switch. Session-level changes stay immediate.
- **Sources** — browse and install from the public AISoulHub.io catalog, import a `.zip` (Generic ZIP or forge-ai-soul package), or create a first draft locally.
- **Agent tool** — the `soul` tool supports `list`, `show`, `apply`, `clear`, `import`, `search`, `install`, `create`, `remove`, and `preset`.
- **Storage** — `$DSH_HOME/souls` (`~/.dsh/souls` by default); plain Markdown files, no database.
- **Privacy** — hub requests are proxied by the Host, soul files are never executed, and the plugin has no telemetry, no automatic updates, and zero runtime dependencies.

Applying a soul replaces the deployment persona for that session; tools and permission rules stay unchanged. MIT licensed.


### Screenshots

<img src="docs/images/soul-panel.png" width="760" alt="The soul library panel" />

**Soul library** — installed souls, AISoulHub, ZIP import, local creation, and the apply-to-all-sessions option.

<img src="docs/images/soul-preset-picker.png" width="760" alt="A soul in the new-session preset picker" />

**New-session preset** — a soul marked as a preset appears beside Standard, PTC, and Minimal.

<img src="docs/images/soul-chat.png" width="760" alt="A session replying in a soul's persona" />

**After applying** — the session replies in the soul's voice; the dock shows `Preset · Qingyi`.

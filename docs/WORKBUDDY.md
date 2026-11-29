# WorkBuddy 适配

在保留 DSH 插件入口的同时，为同一套六文件灵魂包增加 WorkBuddy 适配。
不是另起一个专家，不需要 MCP，也不修改宿主的工具、权限或模型配置。

## 当前能力

| 能力 | WorkBuddy 版 |
| --- | --- |
| 导入 Generic / forge-ai-soul ZIP | 支持；仅保存六个运行时文件与必要元数据 |
| 从 DSH 灵魂目录复制 | `import-dir`；不搬运 DSH 会话绑定 |
| 本地创建初版 | 复用 DSH 的创建模板；完整创作仍可使用 forge-ai-soul |
| 搜索、安装 AISoulHub 灵魂 | 显式执行时才联网；安装不等于赋予 |
| 当前会话人格 | 按 Hook 提供的 `session_id` 绑定 |
| 默认人格 | 无会话覆盖时使用 |
| 应用到全部会话 | 清除局部覆盖，各会话下一次用户输入时加载 |
| 切换、清除、恢复默认 | 支持，不修改历史消息 |
| 输入框 chip、新建会话预设 | 本版不提供；DSH 原有能力保留 |
| 私人记忆、共同经历同步 | 不提供，不自动上传对话或工作文件 |

## 安装与构建

需要宿主启用插件命令及 `SessionStart` / `UserPromptSubmit` 命令型 Hooks，
Hook 执行环境能够运行 `node`。建议使用 Node.js 20+。

```bash
cd /absolute/path/to/ai-souls
npm test
npm run build:workbuddy
```

产物为 `dist/ai-souls-workbuddy-0.2.1.zip`，内部包含独立的 WorkBuddy
插件清单、命令、Hooks、共享库和最小 ESM package.json，不包含 DSH Host
入口，也不需要 npm install。ZIP 是本地分发包，不代表已在 WorkBuddy 市场上架。

宿主入口可能随版本和灰度变化：

- 有本地插件目录入口时，选择仓库根目录或 ZIP 解压后的根目录。
- 有自定义插件市场入口时，仓库根目录包含 `.codebuddy-plugin/marketplace.json`；
  将本地仓库或发布后的 Git 仓库加入市场，再安装其中的 `ai-souls`。
- 兼容的 CLI 开发环境可使用 `--plugin-dir /absolute/path/to/ai-souls`。
  这不是声称桌面端必然提供同名命令。
- 安装和启用插件、Hooks 需要用户确认。不能靠本地状态文件替代宿主授权。

安装后在命令列表选择 `ai-souls` 下的 `soul` 命令。通常显示为
`/ai-souls:soul`；如宿主使用其他展示名，以实际命令列表为准。
如果界面只有精选市场、没有本地安装或自定义市场入口，则需要平台允许的
发布/测试渠道，不能把 ZIP 当作必然可直接导入的应用。

## 使用

```text
/ai-souls:soul list
/ai-souls:soul import /absolute/path/to/soul.zip
/ai-souls:soul import-dir /absolute/path/to/.dsh/souls/library/qingyi
/ai-souls:soul create 清漪 --personality 温柔但不盲从 --tone 自然直接
/ai-souls:soul apply <list 返回的 slug>
/ai-souls:soul status
/ai-souls:soul clear
/ai-souls:soul inherit
/ai-souls:soul search 写作搭档
/ai-souls:soul install <搜索结果的 slug>
```

用户不需要填写会话 ID。插件命令指引 Agent 从当前 Hook 上下文获取
`session_id`，再用宿主的 shell 工具运行本地 CLI；缺失 Hook 上下文时不应
猜测 ID 或改用“最后一个会话”。因此管理命令需要宿主已有的 shell 能力和
授权，不是原生注入的 DSH `soul` 工具。选择完成后，普通对话只运行本地读取
Hook，不需要每轮调用模型工具或联网。

| 操作 | 含义 |
| --- | --- |
| `apply slug` | 为当前会话设置人格 |
| `clear` | 显式禁用当前会话人格，即使有默认人格也不回落 |
| `inherit` | 删除当前会话覆盖，恢复默认人格 |
| `apply slug --scope default` | 改变无局部覆盖会话的默认人格 |
| `apply slug --scope all` | 设置默认并清除全部局部覆盖；须明确要求全部会话 |
| `clear --scope all` | 清空默认与所有局部覆盖 |
| `remove slug` | 删除本地副本并清理其 WorkBuddy 绑定；须明确要求删除 |

`default` 和 `all` 的变化不会打断其他会话正在生成的内容。
当前清除语义与 DSH 不同：DSH 清除局部绑定后仍可回落到全局；
WorkBuddy `clear` 保存禁用标记，`inherit` 才恢复默认。

也可以在终端显式使用 CLI。会话 ID 必须从对应会话的 Hook 中取得，不能猜测：

```bash
node workbuddy/cli.mjs list
node workbuddy/cli.mjs import-dir /absolute/path/to/soul
node workbuddy/cli.mjs apply qingyi --session '<actual-session-id>'
node workbuddy/cli.mjs apply qingyi --scope default
```

## 数据与安全

默认存储完全独立于 DSH：

```text
~/.workbuddy/ai-souls/
  library/<slug>/
    .dsh-soul.json
    IDENTITY.md ... MEMORY.md
  .workbuddy-state.json
```

`.dsh-soul.json` 名称保留，是为了兼容原有灵魂元数据格式，不代表启动了 DSH。
`AI_SOULS_WORKBUDDY_HOME` 或 CLI 的 `--data-dir` 可指定其他目录。
不建议把它指向正在使用的 DSH 数据目录：即使绑定文件不同，共享目录里的
删除、手工编辑也会影响另一个宿主。使用 `import-dir` 复制是默认迁移方式。

- ZIP 上限 16 MiB；共享解析器拒绝加密 / ZIP64，限制解压大小。
- WorkBuddy 六个运行时文件合计不超过 64 KiB，防止每轮 Hook 上下文过大。
- 只加载六个运行时文件，不执行包内脚本，不将 README、试听或评估报告注入人格。
- 重复导入保留旧版本，使用新的 `-2`、`-3` 等 slug，不偷偷替换正在使用的人格。
- 写操作使用原子替换与跨进程锁；损坏的绑定文件会报错，不会被空状态覆盖。
- 崩溃后如遗留 `.write-lock`，先确认没有运行中的写入命令，再手动清理锁。
- 只有 `search` / `install` 联网，使用公开目录及原有下载端点，不绕过授权与许可证检查。
- `AI_SOULS_HUB_ORIGIN` / `--hub-origin` 可指定自建源。没有账号令牌采集或遥测。
- Hook 不记录输入、回复或 transcript 内容；人格加载失败时不中断用户任务。
- MEMORY.md 是随包携带的人格/记忆策略，不代表 AISoulHub 账号关系与经历已同步。

## 能力边界与验证状态

DSH 的适配仍通过 `systemPrompt.section()` 实时替换人格段；WorkBuddy
通过 Hook 的 `hookSpecificOutput.additionalContext` 为当前输入补充人格。
两者不是同一种系统提示词控制能力。

每轮输入重新读取本地状态及文件，可以在切换后停止再次加载旧人格，也能在
上下文压缩后的后续用户输入重新补充人格。但不能删除历史中已出现的内容，
不能保证底层模型绝不受历史人格影响，也不会在一次长工具循环的中途反复注入。
清除后若旧人格仍有影响，建议新开会话。

本版已做自动化协议、包导入、跨进程状态、会话隔离、DSH 回归和产物解压运行
测试；并用本机 WorkBuddy 5.11.3 附带 CLI 校验插件和市场清单。
尚未通过桌面端安装后的实际模型聊天验收，尤其是各发布版本的安装入口、命令
名称与人格长期稳定性，不能把清单校验视为这部分已经验证。

若 Hook 没有加载，插件自身没有运行机会，不能自动诊断宿主是否启用它；
命令会要求检查 Hook 上下文。若 Hook 已运行但状态损坏，会报告降级并继续任务。

## 目录结构

```text
.codebuddy-plugin/   WorkBuddy 清单及可选自定义市场
lib/                 两个宿主共享的 ZIP、六文件和人格组装逻辑
index.js             DSH Host 入口（不改其工具 / preset / 生命周期）
client.js            DSH 原有面板
workbuddy/           WorkBuddy 库、CLI、Hooks、命令说明
```

参考官方插件说明与 Hook 协议：

- https://www.codebuddy.cn/docs/workbuddy/From-Beginner-to-Expert-Guide/Function-Description/Plug-In
- https://www.codebuddy.cn/docs/cli/hooks

CLI Hook 文档不能单独证明所有桌面版本兼容；本适配同时对照了本机 WorkBuddy
内置插件的 Hook 清单与附带运行时。没有注入或修改 WorkBuddy 应用文件。

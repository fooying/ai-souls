# AI Souls

Give a DeepSeek Harness session the persona of a portable **AI soul** — a small package of `IDENTITY.md`, `SOUL.md`, `USER.md`, `AGENTS.md`, `TOOLS.md`, and `MEMORY.md` produced by [AISoulHub.io](https://aisoulhub.io/souls) or by forge-ai-soul.

## Compatibility

Requires DeepSeek Harness 0.3.0-alpha.1 or later. The range is declared in `engines.dsh` (`>=0.3.0-alpha.1`); dsh uses this range alone when the plugin is installed and when the profile starts, with prerelease versions included, so later 0.4+ prereleases and finals are admitted without metadata updates. No per-release `dsh.compatibility.dshReleases` list is maintained. This is version admission, not a guarantee that future DSH APIs stay compatible. Verified on dsh 0.3.0-rc.1 and 0.3.0-rc.4.

The package declares both `dsh.bundle` and `dsh.client.platform = web`, so the plugin manager accepts it as a bundle and the Web client mounts the chip and the library panel. There are no npm dependencies and no build step.

## Where it lives

A small chip sits in the composer dock, below the input card: **Give a soul** / **赋予灵魂**. The chip shows the soul active in the current session and opens the library panel.

The panel has four tabs:

| Tab | What it does |
| --- | --- |
| Installed / 已安装 | Apply a soul to this session, make it a new-session preset, or remove it. |
| AISoulHub | Browse and search the public AISoulHub.io catalog, then install one. |
| Import ZIP | Upload an `aisoul-*.zip` or forge-ai-soul package. |
| Create | Build a first draft locally from a name, relationship, personality, voice, and boundaries. |

## Two ways to give a soul

- **This session** — the soul becomes the session's persona from the next step, and switching or clearing it takes effect immediately. The choice is stored per session and restored when the session is resumed.
- **All sessions** — tick *Apply to all sessions* in the library, then apply a soul. It becomes the global soul: applied to every live session now and to every new session later. A later per-session apply overrides it for that one session; *Clear all* removes the global soul and the per-session overrides.
- **New-session preset** — a soul marked *Make preset* registers an Agent preset named `<soul> · 灵魂`. It appears in the normal new-session preset picker next to Standard, PTC, and Minimal. Preset plugins include the persona plus file, shell, search, web, todo, ask, present, jobs, and compaction rows.

The library opens upward from the composer, like the activity and usage popovers, and is hosted in the frame-wide overlay so it never pushes the composer around.

The agent can do the same work through the `soul` tool: `list`, `show`, `apply`, `clear`, `import`, `search`, `install`, `create`, `remove`, and `preset`. That lets you import a ZIP by path or author a full soul in conversation.

## Where souls are stored

`$DSH_HOME/souls/` by default (`~/.dsh/souls`):

```
souls/
  library/<slug>/
    .dsh-soul.json   metadata: name, language, version, source, preset flag
    IDENTITY.md …    the runtime files, editable in place
  state.json         per-session souls plus the optional global soul
```

Downloads from AISoulHub.io are stored the same way, so you can inspect or edit them. A reinstall from the same source replaces that soul; a different package with the same slug gets a `-2` suffix.

## Supported packages

- The platform's Generic ZIP export (`IDENTITY.md` and friends at the archive root).
- forge-ai-soul packages with a `manifest.json` (`schemaVersion: aisoul.package.v1`), flat or inside one top-level directory.
- Persona-skill ZIPs are intentionally not treated as souls; this plugin reads the six soul runtime files only, never `README.md`, reports, or audition files.

## Limitations

- AISoulHub browsing covers published `AISOUL` entries, not persona skills. Hub requests are proxied by the Host process, so the browser never calls aisoulhub.io directly.
- Network access is required for the AISoulHub tab; ZIP import and local creation work offline.
- Applying a soul shadows the deployment persona for that session, so the built-in "coding agent" identity is replaced while the soul is active. Tools and permission rules are unchanged.
- Presets are mounted eagerly while the plugin is loaded; mark only the souls you want in the new-session picker.
- Removing an active soul clears it from its sessions, including the global soul when that soul was global.
- Applying a soul to all sessions replaces per-session choices with the global soul.
- The plugin is self-contained: no runtime dependencies, no telemetry, no automatic update checks.

## 中文速览

在输入框下方的 **赋予灵魂** 处打开灵魂库（向上弹出的面板）：已安装的灵魂可以一键赋予当前会话、勾选「应用到所有会话（含新会话）」后赋予全部、或设为新建会话的预设；AISoulHub 标签从 aisoulhub.io 公开目录安装；导入标签支持 `aisoul-*.zip` 与 forge-ai-soul 包；本地创造标签用名称、关系、性格、语气和边界生成初版。

灵魂保存在 `~/.dsh/souls/library/<slug>/`，当前会话的绑定记录在 `~/.dsh/souls/state.json`。赋予某个灵魂后，该会话的部署人格会被灵魂人格覆盖，工具与权限规则保持不变。也可以直接对 Agent 说：“用 soul 工具导入 /Users/.../aisoul-qingyi-1.0.0-generic.zip 并赋予当前会话”。

兼容 dsh 0.3.0-alpha.1 及后续版本（含 0.4+ 的预发布版和正式版；已在 0.3.0-rc.1 / 0.3.0-rc.4 上验证）。版本范围写在 `package.json` 的 `engines.dsh`（`>=0.3.0-alpha.1`），dsh 在安装插件和启动 profile 时只按这一条判定（校验包含预发布版）；不再维护逐版本的 `dsh.compatibility.dshReleases` 列表。这是版本准入门，不代表未来 DSH API 一定兼容。

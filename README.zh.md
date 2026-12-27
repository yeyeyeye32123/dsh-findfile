# 对话文件夹（DeepSeek Harness 插件）

[English](README.md)

为 DeepSeek Harness（DSH）提供的一个社区插件。它在会话标题栏增加一个 **「文件夹」按钮**，点击即可在系统文件管理器中打开**当前对话**文件所在的文件夹——不用再往上翻聊天记录找文件。

![预览](docs/preview.svg)

## 工作原理一览

![工作原理](docs/how-it-works.zh.svg)

四步看懂：**会话里留下的文件线索 → Host 会话投影提取路径（只提取路径，不读文件内容）→ 按优先级选出目标文件夹 → 点击标题栏「文件夹」按钮，一键在文件管理器中打开**。

## 界面截图

![对话标题栏里的「文件夹」按钮](assets/screenshot-1.png)

![点击后在文件资源管理器中打开对话文件所在的文件夹](assets/screenshot-2.png)

## 功能

- 在会话标题栏、状态标签旁增加一个紧凑的「文件夹」按钮。
- 从会话记录本身解析对话文件的位置：回复里的文件链接、工具写入/编辑/展示的文件、用户引用的文件。
- 优先选择最新一批交付/写入文件中文件最多的文件夹（避免最新消息同时提到项目根目录文件和一个素材子目录时，只跳进素材目录）；忽略临时目录、依赖目录、系统目录和缓存目录；没有找到文件时退回会话工作目录。
- 会对路径线索做有效性校验：来自 shell/Python 代码片段的转义反斜杠等无效碎片会被忽略，不会被误当成文件夹。
- 支持之后才打开的较早会话：如果投影值还没有随会话一起送到页面，页面加载或点击按钮时会向服务端补取一次该会话的投影，然后再打开文件夹。
- 鼠标悬停在按钮上可查看将要打开的完整路径。

最新修复见 [CHANGELOG.md](CHANGELOG.md)（包括 v1.1.3 对无效路径碎片的过滤与会话工作目录回退）。

## 环境要求

- DeepSeek Harness `0.3.0-rc.3` 或 `0.4.0-rc.1`（兼容的 `0.3.x` / `0.4.x` 版本）。
- 已启用本地桌面文件服务的 DSH 桌面端/Web 端环境。
- 已在 Windows 11 验证。macOS 和 Linux 预期可通过 DSH 的桌面文件服务工作，但尚未测试。

## 安装

### 从 GitHub 安装（插件 → 添加插件）

1. 打开 DSH → **插件** → **添加插件**。
2. 在插件来源中粘贴 `https://github.com/yeyeyeye32123/dsh-findfile` 并确认。
3. 如果标题栏按钮没有立刻出现，刷新页面（桌面端按 `Ctrl+R`）。

DSH 支持从 Git 地址、tarball、本地目录和 npm 包安装插件。从 GitHub 安装需要本机有 `git` 且能访问 GitHub；如果网络访问 GitHub 困难，可以先克隆仓库，再安装本地目录。

### 从本地克隆安装

```sh
git clone https://github.com/yeyeyeye32123/dsh-findfile
```

然后在 DSH → 插件 → 添加插件，填入克隆目录的绝对路径。

## 使用方法

1. 打开任意对话。
2. 点击会话标题栏里的文件夹图标/「文件夹」按钮。
3. 系统文件管理器（Windows 为文件资源管理器）会直接打开对应文件夹。

如果会话里还没有记录任何文件，按钮会打开会话的工作目录。找不到位置，或当前连接不支持打开本地文件夹时，按钮旁会短暂显示提示文字。

## 文件夹如何选择

Host 端注册一个 DSH 会话投影，从持久化会话事件中收集：

- `tool/call` 参数（`read`、`write`、`edit`、`apply_patch`、`present`、shell 命令等）
- `user/message` 内容（包括 `@` 文件引用）
- `assistant/message` 内容（包括 Markdown 文件链接）
- `workspace-root/change` 的工作目录

路径会做规范化和百分号解码，并做有效性校验：不是 Windows 或 POSIX 绝对路径的碎片（例如 shell 片段里转义出来的单反斜杠）会被丢弃。目标文件夹的选择规则是：先看最近一次交付事件中由助手交付/写入的文件（`assistant`、`present`、`write`、`edit`、`apply_patch` 等来源），取其中文件数最多的文件夹（数量相同则保留先出现的目录）；如果没有交付文件，再依次取最新的用户引用文件、任意文件、任意提到过的条目，最后退回会话工作目录。`node_modules`、临时目录、`AppData`、`Program Files`、`.git`、`.cache`、`.dsh*`、`.asar` 归档等系统/依赖路径会被排除。

## 隐私

- 插件没有任何网络请求，也没有遥测。
- 只通过 DSH 的会话投影 API 读取当前会话事件中的文件路径线索，不读取文件内容。
- 打开文件夹使用 DSH 自带的桌面文件服务（`desktopFiles.open`）；插件不写文件，也不在 DSH 正常会话投影缓存之外保存数据。

## 开发

```sh
git clone https://github.com/yeyeyeye32123/dsh-findfile
cd dsh-findfile
npm test
```

需要 Node.js 22 或更新版本。本包没有运行时依赖。

| 文件 | 作用 |
| --- | --- |
| `index.js` | Host 入口：注册会话投影 |
| `projection.js` | 纯事件折叠与客户端视图 |
| `paths.js` | 路径提取与规范化 |
| `client.js` | 标题栏按钮 UI 与打开文件夹操作 |
| `cordis.patch.yml` | DSH bundle 补丁 |
| `locale/` | 英文和中文元数据 |

## 许可

MIT © 2026 yeyeyeye32123

这是非官方社区插件，与 DeepSeek 无关联，也未获得其认可。

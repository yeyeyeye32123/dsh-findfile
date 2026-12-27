# Conversation Folder for DeepSeek Harness

[中文说明](README.zh.md)

A community plugin for DeepSeek Harness (DSH). It adds a **folder button** to the session header. One click opens the folder that contains the files of the **current conversation** in your system file manager — no more scrolling up through the chat to find where a file was saved.

![Preview](docs/preview.svg)

## At a glance

![How it works](docs/how-it-works.en.svg)

Four steps: **path clues in the conversation → Host session projection (paths only, no file contents) → pick the target folder by priority → one click on the header folder button to open it in your file manager**.

## Screenshot

![The folder button in the conversation header](assets/screenshot-1.png)

![The conversation folder opened in File Explorer](assets/screenshot-2.png)

## Features

- Adds a compact **文件夹** (Folder) button to the session header, next to the status chips.
- Resolves the conversation's file folder from the session record itself: file links in replies, files written, edited or presented by tools, and files referenced by the user.
- Prefers the folder holding the most files from the latest delivery batch (files delivered or written by the assistant). This avoids jumping into a narrow asset subfolder when the latest message also delivered project-level files. Temporary, dependency, system and cache directories are ignored. If no file is found, it falls back to the session working directory.
- Validates path clues and ignores malformed fragments (for example escaped backslashes from shell or Python snippets), so code snippets cannot be mistaken for folders.
- Works with historical conversations opened later: if the projection has not arrived with the session baseline, the plugin fetches that session's projection when the conversation view loads or when you click the button, then opens the folder.
- Hover the button to see the exact path that will be opened.

See [CHANGELOG.md](CHANGELOG.md) for the latest fixes (including v1.1.3's handling of malformed path fragments and the session working-directory fallback).

## Requirements

- DeepSeek Harness `0.3.0-rc.3` or `0.4.0-rc.1` (and compatible `0.3.x` / `0.4.x` releases).
- A DSH desktop/web setup with the local desktop-file service enabled.
- Verified on Windows 11. macOS and Linux are expected to work through DSH's desktop-file service, but are not yet tested.

## Install

### From GitHub (Plugins → Add plugin)

1. Open DSH → **Plugins** → **Add plugin**.
2. Paste `https://github.com/yeyeyeye32123/dsh-findfile` as the plugin source and confirm.
3. If the header button does not appear immediately, refresh the page (`Ctrl+R` in the desktop app).

DSH installs plugins from Git addresses, tarballs, local directories and npm packages. Installing from GitHub needs `git` and network access to GitHub. If GitHub is hard to reach from your network, clone the repository and install the local directory instead.

### From a local clone

```sh
git clone https://github.com/yeyeyeye32123/dsh-findfile
```

Then use DSH → Plugins → Add plugin → enter the absolute path of the cloned directory.

## Usage

1. Open any conversation.
2. Click the folder icon/button in the session header.
3. The folder opens in Windows File Explorer (or your system file manager).

If the session has not recorded any file yet, the button opens the session working directory. When no location can be found, or the current connection does not support opening local folders, a short message appears next to the button.

## How the folder is chosen

The Host half registers one DSH session projection that folds the durable session events:

- `tool/call` arguments (`read`, `write`, `edit`, `apply_patch`, `present`, shell commands, ...)
- `user/message` content, including `@` file references
- `assistant/message` content, including Markdown file links
- `workspace-root/change` for the working directory

Paths are normalized and percent-decoded. Path clues are validated: fragments that are not absolute Windows or POSIX paths (such as a lone backslash-escaped quote from a shell snippet) are discarded. For the target folder, the plugin looks at files with a delivered/written source (`assistant`, `present`, `write`, `edit`, `apply_patch`, ...) from the most recent delivery event and chooses the folder containing the most of them (ties keep the folder that appears first). If no delivered file is found, it then uses the newest user-referenced file, then any file, then any touched entry, and finally the session working directory. Folders under `node_modules`, temp directories, `AppData`, `Program Files`, `.git`, `.cache`, `.dsh*`, `.asar` archives and similar system/dependency paths are excluded.

## Privacy

- The plugin has no network code and no telemetry.
- It only reads file-path mentions from the current session's events through DSH's session projection API. It does not read file contents.
- Opening a folder uses DSH's own desktop-file service (`desktopFiles.open`). The plugin writes no files and does not store data outside DSH's normal session projection cache.

## Development

```sh
git clone https://github.com/yeyeyeye32123/dsh-findfile
cd dsh-findfile
npm test
```

Requires Node.js 22 or newer. The package has no runtime dependencies.

| File | Purpose |
| --- | --- |
| `index.js` | Host entry: registers the session projection |
| `projection.js` | Pure event fold and client view |
| `paths.js` | Path extraction and normalization helpers |
| `client.js` | Header button UI and open-folder action |
| `cordis.patch.yml` | DSH bundle patch |
| `locale/` | English and Chinese metadata |

## License

MIT © 2026 yeyeyeye32123

This is an unofficial community plugin and is not affiliated with or endorsed by DeepSeek.

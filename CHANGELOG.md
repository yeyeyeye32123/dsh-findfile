# Changelog

## 1.1.3 - 2026-12-27

- Fixed stray backslash escapes from shell/Python snippets (for example `p.replace('\\','/')`) being treated as a drive-relative path: such fragments are ignored, so a conversation with no real file paths falls back to the session working directory.
- Bumped the projection state version so cached sessions drop previously stored stray entries.

## 1.1.2 - 2026-12-27

- Fixed target-folder selection when the latest delivery mentions files in several folders: the folder holding the most files from that latest batch is preferred (ties keep the first folder), so a message mentioning both project files and an asset subfolder opens the project folder.

## 1.1.1 - 2026-12-27

- Added compatibility with DSH 0.4.0-rc.1; `engines.dsh` now covers `0.3.x` and `0.4.x`.

## 1.1.0 - 2026-12-27

- Renamed the package and repository to `dsh-findfile`.
- Updated install links and marketplace metadata.

## 1.0.0 - 2026-12-27

- Initial public release.
- Adds a session-header folder button that opens the current conversation's file folder in the system file manager.
- Resolves the target folder from session file references and tool calls, preferring recently delivered or written files and ignoring system/dependency directories.
- Fetches session projections on demand for historical conversations.

# Changelog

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

![Preview](preview.svg)

Adds a compact folder button to the DeepSeek Harness conversation header. Clicking it opens the folder containing the current conversation's files in the system file manager.

- Reads file-path clues from the session record (file mentions, tool calls, delivery messages); it does not read file contents, has no network code, and collects no telemetry.
- Prefers the folder holding the most files from the latest delivery batch, then user-referenced files, then the session working directory.
- Ignores temporary, dependency, system and cache directories, as well as malformed path fragments from code snippets.
- Works for historical conversations; falls back to the session working directory when the conversation has no files.

See the [README](../README.md) for install and usage, and the [changelog](../CHANGELOG.md) for recent fixes.

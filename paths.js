/**
 * Path extraction for conversation file tracking.
 *
 * Pure, synchronous, dependency-free helpers shared by the plugin Host entry
 * and its unit tests. Every input is the durable Session event payload, so
 * extraction is deterministic and replay-safe.
 */
import path from 'node:path';

export const MAX_ENTRIES = 300;
export const MAX_FOLDERS = 80;
export const MAX_FILES_PER_FOLDER = 60;
export const MAX_ITEMS_PER_SOURCE = 120;

const DIR_KEYS = new Set([
  'dir', 'dirs', 'directory', 'directories', 'folder', 'folders', 'root', 'cwd',
  'workdir', 'workingdirectory', 'working_directory', 'work_dir',
  'target_dir', 'targetdir', 'outputdir', 'output_dir', 'outdir',
  'basedir', 'base_dir', 'folder_path', 'folderpath', 'save_dir', 'dest_dir', 'destination_dir',
]);

const FILE_KEYS = new Set([
  'file_path', 'filepath', 'file', 'files', 'filename', 'file_name', 'file-name',
  'target_file', 'targetfile', 'source_file', 'sourcefile',
  'source_path', 'sourcepath', 'source_paths', 'sourcepaths',
  'read_path', 'write_path', 'save_path', 'savepath',
  'output_path', 'outputpath', 'out_path', 'outpath',
  'result_path', 'resultpath', 'document_path', 'documentpath', 'pdf_path', 'pdfpath',
]);

const GENERIC_KEYS = new Set([
  'path', 'paths', 'target', 'targets', 'source', 'sources', 'src',
  'input', 'inputs', 'output', 'outputs', 'out', 'save', 'location', 'target_path', 'targetpath',
]);

const SKIP_KEYS = new Set([
  'pattern', 'glob', 'path_prefix', 'pathprefix', 'url', 'uri', 'href', 'link',
  'content', 'text', 'prompt', 'query', 'description', 'title', 'label', 'name',
  'id', 'callid', 'sessionid', 'model', 'provider', 'command', 'script', 'args',
  'old_string', 'new_string', 'identifiers', 'doc', 'regex', 'include',
]);

const SHELL_TOOLS = new Set(['pwsh', 'bash', 'sh', 'shell', 'cmd', 'terminal', 'run_command']);
const FILE_PATH_TOOLS = new Set([
  'read', 'write', 'edit', 'apply_patch', 'present', 'read_image', 'edit_image',
  'multi_edit', 'str_replace_editor', 'create_file', 'delete_file',
]);
const GLOB_DIR_TOOLS = new Set(['glob', 'list_dir', 'ls']);

const COMMON_EXT = /\.(?:pdf|md|markdown|docx?|pptx?|xlsx?|csv|tsv|txt|log|json|jsonl|ya?ml|toml|ini|cfg|conf|xml|html?|css|scss|js|mjs|cjs|jsx|ts|tsx|py|ps1|psm1|bat|cmd|sh|zsh|zip|rar|7z|tar|gz|png|jpe?g|gif|webp|bmp|ico|svg|mp3|wav|flac|mp4|mov|avi|mkv|ipynb|tex|bib|exe|lnk|java|c|cpp|h|go|rs|rb|php|sql|vue|svelte)$/i;

export function isWindowsStyle(value) {
  return typeof value === 'string' && (/^[A-Za-z]:[\\/]/.test(value)
    || /^\\\\[^\\\s]+\\[^\\\s]/.test(value));
}

export function flavorOfPath(value) {
  return isWindowsStyle(value) ? 'win32' : 'posix';
}

function pathModule(flavor) {
  return flavor === 'win32' ? path.win32 : path.posix;
}

export function parentDir(value) {
  const P = pathModule(flavorOfPath(value));
  return P.dirname(value);
}

export function baseName(value) {
  const P = pathModule(flavorOfPath(value));
  return P.basename(value) || value;
}

export function dirKey(dir) {
  return isWindowsStyle(dir) ? dir.toLowerCase() : dir;
}

export function pathKey(kind, value) {
  return `${kind}:${isWindowsStyle(value) ? value.toLowerCase() : value}`;
}

function trimSeparators(value) {
  let out = value;
  while (out.length > 1 && (out.endsWith('/') || out.endsWith('\\'))) {
    if (/^[A-Za-z]:[\\/]$/.test(out) || out === '/' || out === '\\') break;
    out = out.slice(0, -1);
  }
  return out;
}

function unwrapQuotes(value) {
  let out = value.trim();
  for (let i = 0; i < 3; i += 1) {
    if (out.length < 2) break;
    const a = out[0];
    const b = out[out.length - 1];
    if ((a === '"' && b === '"') || (a === "'" && b === "'") || (a === '`' && b === '`')
      || (a === '“' && b === '”') || (a === '「' && b === '」') || (a === '《' && b === '》')) {
      out = out.slice(1, -1).trim();
      continue;
    }
    break;
  }
  return out;
}

function trimTrailingPunctuation(value) {
  let out = value.replace(/[.,;!?，。；：！？、]+$/u, '');
  const pairs = [['(', ')'], ['[', ']'], ['{', '}'], ['<', '>'], ['（', '）'], ['【', '】'], ['「', '」'], ['『', '』']];
  for (const [open, close] of pairs) {
    while (out.endsWith(close)) {
      const opens = out.split(open).length - 1;
      const closes = out.split(close).length - 1;
      if (closes <= opens) break;
      out = out.slice(0, -1).replace(/[.,;!?，。；：！？、]+$/u, '');
    }
  }
  return out;
}

function decodePercentEscapes(value) {
  if (!/%[0-9A-Fa-f]{2}/.test(value)) return value;
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

/**
 * Resolve a raw path fragment against the Session working directory.
 * Returns a normalized absolute path, or null when the fragment is not a
 * usable local path (URL, flag, asar-internal path, malformed value).
 */
export function resolveCandidate(raw, cwd) {
  if (typeof raw !== 'string') return null;
  let s = raw.trim();
  if (!s || s.length > 1024 || /[\r\n\0]/.test(s)) return null;
  s = unwrapQuotes(s);
  if (!s || s.length > 1024) return null;
  if (/^[a-zA-Z][a-zA-Z0-9+.-]*:\/\//.test(s) && !isWindowsStyle(s)) return null;
  s = trimTrailingPunctuation(s);
  if (!s) return null;
  s = decodePercentEscapes(s);
  if (s === '.' || s === '..' || s === '/' || s === '\\') return null;
  if (/^[A-Za-z]:(?![\\/])/.test(s)) return null;
  // A lone leading backslash is a drive-relative fragment, usually a code
  // escape such as p.replace('\\','/') rather than a real path.
  if (/^\\/.test(s) && !/^\\\\[^\\\s]+\\[^\\\s]/.test(s)) return null;

  const cwdWin = isWindowsStyle(cwd);
  const cwdPosix = typeof cwd === 'string' && cwd.startsWith('/') && !cwdWin;
  const winAbs = isWindowsStyle(s);
  const posixAbs = s.startsWith('/') && !winAbs;
  if (cwdWin && posixAbs) return null;
  if (cwdPosix && /^[A-Za-z]:[\\/]/.test(s)) return null;

  const flavor = winAbs ? 'win32'
    : cwdWin ? 'win32'
      : cwdPosix ? 'posix'
        : posixAbs ? 'posix'
          : (process.platform === 'win32' ? 'win32' : 'posix');

  if (flavor === 'win32' && /[*?<>|"]/.test(s)) return null;

  const P = pathModule(flavor);
  let out;
  try {
    if (P.isAbsolute(s)) {
      out = P.normalize(s);
    } else {
      if (!cwd) return null;
      out = P.resolve(cwd, s);
    }
  } catch {
    return null;
  }
  if (!out) return null;
  out = trimSeparators(out);
  if (!out) return null;
  if (/\.asar(?:[\\/]|$)/i.test(out)) return null;
  return out;
}

function guessKind(raw, resolved) {
  const trimmed = typeof raw === 'string' ? raw.trim().replace(/^["'`]+/, '') : '';
  if (/[\\/]$/.test(trimmed)) return 'dir';
  const P = pathModule(flavorOfPath(resolved));
  const base = P.basename(resolved);
  if (!base || base === '.' || base === '..') return 'dir';
  if (/\.[^./\\]+$/.test(base)) return 'file';
  return 'dir';
}

function makeItem(raw, cwd, kindHint) {
  const resolved = resolveCandidate(raw, cwd);
  if (!resolved) return null;
  const kind = kindHint === 'file' || kindHint === 'dir' ? kindHint : guessKind(raw, resolved);
  return { path: resolved, kind };
}

function looksLikePathToken(value, allowBareFileName) {
  if (!value) return false;
  if (isWindowsStyle(value)) return true;
  if (value.startsWith('/') || value.startsWith('./') || value.startsWith('../')
    || value.startsWith('.\\') || value.startsWith('..\\')) return true;
  if (value.includes('/') || value.includes('\\')) return true;
  if (allowBareFileName && !/\s/.test(value) && COMMON_EXT.test(value)) return true;
  return false;
}

function cleanWindowsBare(value) {
  let s = value;
  const cut = s.search(/[，。；：！？、;（）【】「」『』]/u);
  if (cut >= 0) s = s.slice(0, cut);
  s = s.trim();
  s = s.replace(/\s+--?[A-Za-z][^\s]*.*$/u, '');
  // Drop prose that follows a file extension, unless the remainder is part of the path.
  for (let i = 0; i < 3; i += 1) {
    const ext = /^([\s\S]*\.[A-Za-z0-9]{1,8})\s+([^\s]+)$/u.exec(s);
    if (ext && !/[\\/]/.test(ext[2])) {
      s = ext[1];
      continue;
    }
    const zh = /\s+[\u4e00-\u9fff]{1,3}$/u.exec(s);
    if (zh) {
      s = s.slice(0, zh.index);
      continue;
    }
    break;
  }
  return trimTrailingPunctuation(s.trim());
}

function extractBareAbsolute(text, cwd, add) {
  const cwdPosix = typeof cwd === 'string' && cwd.startsWith('/') && !isWindowsStyle(cwd);
  if (!cwdPosix) {
    const reWin = /(?<![A-Za-z0-9+.-])(?:[A-Za-z]:[\\/]|\\\\[^\\\s])(?:(?!\s+(?:[A-Za-z]:[\\/]|\\\\[^\\\s]))[^\r\n"'<>|`])*/g;
    for (const m of text.matchAll(reWin)) {
      const cleaned = cleanWindowsBare(m[0]);
      if (cleaned && isWindowsStyle(cleaned)) add(cleaned, undefined);
    }
  }
  if (cwdPosix) {
    const rePosix = /(?:^|[\s"'(\[{（])(\/[^\s\r\n"'<>|`，。；：！？、）（【】「」『』]+)/gm;
    for (const m of text.matchAll(rePosix)) {
      const cleaned = trimTrailingPunctuation(m[1].replace(/[.,;:!?]+$/u, ''));
      if (cleaned.startsWith('/') && !cleaned.startsWith('//')) add(cleaned, undefined);
    }
  }
}

/**
 * Extract local path candidates from one text block (user or assistant text).
 */
export function extractPathsFromText(text, cwd, options = {}) {
  if (typeof text !== 'string' || !text) return [];
  const items = [];
  const masks = [];
  const add = (raw, hint) => {
    if (items.length >= MAX_ITEMS_PER_SOURCE) return;
    const item = makeItem(raw, cwd, hint);
    if (item) items.push(item);
  };
  const mask = (start, end) => {
    if (end > start) masks.push([start, end]);
  };

  if (!options.absoluteOnly) {
    for (const m of text.matchAll(/`([^`\r\n]{1,500})`/g)) {
      const raw = m[1].trim();
      if (looksLikePathToken(raw, true)) add(raw, undefined);
      mask(m.index, m.index + m[0].length);
    }
    for (const m of text.matchAll(/\]\(\s*<?([^<>\r\n]{1,500}?)>?\s*\)/g)) {
      const dest = m[1].trim();
      if (!dest || dest.startsWith('#') || /^(?:https?|mailto|data|javascript):/i.test(dest)) continue;
      if (looksLikePathToken(dest, true) || dest.startsWith('/') || isWindowsStyle(dest)) add(dest, undefined);
      mask(m.index, m.index + m[0].length);
    }
    if (options.atRefs) {
      for (const m of text.matchAll(/(?:^|[\s(（\[`"'])@(?:"([^"\r\n]+)"|'([^'\r\n]+)'|“([^”\r\n]+)”|`([^`\r\n]+)`)/gm)) {
        const raw = (m[1] || m[2] || m[3] || m[4] || '').trim();
        if (looksLikePathToken(raw, true)) add(raw, undefined);
        const at = m.index + m[0].indexOf('@');
        mask(at, m.index + m[0].length);
      }
      for (const m of text.matchAll(/(?:^|[\s(（\[`"'])@([A-Za-z]:[\\/][^\r\n"'<>`，。；：！？、]+)/gm)) {
        const cleaned = cleanWindowsBare(m[1]);
        if (cleaned && isWindowsStyle(cleaned)) add(cleaned, undefined);
        const at = m.index + m[0].indexOf('@');
        mask(at, m.index + m[0].length);
      }
      for (const m of text.matchAll(/(?:^|[\s(（\[`"'])@([^\s@，。；：！？、"'<>）】()]+)/gm)) {
        const raw = m[1].trim();
        if (!isWindowsStyle(raw) && looksLikePathToken(raw, true)) add(raw, undefined);
        const at = m.index + m[0].indexOf('@');
        mask(at, m.index + m[0].length);
      }
    }
    for (const m of text.matchAll(/["'“]([A-Za-z]:[\\/][^"'”\r\n]*|\\\\[^"'”\r\n]+)["'”]/g)) {
      const cleaned = cleanWindowsBare(m[1]);
      if (cleaned && isWindowsStyle(cleaned)) add(cleaned, undefined);
      mask(m.index, m.index + m[0].length);
    }
  }

  let rest = text;
  if (masks.length > 0) {
    masks.sort((a, b) => b[0] - a[0]);
    for (const [start, end] of masks) {
      rest = rest.slice(0, start) + ' '.repeat(Math.max(0, end - start)) + rest.slice(end);
    }
  }
  extractBareAbsolute(rest, cwd, add);
  return items;
}

function processKeyValue(key, raw, toolName, cwd, out) {
  if (typeof raw !== 'string') return;
  const lk = key.toLowerCase();
  let kind = null;
  if (DIR_KEYS.has(lk)) kind = 'dir';
  else if (FILE_KEYS.has(lk)) kind = 'file';
  else if (GENERIC_KEYS.has(lk)) {
    if (GLOB_DIR_TOOLS.has(toolName)) kind = 'dir';
    else if (FILE_PATH_TOOLS.has(toolName)) kind = 'file';
  } else {
    return;
  }
  if (out.length >= MAX_ITEMS_PER_SOURCE) return;
  const value = raw.trim();
  if (!value || value.length > 1024 || /[\r\n]/.test(value)) return;
  const item = makeItem(value, cwd, kind || undefined);
  if (item) out.push(item);
}

function walkArgs(value, toolName, cwd, out, depth, parentKey) {
  if (out.length >= MAX_ITEMS_PER_SOURCE || depth > 6) return;
  if (typeof value === 'string') {
    if (parentKey) processKeyValue(parentKey, value, toolName, cwd, out);
    return;
  }
  if (Array.isArray(value)) {
    for (const item of value) walkArgs(item, toolName, cwd, out, depth + 1, parentKey);
    return;
  }
  if (value && typeof value === 'object') {
    for (const [key, val] of Object.entries(value)) {
      const lk = key.toLowerCase();
      if (SKIP_KEYS.has(lk) || lk.startsWith('_')) continue;
      walkArgs(val, toolName, cwd, out, depth + 1, key);
    }
  }
}

function extractPatchPaths(argsRaw, cwd, out) {
  let patch = argsRaw;
  try {
    const parsed = JSON.parse(argsRaw);
    if (parsed && typeof parsed.input === 'string') patch = parsed.input;
    else if (parsed && typeof parsed.patch === 'string') patch = parsed.patch;
    else if (typeof parsed === 'string') patch = parsed;
  } catch {
    // Some hosts deliver free-form patch text directly.
  }
  for (const line of patch.split(/\r?\n/)) {
    if (out.length >= MAX_ITEMS_PER_SOURCE) break;
    const m = /^\s*\*\*\*\s+(?:Add|Update|Delete)\s+File:\s*(.+?)\s*$/.exec(line)
      || /^\s*\*\*\*\s+Move\s+to:\s*(.+?)\s*$/.exec(line);
    if (!m) continue;
    const item = makeItem(m[1], cwd, 'file');
    if (item) out.push(item);
  }
}

/**
 * Extract local path candidates from one tool/call event.
 * @returns {Array<{path: string, kind: 'file'|'dir'}>}
 */
export function extractPathsFromToolCall(toolName, argsRaw, cwd) {
  const out = [];
  if (typeof argsRaw !== 'string' || !argsRaw.trim()) return out;
  if (toolName === 'apply_patch') {
    extractPatchPaths(argsRaw, cwd, out);
    return out;
  }
  let args = null;
  try {
    args = JSON.parse(argsRaw);
  } catch {
    args = null;
  }
  if (args && typeof args === 'object') {
    walkArgs(args, toolName, cwd, out, 0, null);
  }
  if (SHELL_TOOLS.has(toolName)) {
    const command = args && typeof args === 'object'
      ? (typeof args.command === 'string' ? args.command : typeof args.cmd === 'string' ? args.cmd : '')
      : '';
    if (command) {
      for (const item of extractPathsFromText(command, cwd, { absoluteOnly: true })) {
        if (out.length >= MAX_ITEMS_PER_SOURCE) break;
        out.push(item);
      }
    }
  }
  return out;
}

export { looksLikePathToken };

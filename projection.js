/**
 * Pure session projection fold for the file folders panel.
 *
 * State records every file/folder the conversation touched, newest last.
 * The wire view groups entries into folders for the Client panel.
 */
import {
  MAX_ENTRIES,
  MAX_FOLDERS,
  MAX_FILES_PER_FOLDER,
  extractPathsFromText,
  extractPathsFromToolCall,
  parentDir,
  baseName,
  dirKey,
  isWindowsStyle,
  pathKey,
} from './paths.js';

export const PROJECTION_KEY = 'fileFolders';
export const STATE_VERSION = 3;

const KIND_FILE = 'file';
const KIND_DIR = 'dir';

const DELIVERED_SOURCES = new Set([
  'assistant', 'present', 'write', 'edit', 'apply_patch',
  'create_file', 'multi_edit', 'str_replace_editor',
]);

function isNoiseDir(dir) {
  if (typeof dir !== 'string' || !dir) return true;
  const normalized = dir.replace(/\//g, '\\');
  if (/\.asar(?:\\|$)/i.test(normalized)) return true;
  return /\\(?:node_modules|appdata|temp|tmp|windows|program files|program files \(x86\)|programdata|\.dsh[^\\]*|\.git|\.cache|\$recycle\.bin|system volume information)(?:\\|$)/i.test(normalized);
}

function pickTargetDir(entries, cwd) {
  const candidates = (Array.isArray(entries) ? entries : []).filter(entry =>
    entry && typeof entry.path === 'string' && typeof entry.dir === 'string'
    && entry.dir && !isNoiseDir(entry.dir)
    && (isWindowsStyle(entry.path) || entry.path.startsWith('/')));
  const newestWhere = predicate => {
    let maxSeq = -Infinity;
    let hit = null;
    for (const entry of candidates) {
      if (!predicate(entry)) continue;
      const seq = entry.seq || 0;
      if (seq > maxSeq) {
        maxSeq = seq;
        hit = entry;
      }
    }
    return hit;
  };
  const delivered = candidates.filter(entry => entry.kind === KIND_FILE
    && DELIVERED_SOURCES.has(entry.source));
  if (delivered.length > 0) {
    const maxSeq = Math.max(...delivered.map(entry => entry.seq || 0));
    const latest = delivered.filter(entry => (entry.seq || 0) === maxSeq);
    const groups = new Map();
    for (const entry of latest) {
      const key = dirKey(entry.dir);
      const group = groups.get(key);
      if (group) group.count += 1;
      else groups.set(key, { dir: entry.dir, count: 1 });
    }
    let best = null;
    for (const group of groups.values()) {
      if (!best || group.count > best.count) best = group;
    }
    if (best) return best.dir;
  }
  const userFile = newestWhere(entry => entry.kind === KIND_FILE && entry.source === 'user');
  if (userFile) return userFile.dir;
  const anyFile = newestWhere(entry => entry.kind === KIND_FILE);
  if (anyFile) return anyFile.dir;
  const anyEntry = newestWhere(() => true);
  if (anyEntry) return anyEntry.dir;
  return cwd || null;
}

export function createInitialState(header) {
  const cwd = header && typeof header.cwd === 'string' && header.cwd ? header.cwd : null;
  return { cwd, entries: [] };
}

function addItems(state, items, seq, source) {
  if (!Array.isArray(items) || items.length === 0) return state;
  let entries = state.entries;
  let next = null;
  let changed = false;

  for (const item of items) {
    if (!item || typeof item.path !== 'string' || !item.path) continue;
    const kind = item.kind === KIND_DIR ? KIND_DIR : KIND_FILE;
    const dir = kind === KIND_DIR ? item.path : parentDir(item.path);
    if (!dir) continue;
    const key = pathKey(kind, item.path);
    const index = entries.findIndex(entry => pathKey(entry.kind, entry.path) === key);
    if (index >= 0) {
      const existing = entries[index];
      if (existing.seq === seq && existing.source === source && existing.dir === dir) continue;
      if (!next) next = entries.slice();
      next[index] = { path: item.path, dir, kind, seq, source };
      next.push(next.splice(index, 1)[0]);
      entries = next;
      changed = true;
      continue;
    }
    if (!next) next = entries.slice();
    next.push({ path: item.path, dir, kind, seq, source });
    entries = next;
    changed = true;
  }

  if (!changed) return state;
  if (next.length > MAX_ENTRIES) next.splice(0, next.length - MAX_ENTRIES);
  return { ...state, entries: next };
}

function contentTexts(content) {
  if (!Array.isArray(content)) return [];
  const texts = [];
  for (const block of content) {
    if (block && block.type === 'text' && typeof block.text === 'string' && block.text) {
      texts.push(block.text);
    }
  }
  return texts;
}

function extractMessageItems(content, cwd, forUser) {
  const items = [];
  for (const text of contentTexts(content)) {
    const found = extractPathsFromText(text, cwd, { atRefs: forUser });
    for (const item of found) items.push(item);
    if (items.length >= 120) break;
  }
  return items;
}

/**
 * Fold one durable Session event into the projection state.
 * Returns the same state reference for events this projection ignores.
 */
export function applySessionEvent(state, event) {
  if (!state || !event || typeof event !== 'object') return state;
  switch (event.type) {
    case 'workspace-root/change': {
      const cwd = event.data && event.data.cwd;
      if (typeof cwd !== 'string' || !cwd || cwd === state.cwd) return state;
      return { ...state, cwd };
    }
    case 'tool/call': {
      const data = event.data;
      if (!data || typeof data.name !== 'string' || typeof data.arguments !== 'string') return state;
      const items = extractPathsFromToolCall(data.name, data.arguments, state.cwd);
      return addItems(state, items, event.seq ?? 0, data.name);
    }
    case 'user/message': {
      const data = event.data;
      if (!data || !data.source || data.source.kind !== 'user') return state;
      const items = extractMessageItems(data.content, state.cwd, true);
      return addItems(state, items, event.seq ?? 0, 'user');
    }
    case 'assistant/message': {
      const data = event.data;
      const message = data && data.message;
      if (!message) return state;
      const items = extractMessageItems(message.content, state.cwd, false);
      return addItems(state, items, event.seq ?? 0, 'assistant');
    }
    default:
      return state;
  }
}

export function buildView(state) {
  const cwd = state && typeof state.cwd === 'string' && state.cwd ? state.cwd : null;
  const entries = state && Array.isArray(state.entries) ? state.entries : [];
  const foldersByKey = new Map();
  for (const entry of entries) {
    if (!entry || typeof entry.path !== 'string' || typeof entry.dir !== 'string' || !entry.dir) continue;
    const key = dirKey(entry.dir);
    let folder = foldersByKey.get(key);
    if (!folder) {
      folder = { dir: entry.dir, lastSeq: entry.seq || 0, files: [] };
      foldersByKey.set(key, folder);
    }
    if ((entry.seq || 0) > folder.lastSeq) folder.lastSeq = entry.seq || 0;
    if (entry.kind === KIND_FILE) {
      const fileKey = pathKey(KIND_FILE, entry.path);
      if (!folder.files.some(file => pathKey(KIND_FILE, file.path) === fileKey)) {
        folder.files.push({
          path: entry.path,
          name: baseName(entry.path),
          seq: entry.seq || 0,
          source: entry.source || '',
        });
      }
    }
  }
  const allFolders = [...foldersByKey.values()].map(folder => {
    folder.files.sort((a, b) => b.seq - a.seq);
    const fileCount = folder.files.length;
    return {
      dir: folder.dir,
      lastSeq: folder.lastSeq,
      files: folder.files.slice(0, MAX_FILES_PER_FOLDER),
      fileCount,
    };
  }).sort((a, b) => b.lastSeq - a.lastSeq);

  const totalFiles = allFolders.reduce((sum, folder) => sum + folder.fileCount, 0);
  const folders = allFolders.slice(0, MAX_FOLDERS);
  const targetDir = pickTargetDir(entries, cwd);
  return { cwd, targetDir, folders, totalFiles, totalFolders: allFolders.length };
}

function validString(value) {
  return typeof value === 'string';
}

function validEntry(entry) {
  if (!entry || typeof entry !== 'object') return false;
  if (!validString(entry.path) || !validString(entry.dir)) return false;
  if (entry.kind !== KIND_FILE && entry.kind !== KIND_DIR) return false;
  if (typeof entry.seq !== 'number' || !Number.isFinite(entry.seq)) return false;
  return validString(entry.source);
}

export function isState(value) {
  if (!value || typeof value !== 'object') return false;
  if (!(value.cwd === null || validString(value.cwd))) return false;
  if (!Array.isArray(value.entries)) return false;
  return value.entries.every(validEntry);
}

export function isView(value) {
  if (!value || typeof value !== 'object') return false;
  if (!(value.cwd === null || validString(value.cwd))) return false;
  if (!(value.targetDir === null || validString(value.targetDir))) return false;
  if (!Array.isArray(value.folders)) return false;
  if (typeof value.totalFiles !== 'number' || typeof value.totalFolders !== 'number') return false;
  return value.folders.every(folder => {
    if (!folder || typeof folder !== 'object') return false;
    if (!validString(folder.dir) || typeof folder.lastSeq !== 'number') return false;
    if (typeof folder.fileCount !== 'number' || !Array.isArray(folder.files)) return false;
    return folder.files.every(file => file && validString(file.path) && validString(file.name)
      && typeof file.seq === 'number' && validString(file.source));
  });
}

function makeSchema(label, validate) {
  return {
    parse(value) {
      if (!validate(value)) throw new Error(`${label} failed validation`);
      return value;
    },
    safeParse(value) {
      return validate(value)
        ? { success: true, data: value }
        : { success: false, error: new Error(`${label} failed validation`) };
    },
  };
}

export const stateSchema = makeSchema('fileFolders state', isState);
export const viewSchema = makeSchema('fileFolders view', isView);

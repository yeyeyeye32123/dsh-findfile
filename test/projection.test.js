import test from 'node:test';
import assert from 'node:assert/strict';
import {
  PROJECTION_KEY,
  STATE_VERSION,
  applySessionEvent,
  buildView,
  createInitialState,
  isState,
  isView,
  stateSchema,
  viewSchema,
} from '../projection.js';

test('projection identity and initial state', () => {
  assert.equal(PROJECTION_KEY, 'fileFolders');
  assert.equal(STATE_VERSION, 3);
  assert.deepEqual(createInitialState({ cwd: 'D:\\work part' }), { cwd: 'D:\\work part', entries: [] });
  assert.equal(createInitialState({}).cwd, null);
});

test('workspace-root/change updates the working directory', () => {
  const initial = createInitialState({ cwd: 'D:\\work part' });
  const moved = applySessionEvent(initial, {
    type: 'workspace-root/change',
    data: { cwd: 'D:\\work part\\概率论真题' },
  });
  assert.equal(moved.cwd, 'D:\\work part\\概率论真题');
  assert.equal(applySessionEvent(initial, { type: 'workspace-root/change', data: { cwd: 'D:\\work part' } }), initial);
  assert.equal(applySessionEvent(initial, { type: 'unknown/event', data: {} }), initial);
});

test('entry dedupe moves a path to the newest position', () => {
  let state = createInitialState({ cwd: 'D:\\work' });
  const call = (seq, file) => applySessionEvent(state, {
    type: 'tool/call',
    seq,
    data: { name: 'write', arguments: JSON.stringify({ file_path: file }) },
  });
  state = call(1, 'D:\\work\\a\\x.md');
  state = call(2, 'D:\\work\\b\\y.md');
  state = call(3, 'D:\\work\\a\\x.md');
  assert.equal(state.entries.length, 2);
  assert.equal(state.entries.at(-1).path, 'D:\\work\\a\\x.md');
  assert.equal(state.entries.at(-1).seq, 3);
});

test('user messages only count when authored by the user', () => {
  const initial = createInitialState({ cwd: 'D:\\work' });
  const ignored = applySessionEvent(initial, {
    type: 'user/message',
    seq: 1,
    data: { source: { kind: 'assistant' }, content: [{ type: 'text', text: 'D:\\work\\a.md' }] },
  });
  assert.equal(ignored, initial);
});

test('buildView prefers delivered folders and ignores system directories', () => {
  let state = createInitialState({ cwd: 'D:\\work part' });
  state = applySessionEvent(state, {
    type: 'tool/call',
    seq: 10,
    data: { name: 'write', arguments: JSON.stringify({ file_path: 'D:\\work part\\out\\report.md' }) },
  });
  state = applySessionEvent(state, {
    type: 'user/message',
    seq: 20,
    data: {
      source: { kind: 'user' },
      content: [{ type: 'text', text: '扫描件在 @"D:\\work part\\scans\\scan.pdf"' }],
    },
  });
  state = applySessionEvent(state, {
    type: 'tool/call',
    seq: 30,
    data: { name: 'read', arguments: JSON.stringify({ path: 'D:\\work part\\later\\readme.md' }) },
  });
  state = applySessionEvent(state, {
    type: 'tool/call',
    seq: 40,
    data: { name: 'write', arguments: JSON.stringify({ file_path: 'D:\\work part\\node_modules\\pkg\\index.js' }) },
  });

  const view = buildView(state);
  assert.equal(view.targetDir, 'D:\\work part\\out');
  assert.equal(view.totalFiles, 4);
  assert.equal(view.totalFolders, 4);
  assert.equal(
    view.folders.find(folder => folder.dir === 'D:\\work part\\out').files[0].name,
    'report.md',
  );
  assert.equal(isState(state), true);
  assert.equal(isView(view), true);
});

test('buildView falls back to cwd with no file references', () => {
  const view = buildView(createInitialState({ cwd: 'D:\\work' }));
  assert.deepEqual(view, {
    cwd: 'D:\\work',
    targetDir: 'D:\\work',
    folders: [],
    totalFiles: 0,
    totalFolders: 0,
  });
});

test('buildView ignores stray backslash tokens and falls back to cwd', () => {
  const initial = createInitialState({ cwd: 'D:\\work part' });
  const state = applySessionEvent(initial, {
    type: 'tool/call',
    seq: 1,
    data: { name: 'pwsh', arguments: JSON.stringify({ command: String.raw`p.replace('\\','/')` }) },
  });
  assert.deepEqual(state.entries, []);
  assert.equal(buildView(state).targetDir, 'D:\\work part');
  const stale = { cwd: 'D:\\work part', entries: [{
    kind: 'dir', source: 'pwsh', path: '\\' + "'", dir: '\\' + "'", seq: 1,
  }] };
  assert.equal(buildView(stale).targetDir, 'D:\\work part');
});

test('target folder prefers the folder holding most files of the latest delivered batch', () => {
  const initial = createInitialState({ cwd: 'D:\\work\\project' });
  const files = [
    'assets/screenshot-1.png',
    'assets/screenshot-2.png',
    'screenshots.json',
    'README.md',
    'CHANGELOG.md',
  ];
  const text = files.map(file => `[${file}](${file})`).join('\n');
  const state = applySessionEvent(initial, {
    type: 'assistant/message',
    seq: 50,
    data: { message: { content: [{ type: 'text', text }] } },
  });
  assert.equal(buildView(state).targetDir, 'D:\\work\\project');
});

test('target folder tie keeps the first folder in the latest delivered message', () => {
  const initial = createInitialState({ cwd: 'D:\\work\\概率论真题' });
  const text = [
    '[练习](practice/M1_练习.pdf)',
    '[详解](practice/M1_详解.pdf)',
    '[合集练习](概率论期末专项练习.pdf)',
    '[合集详解](概率论期末专项详解.pdf)',
  ].join('\n');
  const state = applySessionEvent(initial, {
    type: 'assistant/message',
    seq: 60,
    data: { message: { content: [{ type: 'text', text }] } },
  });
  assert.equal(buildView(state).targetDir, 'D:\\work\\概率论真题\\practice');
});

test('schemas accept valid state/view and reject malformed values', () => {
  let state = createInitialState({ cwd: 'D:\\work' });
  state = applySessionEvent(state, {
    type: 'tool/call',
    seq: 2,
    data: { name: 'write', arguments: JSON.stringify({ file_path: 'out\\a.md' }) },
  });
  const view = buildView(state);
  assert.equal(stateSchema.parse(state), state);
  assert.equal(viewSchema.parse(view), view);
  assert.equal(stateSchema.safeParse({}).success, false);
  assert.equal(viewSchema.safeParse({ cwd: null }).success, false);
});

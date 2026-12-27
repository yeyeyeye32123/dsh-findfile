import test from 'node:test';
import assert from 'node:assert/strict';
import {
  baseName,
  dirKey,
  extractPathsFromText,
  extractPathsFromToolCall,
  isWindowsStyle,
  parentDir,
  resolveCandidate,
} from '../paths.js';

test('resolveCandidate decodes percent-encoded Windows paths', () => {
  const encoded = 'D%3A%5Cwork%20part%5C%E6%A6%82%E7%8E%87%E8%AE%BA%5Cpractice%5CM1%20%E7%BB%83%E4%B9%A0.pdf';
  assert.equal(resolveCandidate(encoded, 'D:\\work part'), 'D:\\work part\\概率论\\practice\\M1 练习.pdf');
});

test('resolveCandidate resolves relative paths against the session cwd', () => {
  assert.equal(
    resolveCandidate('practice\\M1_练习.pdf', 'D:\\work part\\概率论真题'),
    'D:\\work part\\概率论真题\\practice\\M1_练习.pdf',
  );
  assert.equal(resolveCandidate('*.md', 'D:\\work part'), null);
  assert.equal(resolveCandidate('https://example.com/a.pdf', 'D:\\work part'), null);
  assert.equal(resolveCandidate('D:\\work\\app.asar\\inner.js', 'D:\\work'), null);
  assert.equal(resolveCandidate('D:\\work\\report.md。', 'D:\\work'), 'D:\\work\\report.md');
  assert.equal(resolveCandidate('"D:\\work part\\report.md"', 'D:\\work'), 'D:\\work part\\report.md');
});

test('path helpers preserve Windows and POSIX flavors', () => {
  assert.equal(isWindowsStyle('C:\\a\\b.md'), true);
  assert.equal(isWindowsStyle(String.raw`\\'`), false);
  assert.equal(isWindowsStyle(String.raw`\\server\share\a.md`), true);
  assert.equal(isWindowsStyle('/home/user/a.md'), false);
  assert.equal(parentDir('D:\\work part\\practice\\M1.pdf'), 'D:\\work part\\practice');
  assert.equal(parentDir('/home/user/a.txt'), '/home/user');
  assert.equal(baseName('D:\\work\\a.pdf'), 'a.pdf');
  assert.equal(dirKey('D:\\Work\\A'), 'd:\\work\\a');
});

test('ignores backslash escapes from shell code', () => {
  assert.equal(resolveCandidate('\\' + "'", 'D:\\work'), null);
  const shell = extractPathsFromToolCall(
    'pwsh',
    JSON.stringify({ command: String.raw`p.replace('\\','/')` }),
    'D:\\work',
  );
  assert.deepEqual(shell, []);
});

test('extractPathsFromText handles markdown links, code spans and @ references', () => {
  const link = extractPathsFromText('见 [M1 练习](<practice/M1%20练习.pdf>)', 'D:\\work part\\概率论真题');
  assert.deepEqual(link, [{ path: 'D:\\work part\\概率论真题\\practice\\M1 练习.pdf', kind: 'file' }]);

  const code = extractPathsFromText('打开 `D:\\work\\a.txt`，不要 `https://example.com/b.txt`', 'D:\\work');
  assert.deepEqual(code, [{ path: 'D:\\work\\a.txt', kind: 'file' }]);

  const ref = extractPathsFromText('看下 @practice/M1_练习.pdf 谢谢', 'D:\\work part', { atRefs: true });
  assert.deepEqual(ref, [{ path: 'D:\\work part\\practice\\M1_练习.pdf', kind: 'file' }]);
});

test('extractPathsFromToolCall reads structured tool arguments', () => {
  const write = extractPathsFromToolCall(
    'write',
    JSON.stringify({ file_path: 'practice\\M2.md', content: 'D:\\fake\\should-not.mdx' }),
    'D:\\work part',
  );
  assert.deepEqual(write, [{ path: 'D:\\work part\\practice\\M2.md', kind: 'file' }]);

  const shell = extractPathsFromToolCall(
    'pwsh',
    JSON.stringify({ command: 'Get-ChildItem "D:\\work part\\docs"' }),
    'D:\\work part',
  );
  assert.deepEqual(shell, [{ path: 'D:\\work part\\docs', kind: 'dir' }]);
});

test('extractPathsFromToolCall understands apply_patch headers', () => {
  const patch = [
    '*** Begin Patch',
    '*** Add File: practice\\new.md',
    '+hello',
    '*** Update File: docs\\plan.md',
    '*** Move to: docs\\plan-final.md',
    '*** End Patch',
  ].join('\n');
  const items = extractPathsFromToolCall('apply_patch', JSON.stringify({ input: patch }), 'D:\\work part');
  assert.deepEqual(items.map(item => item.path).sort(), [
    'D:\\work part\\docs\\plan-final.md',
    'D:\\work part\\docs\\plan.md',
    'D:\\work part\\practice\\new.md',
  ]);
});

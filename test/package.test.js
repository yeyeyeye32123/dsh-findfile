import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const root = new URL('../', import.meta.url);

test('client module id matches the package name', () => {
  const pkg = JSON.parse(readFileSync(new URL('package.json', root), 'utf8'));
  const client = readFileSync(new URL('client.js', root), 'utf8');
  const match = client.match(/window\.__ModuleLoader__\.load\(\{\s*id:\s*'([^']+)'/);
  assert.ok(match, 'client loader id should be present');
  assert.equal(match[1], pkg.name);
});

test('bundle patch row uses the package name', () => {
  const pkg = JSON.parse(readFileSync(new URL('package.json', root), 'utf8'));
  const patch = readFileSync(new URL('cordis.patch.yml', root), 'utf8');
  assert.match(patch, new RegExp(`name:\\s*'${pkg.name}'`));
  assert.equal(pkg.dsh.bundle.patch, './cordis.patch.yml');
});

test('release metadata files exist', () => {
  for (const file of [
    'README.md',
    'README.zh.md',
    'LICENSE',
    'CHANGELOG.md',
    'docs/preview.svg',
    'docs/how-it-works.zh.svg',
    'docs/how-it-works.en.svg',
    'assets/icon-180.png',
    'assets/screenshot-1.png',
    'assets/screenshot-2.png',
    'screenshots.json',
  ]) {
    assert.ok(readFileSync(new URL(file, root)).length > 0, `${file} should not be empty`);
  }
});

test('engines.dsh covers DSH 0.3 and 0.4 releases', () => {
  const pkg = JSON.parse(readFileSync(new URL('package.json', root), 'utf8'));
  assert.equal(pkg.engines.dsh, '^0.3.0-rc.3 || ^0.4.0-rc.1');
});

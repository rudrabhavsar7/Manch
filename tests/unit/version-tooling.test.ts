import { afterEach, describe, expect, it } from 'vitest';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { checkVersion, prepareRelease } from '../../tooling/versioning.mjs';
const folders: string[] = [];
afterEach(() => folders.splice(0).forEach(path => rmSync(path, { recursive: true, force: true })));
function fixture() {
  const root = mkdtempSync(join(tmpdir(), 'manch-version-')); folders.push(root);
  writeFileSync(join(root, 'package.json'), JSON.stringify({ version: '0.1.0', private: true }));
  writeFileSync(join(root, 'CHANGELOG.md'), '# Changelog\n\n## [0.1.0] - Unreleased\n\nInitial version.\n');
  return root;
}
describe('local release preparation', () => {
  it('checks package/changelog consistency', () => {
    const root = fixture(); expect(checkVersion(root)).toBe('0.1.0');
    writeFileSync(join(root, 'CHANGELOG.md'), '# Changelog');
    expect(() => checkVersion(root)).toThrow(/changelog/i);
  });
  it('previews without mutation, then writes only requested version documents', () => {
    const root = fixture(); const before = readFileSync(join(root, 'package.json'), 'utf8');
    expect(prepareRelease(root, '0.2.0')).toContain('0.2.0');
    expect(readFileSync(join(root, 'package.json'), 'utf8')).toBe(before);
    prepareRelease(root, '0.2.0', true);
    expect(checkVersion(root)).toBe('0.2.0');
    expect(JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')).private).toBe(true);
  });
  it.each(['latest', '1.2', '1.2.3;git tag bad', '01.2.3'])('rejects invalid semver %s before writing', version => {
    const root = fixture(); expect(() => prepareRelease(root, version, true)).toThrow(/semver/i);
    expect(checkVersion(root)).toBe('0.1.0');
  });
});

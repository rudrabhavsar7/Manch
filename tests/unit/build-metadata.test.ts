import { describe, expect, it } from 'vitest';
import { resolveBuildMetadata } from '../../tooling/build-metadata.mjs';
describe('build metadata', () => {
  it('prefers actual checkout commit, records dirty source', () => {
    expect(resolveBuildMetadata({ gitCommit: 'a'.repeat(40), vercelCommit: 'b'.repeat(40), gitStatus: ' M src/file.ts', environment: 'preview' })).toEqual({ commit: 'a'.repeat(40), sourceDirty: true, environment: 'staging' });
  });
  it('uses Vercel commit without falsely claiming unknown source clean', () => {
    expect(resolveBuildMetadata({ vercelCommit: 'b'.repeat(40), environment: 'production' })).toEqual({ commit: 'b'.repeat(40), sourceDirty: true, environment: 'production' });
  });
  it.each([41, 63])('rejects malformed commit length %s', length => {
    expect(resolveBuildMetadata({ gitCommit: 'a'.repeat(length), vercelCommit: 'b'.repeat(length) }).commit).toBe('unknown');
  });
  it('marks a verified clean checkout clean and sanitizes metadata', () => {
    expect(resolveBuildMetadata({ gitCommit: 'a'.repeat(40), gitStatus: '', environment: 'secret-value' })).toEqual({ commit: 'a'.repeat(40), sourceDirty: false, environment: 'development' });
    expect(resolveBuildMetadata({ vercelCommit: 'secret-value' }).commit).toBe('unknown');
  });
});

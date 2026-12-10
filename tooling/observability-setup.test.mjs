import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, symlink, mkdir, writeFile, stat, chmod, link, unlink } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

for (const key of ['secretPath', 'logPath']) {
  test(`setup refuses a hardlinked ${key} before changing shared inode permissions`, async () => {
    const { setupObservability } = await import('./observability-setup.mjs');
    const root = await mkdtemp(join(tmpdir(), 'manch-hardlink-'));
    const outside = await mkdtemp(join(tmpdir(), 'manch-outside-'));
    try {
      const paths = await setupObservability(root);
      const target = join(outside, 'private.txt');
      await writeFile(target, 'preserve private fixture', { mode: 0o600 });
      await unlink(paths[key]);
      await link(target, paths[key]);
      await assert.rejects(setupObservability(root), /hardlink/);
      assert.equal(await readFile(target, 'utf8'), 'preserve private fixture');
      if (process.platform !== 'win32') assert.equal((await stat(target)).mode & 0o777, 0o600);
    } finally { await rm(root, { recursive: true, force: true }); await rm(outside, { recursive: true, force: true }); }
  });
}

test('setup creates only dedicated storage, preserves secret and existing logs', async () => {
  const { setupObservability } = await import('./observability-setup.mjs');
  const root = await mkdtemp(join(tmpdir(), 'manch-observability-'));
  try {
    const first = await setupObservability(root);
    const secret = await readFile(first.secretPath, 'utf8');
    assert.match(secret, /^[a-f0-9]{64}\n$/);
    assert.equal(await readFile(first.logPath, 'utf8'), '');
    await writeFile(first.logPath, 'existing local record\n');
    const again = await setupObservability(root);
    assert.equal(await readFile(again.secretPath, 'utf8'), secret);
    assert.equal(await readFile(again.logPath, 'utf8'), 'existing local record\n');
    assert.equal(first.secretPath, join(root, '.superpowers', 'observability', 'grafana-admin.secret'));
  } finally { await rm(root, { recursive: true, force: true }); }
});

test('POSIX setup grants collector read access beneath a private parent and repairs old modes', { skip: process.platform === 'win32' }, async () => {
  const { setupObservability } = await import('./observability-setup.mjs');
  const root = await mkdtemp(join(tmpdir(), 'manch-observability-'));
  try {
    const first = await setupObservability(root);
    const base = join(root, '.superpowers', 'observability');
    await chmod(base, 0o755);
    await chmod(join(base, 'logs'), 0o700);
    await chmod(first.logPath, 0o600);
    await writeFile(first.logPath, 'preserve record\n');
    await setupObservability(root);
    assert.equal((await stat(base)).mode & 0o777, 0o700);
    assert.equal((await stat(join(base, 'logs'))).mode & 0o777, 0o755);
    assert.equal((await stat(first.logPath)).mode & 0o777, 0o644);
    assert.equal(await readFile(first.logPath, 'utf8'), 'preserve record\n');
  } finally { await rm(root, { recursive: true, force: true }); }
});

test('setup refuses an empty existing password instead of starting with empty credentials', async () => {
  const { setupObservability } = await import('./observability-setup.mjs');
  const root = await mkdtemp(join(tmpdir(), 'manch-observability-'));
  try {
    const first = await setupObservability(root);
    await writeFile(first.secretPath, '');
    await assert.rejects(setupObservability(root), /secret is empty/);
  } finally { await rm(root, { recursive: true, force: true }); }
});

test('setup refuses redirected observability directory', async () => {
  const { setupObservability } = await import('./observability-setup.mjs');
  const root = await mkdtemp(join(tmpdir(), 'manch-observability-'));
  const outside = await mkdtemp(join(tmpdir(), 'manch-outside-'));
  try {
    await mkdir(join(root, '.superpowers'));
    await symlink(outside, join(root, '.superpowers', 'observability'), process.platform === 'win32' ? 'junction' : 'dir');
    await assert.rejects(setupObservability(root), /symbolic link/);
  } finally {
    await rm(root, { recursive: true, force: true });
    await rm(outside, { recursive: true, force: true });
  }
});

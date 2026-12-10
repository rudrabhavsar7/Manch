import { randomBytes } from 'node:crypto';
import { chmod, lstat, mkdir, open } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

async function directory(path, mode = 0o700, repair = true) {
  try { await mkdir(path, { mode }); } catch (error) {
    if (error.code !== 'EEXIST') throw error;
  }
  const stat = await lstat(path);
  if (stat.isSymbolicLink() || !stat.isDirectory()) throw new Error('Refusing symbolic link or non-directory observability storage');
  if (repair) await chmod(path, mode);
}

async function createFile(path, content, mode) {
  try {
    const handle = await open(path, 'wx', mode);
    try { await handle.writeFile(content); } finally { await handle.close(); }
  } catch (error) {
    if (error.code !== 'EEXIST') throw error;
    const stat = await lstat(path);
    if (stat.isSymbolicLink() || !stat.isFile()) throw new Error('Refusing symbolic link or non-file observability storage');
    if (stat.nlink > 1) throw new Error('Refusing hardlinked observability storage');
    if (path.endsWith('.secret') && stat.size === 0) throw new Error('Existing Grafana secret is empty; repair locally before starting');
  }
  // Existing paths are checked above before changing access; never truncate an existing capture or secret.
  await chmod(path, mode);
}

export async function setupObservability(root = resolve(dirname(fileURLToPath(import.meta.url)), '..')) {
  const base = join(root, '.superpowers', 'observability');
  await directory(join(root, '.superpowers'), 0o700, false);
  await directory(base);
  await directory(join(base, 'logs'), 0o755);
  const secretPath = join(base, 'grafana-admin.secret');
  const logPath = join(base, 'logs', 'manch.jsonl');
  // The enclosing directory is private. The mounted Docker secret must be readable by Grafana UID 472.
  await createFile(secretPath, `${randomBytes(32).toString('hex')}\n`, 0o644);
  await createFile(logPath, '', 0o644);
  return { secretPath, logPath };
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  try {
    await setupObservability();
    console.log('Local observability storage ready. Grafana password preserved in .superpowers/observability/grafana-admin.secret.');
  } catch (error) {
    console.error(error instanceof Error ? error.message : 'Observability setup failed');
    process.exitCode = 1;
  }
}

import { spawn } from 'node:child_process';
import { appendFileSync, mkdirSync, renameSync, rmSync, lstatSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { StringDecoder } from 'node:string_decoder';
import { isLogRecord } from '../src/lib/observability/schema.mjs';
import { setupObservability } from './observability-setup.mjs';

const checkout = fileURLToPath(new URL('../', import.meta.url));
const MAX_LINE = 8192;

function safeCapturePath(file) {
  let parent = dirname(resolve(file));
  for (;;) {
    try {
      const stat = lstatSync(parent);
      if (stat.isSymbolicLink() || !stat.isDirectory()) return false;
    } catch (error) { if (error.code !== 'ENOENT') return false; }
    const next = dirname(parent);
    if (next === parent) break;
    parent = next;
  }
  try {
    const stat = lstatSync(file);
    if (stat.isSymbolicLink() || !stat.isFile() || stat.nlink > 1) return false;
  } catch (error) { if (error.code !== 'ENOENT') return false; }
  return true;
}

/** Each stream gets its own decoder and line buffer; stdout and stderr never mix JSON fragments. */
export function createLogCapture({ file, maxBytes = 10 * 1024 * 1024, terminal = () => {} }) {
  let pending = '';
  let dropping = false;
  const decoder = new StringDecoder('utf8');
  const persist = line => {
    try {
      if (!line || Buffer.byteLength(line) > MAX_LINE) return;
      const record = JSON.parse(line);
      if (!isLogRecord(record)) return;
      const output = `${JSON.stringify(record)}\n`;
      const bytes = Buffer.byteLength(output);
      if (bytes > maxBytes) return;
      if (!safeCapturePath(file)) return;
      mkdirSync(dirname(file), { recursive: true, mode: 0o755 });
      let size = 0;
      try { size = lstatSync(file).size; } catch (error) { if (error.code !== 'ENOENT') return; }
      if (size + bytes > maxBytes) {
        rmSync(`${file}.1`, { force: true });
        renameSync(file, `${file}.1`);
      }
      // The enclosing observability directory is private; only this log folder
      // is mounted read-only for the non-root collector.
      appendFileSync(file, output, { mode: 0o644 });
    } catch {
      // Disk and parse failures must not disrupt the child process or echo unsafe fallback content.
    }
  };
  const consume = text => {
    const fragments = text.split('\n');
    for (let i = 0; i < fragments.length; i++) {
      if (!dropping && pending.length + fragments[i].length <= MAX_LINE) pending += fragments[i];
      else { dropping = true; pending = ''; }
      if (i < fragments.length - 1) {
        if (!dropping) persist(pending);
        pending = ''; dropping = false;
      }
    }
  };
  return {
    write(chunk) {
      try { terminal(chunk); } catch { /* Output failure must not disable capture. */ }
      try { consume(typeof chunk === 'string' ? chunk : decoder.write(chunk)); } catch { pending = ''; dropping = true; }
    },
    end() {
      consume(decoder.end());
      if (!dropping) persist(pending);
      pending = '';
    },
  };
}

export function nextArguments(args) {
  const [command, ...rest] = args;
  if (!['dev', 'start'].includes(command)) throw new Error('Use logged-next.mjs dev|start');
  const result = [command];
  let hostname = false;
  let port = false;
  for (let i = 0; i < rest.length; i++) {
    const flag = rest[i];
    if (['--hostname', '-H'].includes(flag)) {
      const value = rest[++i];
      if (!['127.0.0.1', 'localhost', '::1'].includes(value)) throw new Error('Local logs require a loopback hostname');
      if (hostname) throw new Error('Duplicate hostname');
      hostname = true; result.push(flag, value);
    } else if (['--port', '-p'].includes(flag)) {
      const value = rest[++i];
      if (!/^\d{1,5}$/.test(value ?? '') || Number(value) < 1 || Number(value) > 65535 || port) throw new Error('Invalid port');
      port = true; result.push(flag, value);
    } else if (command === 'dev' && ['--turbopack', '--turbo'].includes(flag)) result.push(flag);
    else throw new Error('Unsupported local Next option');
  }
  if (!hostname) result.push('--hostname', '127.0.0.1');
  if (!port) result.push('--port', '3000');
  return result;
}

export async function runNext(args = process.argv.slice(2)) {
  const nextArgs = nextArguments(args);
  await setupObservability(checkout);
  const require = createRequire(import.meta.url);
  const file = resolve(checkout, '.superpowers/observability/logs/manch.jsonl');
  const child = spawn(process.execPath, [require.resolve('next/dist/bin/next'), ...nextArgs], {
    cwd: checkout, env: process.env, stdio: ['inherit', 'pipe', 'pipe'], windowsHide: true,
  });
  const output = createLogCapture({ file, terminal: chunk => process.stdout.write(chunk) });
  const errors = createLogCapture({ file, terminal: chunk => process.stderr.write(chunk) });
  child.stdout.on('data', chunk => output.write(chunk));
  child.stderr.on('data', chunk => errors.write(chunk));
  const stop = signal => { child.kill(signal); };
  process.on('SIGINT', stop); process.on('SIGTERM', stop);
  child.on('error', () => { process.stderr.write('Local Next process could not start.\n'); process.exitCode = 1; });
  child.on('close', (code, signal) => {
    output.end(); errors.end();
    process.off('SIGINT', stop); process.off('SIGTERM', stop);
    process.exitCode = code ?? (signal ? 1 : 0);
  });
  return child;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try { await runNext(); } catch { process.stderr.write('Local log storage or Next arguments are invalid. Run observability:setup and use a loopback listener.\n'); process.exitCode = 1; }
}

import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, readdirSync, rmSync, symlinkSync, mkdirSync, existsSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createLogCapture, nextArguments } from './logged-next.mjs';

const record = { schemaVersion: 1, time: '2026-12-11T00:00:00.000Z', level: 'info',
  event: 'app.started', service: 'manch', appVersion: '0.1.0', apiVersion: 1,
  syncProtocolVersion: 1, commit: '0123456789abcdef0123456789abcdef01234567', sourceDirty: false, environment: 'development' };

test('refuses redirected log ancestors instead of writing outside capture storage', () => {
  const dir = mkdtempSync(join(tmpdir(), 'manch-links-'));
  const outside = mkdtempSync(join(tmpdir(), 'manch-outside-'));
  try {
    mkdirSync(join(outside, 'nested'));
    symlinkSync(outside, join(dir, 'redirect'), process.platform === 'win32' ? 'junction' : 'dir');
    const capture = createLogCapture({ file: join(dir, 'redirect', 'nested', 'manch.jsonl') });
    capture.write(`${JSON.stringify(record)}\n`); capture.end();
    assert(!existsSync(join(outside, 'nested', 'manch.jsonl')));
  } finally { rmSync(dir, { recursive: true, force: true }); rmSync(outside, { recursive: true, force: true }); }
});

test('refuses a redirected capture file without changing its target', t => {
  const dir = mkdtempSync(join(tmpdir(), 'manch-links-'));
  try {
    const target = join(dir, 'outside.txt'); writeFileSync(target, 'preserve');
    try { symlinkSync(target, join(dir, 'manch.jsonl'), 'file'); }
    catch (error) { if (error.code === 'EPERM') { t.skip('File symlinks require Windows Developer Mode'); return; } throw error; }
    const capture = createLogCapture({ file: join(dir, 'manch.jsonl') });
    capture.write(`${JSON.stringify(record)}\n`); capture.end();
    assert.equal(readFileSync(target, 'utf8'), 'preserve');
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('captures prerelease build metadata and SHA-256 build identities', () => {
  const dir = mkdtempSync(join(tmpdir(), 'manch-logs-'));
  try {
    const file = join(dir, 'manch.jsonl');
    const capture = createLogCapture({ file });
    const line = `${JSON.stringify({ ...record, appVersion: '0.2.0-rc.1+build.7', commit: 'A'.repeat(64) })}\n`;
    capture.write(line); capture.end();
    assert.equal(readFileSync(file, 'utf8'), line);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('captures only validated records across chunks; terminal output remains intact', () => {
  const dir = mkdtempSync(join(tmpdir(), 'manch-logs-'));
  try {
    const file = join(dir, 'manch.jsonl');
    const terminal = [];
    const capture = createLogCapture({ file, terminal: chunk => terminal.push(chunk.toString()) });
    const safe = JSON.stringify(record);
    const input = `console secret\n${JSON.stringify({ ...record, authorization: 'Bearer secret' })}\n${JSON.stringify({ ...record, event: 'password=secret' })}\n${safe}\n`;
    capture.write(input.slice(0, 25)); capture.write(input.slice(25)); capture.end();
    assert.equal(terminal.join(''), input);
    assert.equal(readFileSync(file, 'utf8'), `${safe}\n`);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('bounds log growth with one backup and rejects oversized lines', () => {
  const dir = mkdtempSync(join(tmpdir(), 'manch-logs-'));
  try {
    const file = join(dir, 'manch.jsonl');
    const line = `${JSON.stringify(record)}\n`;
    const capture = createLogCapture({ file, maxBytes: Buffer.byteLength(line) + 10 });
    capture.write('x'.repeat(20000)); capture.write(`\n${line.repeat(5)}`); capture.end();
    assert.deepEqual(readdirSync(dir).sort(), ['manch.jsonl', 'manch.jsonl.1']);
    assert.equal(readFileSync(file, 'utf8'), line);
    assert.equal(readFileSync(`${file}.1`, 'utf8'), line);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('file failures never suppress terminal output or throw', () => {
  const output = [];
  const capture = createLogCapture({ file: '\0', terminal: chunk => output.push(chunk.toString()) });
  const line = `${JSON.stringify(record)}\n`;
  assert.doesNotThrow(() => { capture.write(line); capture.end(); });
  assert.equal(output.join(''), line);
});

test('restricts commands and defaults listener to loopback on normal Next port', () => {
  assert.deepEqual(nextArguments(['dev']), ['dev', '--hostname', '127.0.0.1', '--port', '3000']);
  assert.deepEqual(nextArguments(['start', '-p', '3200']), ['start', '-p', '3200', '--hostname', '127.0.0.1']);
  assert.throws(() => nextArguments(['build']));
  assert.throws(() => nextArguments(['dev', '--hostname', '0.0.0.0']));
});

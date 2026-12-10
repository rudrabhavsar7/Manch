import { describe, expect, it } from 'vitest';
import { createLogger } from '@/lib/observability/logger';

const build = { appVersion: '0.1.0', apiVersion: 1, syncProtocolVersion: 1,
  commit: '0123456789abcdef0123456789abcdef01234567', sourceDirty: false, environment: 'test' };

describe('allowlisted structured logging', () => {
  it.each(['0.2.0-rc.1', '0.2.0+build.7', '0.2.0-rc.1+build.7'])(
    'retains supported release metadata for %s', appVersion => {
      const lines: string[] = [];
      const log = createLogger({ write: line => { lines.push(line); },
        getBuildInfo: () => ({ ...build, appVersion, commit: 'a'.repeat(64) }) });
      log('info', 'app.started');
      expect(lines).toHaveLength(1);
      expect(JSON.parse(lines[0])).toMatchObject({ appVersion, commit: 'a'.repeat(64) });
    },
  );

  it('emits versioned records, retaining only bounded safe context', () => {
    const lines: string[] = [];
    const log = createLogger({ write: line => { lines.push(line); }, getBuildInfo: () => build });
    log('info', 'http.request.completed', {
      requestId: '22cbb8fa-d593-488c-a683-95c0ff3c465e', route: 'gigs.join', method: 'POST',
      status: 200, durationMs: 12.5, outcome: 'success', pin: '4821',
      headers: { authorization: 'Bearer secret' }, error: { message: 'secret' },
      userId: 'private', payload: { song: 'private' }, url: 'https://secret.invalid?token=secret',
    });
    expect(JSON.parse(lines[0])).toMatchObject({ schemaVersion: 1, service: 'manch',
      ...build, event: 'http.request.completed', level: 'info', route: 'gigs.join', status: 200, durationMs: 12.5 });
    expect(lines[0]).not.toMatch(/4821|secret|private|headers|authorization|payload|userId|url/);
    expect(JSON.parse(lines[0]).time).toMatch(/^\d{4}-\d{2}-\d{2}T/);
  });

  it('drops invalid or attacker-controlled values even under allowed names', () => {
    const lines: string[] = [];
    const log = createLogger({ write: line => { lines.push(line); }, getBuildInfo: () => build });
    log('error', 'sync.transport.error', { requestId: '22cbb8fa-d593-488c-a683-95c0ff3c465e\n', route: 'secret', status: Infinity,
      durationMs: -1, outcome: 'secret'.repeat(5000), transport: { token: 'secret' }, code: 'password=secret' });
    expect(JSON.parse(lines[0])).toEqual({ schemaVersion: 1, service: 'manch', ...build,
      time: expect.any(String), level: 'error', event: 'sync.transport.error' });
    log('info', 'secret-event' as never, {});
    expect(lines).toHaveLength(1);
  });

  it.each(['01.2.3', '1.02.3', '1.2.03', '1.2.3-01', '1.2.3\nsecret', '1.2.3\n', `1.2.3+${'x'.repeat(128)}`])(
    'drops malformed or oversized release metadata %s', appVersion => {
      const lines: string[] = [];
      createLogger({ write: line => { lines.push(line); }, getBuildInfo: () => ({ ...build, appVersion }) })('info', 'app.started');
      expect(lines).toHaveLength(0);
    },
  );

  it('never propagates writer, metadata or hostile field failures', () => {
    const log = createLogger({ write: () => { throw new Error('disk full'); }, getBuildInfo: () => build });
    expect(() => log('info', 'app.started')).not.toThrow();
    const brokenMetadata = createLogger({ getBuildInfo: () => { throw new Error('metadata'); } });
    expect(() => brokenMetadata('info', 'app.started')).not.toThrow();
    expect(() => log('info', 'app.started', new Proxy({}, { get() { throw new Error('hostile'); } }))).not.toThrow();
  });
});

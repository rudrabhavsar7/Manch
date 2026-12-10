import { afterEach, expect, it, vi } from 'vitest';
import { register } from '@/instrumentation';

afterEach(() => { vi.unstubAllEnvs(); vi.restoreAllMocks(); });

it('emits startup only in the Node server runtime', async () => {
  const output = vi.spyOn(console, 'info').mockImplementation(() => {});
  vi.stubEnv('NEXT_RUNTIME', 'edge');
  await register();
  expect(output.mock.calls).toHaveLength(0);
  vi.stubEnv('NEXT_RUNTIME', 'nodejs');
  await register();
  expect(output.mock.calls.map(([line]) => JSON.parse(line))).toEqual([
    expect.objectContaining({ event: 'app.started', service: 'manch', schemaVersion: 1 }),
  ]);
});

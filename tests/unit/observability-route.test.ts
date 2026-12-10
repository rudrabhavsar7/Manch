import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
const database = vi.hoisted(() => ({ getUser: vi.fn(), rpc: vi.fn() }));
vi.mock('@/lib/supabase/server', () => ({ createClient: async () => ({ auth: { getUser: database.getUser } }) }));
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: () => ({ rpc: database.rpc }) }));
import { POST } from '@/app/api/gigs/join/route';

const request = () => new Request('http://localhost:3000/api/gigs/join', {
  method: 'POST', headers: { Origin: 'http://localhost:3000', 'Content-Type': 'application/json',
    'X-Request-Id': 'attacker-secret', Authorization: 'Bearer private-token' },
  body: JSON.stringify({ pin: '4821' }),
});

describe('admission outcome logging', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    database.getUser.mockResolvedValue({ data: { user: { id: 'private-user' } }, error: null });
    database.rpc.mockResolvedValue({ data: [{ gig_id: 'private-gig', error_code: null }], error: null });
  });
  afterEach(() => { vi.restoreAllMocks(); });

  it.each([
    [200, 'success'], [429, 'rate_limited'], [503, 'unavailable'],
  ])('logs one safe result for status %i', async (status, outcome) => {
    if (status === 429) database.rpc.mockResolvedValue({ data: [{ error_code: 'rate_limited' }], error: null });
    if (status === 503) database.rpc.mockRejectedValue(new Error('private-password'));
    const output = vi.spyOn(console, 'info').mockImplementation(() => {});
    expect((await POST(request())).status).toBe(status);
    const records = output.mock.calls.map(([line]) => JSON.parse(line));
    expect(records).toHaveLength(1);
    expect(records[0]).toMatchObject({ event: 'http.request.completed', route: 'gigs.join',
      method: 'POST', status, outcome, durationMs: expect.any(Number), requestId: expect.stringMatching(/^[0-9a-f-]{36}$/) });
    expect(records[0].durationMs).toBeGreaterThanOrEqual(0);
    expect(JSON.stringify(records)).not.toMatch(/4821|attacker-secret|private-|Bearer/);
  });

  it('logs unsupported versions before authentication and preserves version header', async () => {
    const output = vi.spyOn(console, 'info').mockImplementation(() => {});
    const input = request(); input.headers.set('X-Manch-API-Version', '2');
    const response = await POST(input);
    expect(response.status).toBe(400);
    expect(response.headers.get('X-Manch-API-Version')).toBe('1');
    expect(database.getUser).not.toHaveBeenCalled();
    expect(output.mock.calls.map(([line]) => JSON.parse(line))).toEqual([
      expect.objectContaining({ status: 400, outcome: 'unsupported_version' }),
    ]);
  });

  it('preserves admission when log output throws', async () => {
    vi.spyOn(console, 'info').mockImplementation(() => { throw new Error('disk full'); });
    expect((await POST(request())).status).toBe(200);
  });

  it('records unexpected session failures once without exposing exception text', async () => {
    database.getUser.mockRejectedValue(new Error('Bearer private-token; pin=4821'));
    const output = vi.spyOn(console, 'info').mockImplementation(() => {});
    const response = await POST(request());
    expect(response.status).toBe(500);
    expect(await response.json()).toEqual({ error_code: 'unavailable' });
    expect(response.headers.get('X-Manch-API-Version')).toBe('1');
    const records = output.mock.calls.map(([line]) => JSON.parse(line));
    expect(records).toEqual([expect.objectContaining({ status: 500, outcome: 'internal_error', level: 'error' })]);
    expect(JSON.stringify(records)).not.toMatch(/4821|private-token|Bearer/);
    expect(database.rpc).not.toHaveBeenCalled();
  });
});

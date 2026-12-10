import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { NextRequest, NextResponse } from 'next/server';
const mocks = vi.hoisted(() => ({ updateSession: vi.fn() }));
vi.mock('@/lib/supabase/middleware', () => mocks);
import { middleware } from '@/middleware';
beforeEach(() => { vi.clearAllMocks(); mocks.updateSession.mockResolvedValue(NextResponse.next()); });
afterEach(() => vi.restoreAllMocks());
it('records version rejection without logging the supplied header value', async () => {
  const output = vi.spyOn(console, 'info').mockImplementation(() => {});
  const response = await middleware(new NextRequest('http://localhost/api/v1/gigs/join', { method: 'POST', headers: { 'X-Manch-API-Version': 'private-invalid-value' } }));
  expect(response.status).toBe(400);
  const records = output.mock.calls.map(([line]) => JSON.parse(line));
  expect(records).toEqual([expect.objectContaining({ event: 'http.request.completed', status: 400, outcome: 'unsupported_version', route: 'gigs.join' })]);
  expect(JSON.stringify(records)).not.toContain('private-invalid-value');
});
it('rejects unknown API versions before session access', async () => {
  const response = await middleware(new NextRequest('http://localhost/api/unknown', { headers: { 'X-Manch-API-Version': '2' } }));
  expect(response.status).toBe(400);
  expect(response.headers.get('X-Manch-API-Version')).toBe('1');
  expect(mocks.updateSession).not.toHaveBeenCalled();
});
it('makes version metadata public without session access', async () => {
  expect((await middleware(new NextRequest('http://localhost/api/version'))).headers.get('X-Manch-API-Version')).toBe('1');
  expect(mocks.updateSession).not.toHaveBeenCalled();
});
it.each(['/api/gigs/join', '/api/v1/gigs/join'])('leaves %s authentication to its verified API handler', async path => {
  expect((await middleware(new NextRequest(`http://localhost${path}`))).headers.get('X-Manch-API-Version')).toBe('1');
  expect(mocks.updateSession).not.toHaveBeenCalled();
});
it('preserves session handling for other routes and identifies API replies', async () => {
  expect((await middleware(new NextRequest('http://localhost/api/other'))).headers.get('X-Manch-API-Version')).toBe('1');
  expect(mocks.updateSession).toHaveBeenCalledOnce();
  await middleware(new NextRequest('http://localhost/dashboard'));
  expect(mocks.updateSession).toHaveBeenCalledTimes(2);
});

import { describe, expect, it, vi } from 'vitest';
import { getBuildInfo, API_VERSION, SYNC_PROTOCOL_VERSION } from '@/lib/version';
import { GET } from '@/app/api/version/route';
import { POST as legacy } from '@/app/api/gigs/join/route';
import { POST as v1 } from '@/app/api/v1/gigs/join/route';
vi.mock('@/lib/supabase/server', () => ({ createClient: vi.fn() }));
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: vi.fn() }));
import packageJson from '../../package.json';

describe('public version contract', () => {
  it('uses package semver and independent protocol versions', () => {
    expect(packageJson.version).toBe('0.1.0');
    expect(getBuildInfo()).toMatchObject({ appVersion: packageJson.version, apiVersion: API_VERSION, syncProtocolVersion: SYNC_PROTOCOL_VERSION });
  });
  it('returns only safe metadata without authentication', async () => {
    vi.stubEnv('SUPABASE_SERVICE_ROLE_KEY', 'never-public');
    const response = await GET(new Request('http://localhost/api/version'));
    expect(response.headers.get('X-Manch-API-Version')).toBe('1');
    expect(await response.json()).toEqual(getBuildInfo());
    expect(JSON.stringify(getBuildInfo())).not.toContain('never-public');
    vi.unstubAllEnvs();
  });
  it('aliases v1 to the unchanged legacy handler', () => { expect(v1).toBe(legacy); });
});

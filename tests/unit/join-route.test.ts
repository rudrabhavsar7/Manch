import { beforeEach, describe, expect, it, vi } from 'vitest';
const mocks = vi.hoisted(() => ({ getUser: vi.fn(), rpc: vi.fn() }));
vi.mock('@/lib/supabase/server', () => ({ createClient: async () => ({ auth: { getUser: mocks.getUser } }) }));
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: () => ({ rpc: mocks.rpc }) }));
import { POST } from '@/app/api/gigs/join/route';

const request = (origin='http://localhost:3000') => new Request('http://localhost:3000/api/gigs/join', {
  method:'POST', headers:{Origin:origin, 'Content-Type':'application/json', Prefer:'tx=rollback'},
  body:JSON.stringify({pin:'4821', userId:'attacker-controlled'}),
});
describe('server-owned admission transaction', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getUser.mockResolvedValue({ data:{user:{id:'verified-user'}}, error:null });
    mocks.rpc.mockResolvedValue({data:[{gig_id:'gig',setlist_id:'set',error_code:null}],error:null});
  });
  it('identifies v1 on responses', async () => {
    expect((await POST(request())).headers.get('X-Manch-API-Version')).toBe('1');
  });
  it('rejects unsupported versions before authentication', async () => {
    const req = request(); req.headers.set('X-Manch-API-Version', '2');
    expect((await POST(req)).status).toBe(400);
    expect(mocks.getUser).not.toHaveBeenCalled();
    expect(mocks.rpc).not.toHaveBeenCalled();
  });
  it('derives identity from the verified session and does not forward transaction headers', async () => {
    expect((await POST(request())).status).toBe(200);
    expect(mocks.rpc).toHaveBeenCalledWith('join_gig',{p_pin:'4821',p_user_id:'verified-user'});
  });
  it('rejects cross-origin requests without privileged calls', async () => {
    expect((await POST(request('https://untrusted.invalid'))).status).toBe(403);
    expect(mocks.rpc).not.toHaveBeenCalled();
  });
  it('uses the public Host when Next reconstructs an internal listener URL', async () => {
    const req=new Request('http://localhost:3100/api/gigs/join',{
      method:'POST',headers:{Host:'127.0.0.1:3100',Origin:'http://127.0.0.1:3100','Content-Type':'application/json',
        'X-Forwarded-Host':'untrusted.invalid'},body:JSON.stringify({pin:'4821'}),
    });
    expect((await POST(req)).status).toBe(200);
  });
  it('rejects missing authentication', async () => {
    mocks.getUser.mockResolvedValue({data:{user:null},error:null});
    expect((await POST(request())).status).toBe(401);
    expect(mocks.rpc).not.toHaveBeenCalled();
  });
  it('returns an already committed rate-limit failure', async () => {
    mocks.rpc.mockResolvedValue({data:[{gig_id:null,setlist_id:null,error_code:'rate_limited'}],error:null});
    expect((await POST(request())).status).toBe(429);
    expect(mocks.rpc).toHaveBeenCalledOnce();
  });
});

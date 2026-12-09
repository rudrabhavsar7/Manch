import { createClient } from '@/lib/supabase/server';
import { createAdminClient } from '@/lib/supabase/admin';

const reply = (body: unknown, status: number) => Response.json(body, {
  status, headers: { 'Cache-Control': 'no-store' },
});

export async function POST(request: Request) {
  // Next can reconstruct an internal listener hostname. Host is the public
  // request authority; never trust a caller-supplied forwarded hostname here.
  const publicUrl = new URL(request.url);
  const host = request.headers.get('host');
  if (host) publicUrl.host = host;
  if (request.headers.get('origin') !== publicUrl.origin) return reply({error_code:'forbidden'},403);
  const client = await createClient();
  const { data: { user }, error: authError } = await client.auth.getUser();
  if (authError || !user) return reply({error_code:'unauthenticated'},401);
  if (!request.headers.get('content-type')?.startsWith('application/json')) return reply({error_code:'invalid_pin'},400);

  const reader = request.body?.getReader();
  if (!reader) return reply({error_code:'invalid_pin'},400);
  let bytes = 0;
  const chunks: Uint8Array[] = [];
  for (;;) {
    const chunk = await reader.read();
    if (chunk.done) break;
    bytes += chunk.value.byteLength;
    if (bytes > 1024) { await reader.cancel(); return reply({error_code:'invalid_pin'},413); }
    chunks.push(chunk.value);
  }
  let pin: unknown;
  try {
    const body = JSON.parse(Buffer.concat(chunks).toString('utf8'));
    pin = body?.pin;
  } catch { return reply({error_code:'invalid_pin'},400); }
  if (typeof pin !== 'string' || !/^\d{4}$/.test(pin)) return reply({error_code:'invalid_pin'},400);

  try {
    // The browser cannot invoke this RPC, choose its identity, or forward
    // PostgREST filters/Prefer headers that roll back the attempt transaction.
    const { data, error } = await createAdminClient().rpc('join_gig', {p_pin:pin, p_user_id:user.id});
    if (error || !data?.[0]) return reply({error_code:'unavailable'},503);
    const result = data[0];
    return reply(result, result.error_code==='rate_limited' ? 429 : result.error_code ? 400 : 200);
  } catch { return reply({error_code:'unavailable'},503); }
}

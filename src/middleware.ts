import { API_VERSION, unsupportedApiVersion, unsupportedApiVersionResponse } from '@/lib/version';
import { NextResponse } from 'next/server';
import { updateSession } from '@/lib/supabase/middleware';
import type { NextRequest } from 'next/server';
import { logEvent } from '@/lib/observability/logger';

export async function middleware(request: NextRequest) {
  const startedAt = performance.now();
  const isApi = request.nextUrl.pathname.startsWith('/api/');
  const isAdmission = ['/api/gigs/join', '/api/v1/gigs/join'].includes(request.nextUrl.pathname);
  if (isApi && unsupportedApiVersion(request)) {
    try {
      logEvent('warn', 'http.request.completed', {
        requestId: crypto.randomUUID(), status: 400, outcome: 'unsupported_version',
        ...(isAdmission ? { route: 'gigs.join' } : {}),
        ...(['GET', 'POST'].includes(request.method) ? { method: request.method } : {}),
        durationMs: Math.min(300000, Math.max(0, performance.now() - startedAt)),
      });
    } catch { /* Logging must not change the version rejection. */ }
    return unsupportedApiVersionResponse();
  }
  // Admission handlers already verify users and refresh cookies. Page-session
  // redirects here would replace JSON 401/403 outcomes with login redirects.
  const response = request.nextUrl.pathname === '/api/version' || isAdmission
    ? NextResponse.next()
    : await updateSession(request);
  if (isApi) response.headers.set('X-Manch-API-Version', String(API_VERSION));
  return response;
}

export const config = {
  matcher: [
    '/api/:path*',
    '/((?!_next/static|_next/image|favicon.ico|manifest.json|sw.js|workbox-.*\\.js|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)',
  ],
};

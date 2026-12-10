import { API_VERSION, getBuildInfo, unsupportedApiVersion, unsupportedApiVersionResponse } from '@/lib/version';

export function GET(request: Request) {
  if (unsupportedApiVersion(request)) return unsupportedApiVersionResponse();
  return Response.json(getBuildInfo(), {
    headers: { 'Cache-Control': 'no-store', 'X-Manch-API-Version': String(API_VERSION) },
  });
}

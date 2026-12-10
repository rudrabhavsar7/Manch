import { version } from '../../package.json';

export const API_VERSION = 1;
export const SYNC_PROTOCOL_VERSION = 1;

/** Only build-time, explicitly public metadata belongs in this module. */
export function getBuildInfo() {
  return {
    appVersion: version,
    apiVersion: API_VERSION,
    syncProtocolVersion: SYNC_PROTOCOL_VERSION,
    commit: process.env.NEXT_PUBLIC_MANCH_COMMIT || 'unknown',
    sourceDirty: process.env.NEXT_PUBLIC_MANCH_SOURCE_DIRTY !== 'false',
    environment: process.env.NEXT_PUBLIC_MANCH_ENVIRONMENT || 'development',
  };
}

export function unsupportedApiVersion(request: Request): boolean {
  const requested = request.headers.get('X-Manch-API-Version');
  return requested !== null && requested !== String(API_VERSION);
}

export function unsupportedApiVersionResponse(): Response {
  return Response.json({ error_code: 'unsupported_api_version', supportedVersions: [API_VERSION] }, {
    status: 400,
    headers: { 'X-Manch-API-Version': String(API_VERSION), 'Cache-Control': 'no-store' },
  });
}

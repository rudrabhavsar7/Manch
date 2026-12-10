// Shared by application logging and the local Node collector. Never accept free text.
const levels = ['info', 'warn', 'error'];
const events = ['app.started', 'http.request.completed', 'sync.transport.error', 'sync.message.rejected'];
const environments = ['development', 'staging', 'production', 'test', 'unknown'];
const semver = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-(?:0|[1-9]\d*|\d*[a-zA-Z-][0-9a-zA-Z-]*)(?:\.(?:0|[1-9]\d*|\d*[a-zA-Z-][0-9a-zA-Z-]*))*)?(?:\+[0-9a-zA-Z-]+(?:\.[0-9a-zA-Z-]+)*)?$/;
const member = values => value => typeof value === 'string' && values.includes(value);
const boundedNumber = (min, max, integer = false) => value => typeof value === 'number'
  && Number.isFinite(value) && value >= min && value <= max && (!integer || Number.isInteger(value));
const contextRules = {
  requestId: value => typeof value === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value),
  route: member(['gigs.join', 'app.version']),
  method: member(['GET', 'POST']),
  status: boundedNumber(100, 599, true),
  durationMs: boundedNumber(0, 300000),
  outcome: member(['success', 'invalid_request', 'unauthorized', 'forbidden', 'not_found', 'conflict',
    'rate_limited', 'unsupported_version', 'unavailable', 'internal_error']),
  transport: member(['supabase', 'webrtc']),
  code: member(['transport_error', 'unsupported_protocol', 'invalid_message', 'connection_limit',
    'event_limit', 'network_reset', 'timeout', 'unknown']),
};
const baseKeys = ['schemaVersion', 'time', 'level', 'event', 'service', 'appVersion',
  'apiVersion', 'syncProtocolVersion', 'commit', 'sourceDirty', 'environment'];

/** @param {unknown} fields */
export function safeContext(fields) {
  const safe = {};
  if (!fields || typeof fields !== 'object') return safe;
  for (const [key, valid] of Object.entries(contextRules)) {
    const value = fields[key];
    if (valid(value)) safe[key] = value;
  }
  return safe;
}

export function validBuildInfo(build) {
  return build && typeof build.appVersion === 'string' && build.appVersion.length <= 128 && semver.test(build.appVersion)
    && boundedNumber(1, 9999, true)(build.apiVersion) && boundedNumber(1, 9999, true)(build.syncProtocolVersion)
    && typeof build.commit === 'string' && /^(?:[0-9a-f]{40}|[0-9a-f]{64}|unknown)$/i.test(build.commit)
    && typeof build.sourceDirty === 'boolean' && environments.includes(build.environment);
}

/** @param {unknown} [fields] */
export function createRecord(level, event, build, fields = {}) {
  if (!levels.includes(level) || !events.includes(event) || !validBuildInfo(build)) return null;
  // Explicit projection prevents a metadata provider from introducing extra fields.
  return { schemaVersion: 1, time: new Date().toISOString(), level, event, service: 'manch',
    appVersion: build.appVersion, apiVersion: build.apiVersion, syncProtocolVersion: build.syncProtocolVersion,
    commit: build.commit, sourceDirty: build.sourceDirty, environment: build.environment, ...safeContext(fields) };
}

export function isLogRecord(record) {
  try {
    if (!record || typeof record !== 'object' || Array.isArray(record)) return false;
    if (record.schemaVersion !== 1 || record.service !== 'manch' || !levels.includes(record.level)
      || !events.includes(record.event) || !validBuildInfo(record)) return false;
    if (typeof record.time !== 'string' || record.time.length !== 24
      || new Date(record.time).toISOString() !== record.time) return false;
    return baseKeys.every(key => Object.hasOwn(record, key))
      && Object.keys(record).every(key => baseKeys.includes(key)
        || (Object.hasOwn(contextRules, key) && contextRules[key](record[key])));
  } catch { return false; }
}

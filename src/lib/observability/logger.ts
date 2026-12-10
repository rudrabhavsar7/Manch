import { getBuildInfo } from '@/lib/version';
import { createRecord } from './schema.mjs';

export type LogLevel = 'info' | 'warn' | 'error';
export type LogEvent = 'app.started' | 'http.request.completed' | 'sync.transport.error' | 'sync.message.rejected';

interface LoggerOptions {
  write?: (line: string) => void | Promise<void>;
  getBuildInfo?: () => ReturnType<typeof getBuildInfo>;
}

/** Logging is best effort. Failed serialization or output must not interrupt application work. */
export function createLogger(options: LoggerOptions = {}) {
  const writer = options.write ?? ((line: string) => { console.info(line.trimEnd()); });
  const buildInfo = options.getBuildInfo ?? getBuildInfo;
  return (level: LogLevel, event: LogEvent, fields: unknown = {}): void => {
    try {
      const record = createRecord(level, event, buildInfo(), fields);
      if (record) {
        const result = writer(`${JSON.stringify(record)}\n`);
        if (result) void Promise.resolve(result).catch(() => {});
      }
    } catch {
      // Deliberately avoid fallback output, which could expose raw error details.
    }
  };
}

export const logEvent = createLogger();

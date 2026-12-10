import { describe, expect, it } from 'vitest';
import { parseSyncMessage, parseSignalMessage } from '@/lib/sync/message-validation';

describe('protocol version compatibility', () => {
  const message = { type: 'PING', from: 'member', timestamp: 1 };
  it('accepts legacy and explicit v1 sync messages', () => {
    expect(parseSyncMessage(message)).toEqual(message);
    expect(parseSyncMessage({ ...message, protocolVersion: 1 })?.protocolVersion).toBe(1);
  });
  it.each([2, 0, -1, '1', null])('rejects unsupported sync version %s', protocolVersion => {
    expect(parseSyncMessage({ ...message, protocolVersion })).toBeNull();
  });
  it('accepts legacy and v1 signaling, rejects unsupported signaling', () => {
    expect(parseSignalMessage({ type: 'JOIN', from: 'member' })).not.toBeNull();
    expect(parseSignalMessage({ type: 'JOIN', from: 'member', protocolVersion: 1 })).toMatchObject({ protocolVersion: 1 });
    expect(parseSignalMessage({ type: 'JOIN', from: 'member', protocolVersion: 2 })).toBeNull();
  });
});

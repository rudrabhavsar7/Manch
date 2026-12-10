import { describe, it, expect, vi, beforeEach } from 'vitest';
import { WebRTCSignaling } from '../../src/lib/sync/signaling';
import { createClient } from '../../src/lib/supabase/client';

vi.mock('../../src/lib/supabase/client', () => ({
  createClient: vi.fn(),
}));

describe('WebRTCSignaling', () => {
  let mockChannel: any;
  let mockSupabase: any;

  beforeEach(() => {
    mockChannel = {
      on: vi.fn().mockReturnThis(),
      subscribe: vi.fn((callback) => {
        callback('SUBSCRIBED');
      }),
      unsubscribe: vi.fn(),
      send: vi.fn(),
    };
    mockSupabase = {
      channel: vi.fn().mockReturnValue(mockChannel),
    };
    (createClient as any).mockReturnValue(mockSupabase);
  });

  it('connects to supabase channel', async () => {
    const signaling = new WebRTCSignaling();
    await signaling.connect('gig-1', 'user-1');
    expect(mockSupabase.channel).toHaveBeenCalledWith('gig-signaling-gig-1', {
      config: { private: true, broadcast: { ack: true } },
    });
    expect(mockChannel.subscribe).toHaveBeenCalled();
  });

  it('receives messages meant for it', async () => {
    const signaling = new WebRTCSignaling();
    const handler = vi.fn();
    signaling.onSignal(handler);
    
    await signaling.connect('gig-1', 'user-1');
    
    const onCallback = mockChannel.on.mock.calls[0][2];
    onCallback({ payload: { type: 'OFFER', to: 'user-1', from: 'user-2', sdp: { type: 'offer', sdp: 'valid-sdp' } } });
    
    expect(handler).toHaveBeenCalled();
  });

  it('ignores messages meant for others', async () => {
    const signaling = new WebRTCSignaling();
    const handler = vi.fn();
    signaling.onSignal(handler);
    
    await signaling.connect('gig-1', 'user-1');
    
    const onCallback = mockChannel.on.mock.calls[0][2];
    onCallback({ payload: { type: 'OFFER', to: 'user-3', from: 'user-2' } });
    
    expect(handler).not.toHaveBeenCalled();
  });

  it('drops malformed signaling before creating peer connections', async () => {
    const signaling = new WebRTCSignaling();
    const handler = vi.fn();
    signaling.onSignal(handler);
    await signaling.connect('gig-1', 'user-1');
    mockChannel.on.mock.calls[0][2]({ payload: { type: 'OFFER', to: 'user-1', from: 'user-2' } });
    expect(handler).not.toHaveBeenCalled();
  });

  it('stamps outgoing signaling and rejects unknown incoming versions', async () => {
    mockChannel.send.mockResolvedValue('ok');
    const signaling = new WebRTCSignaling(); const received = vi.fn(); signaling.onSignal(received);
    await signaling.connect('gig-1', 'user-1');
    signaling.send({ type: 'JOIN', from: 'user-1' });
    expect(mockChannel.send).toHaveBeenCalledWith({ type: 'broadcast', event: 'signal', payload: { type: 'JOIN', from: 'user-1', protocolVersion: 1 } });
    mockChannel.on.mock.calls[0][2]({ payload: { type: 'JOIN', from: 'user-2', protocolVersion: 2 } });
    expect(received).not.toHaveBeenCalled();
  });

  it('disconnects', async () => {
    const signaling = new WebRTCSignaling();
    await signaling.connect('gig-1', 'user-1');
    signaling.disconnect();
    expect(mockChannel.unsubscribe).toHaveBeenCalled();
  });
});

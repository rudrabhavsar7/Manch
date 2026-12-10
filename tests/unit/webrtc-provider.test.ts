import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { WebRTCProvider } from '../../src/lib/sync/webrtc-provider';

vi.mock('../../src/lib/sync/signaling', () => {
  return {
    WebRTCSignaling: class {
      connect = vi.fn().mockResolvedValue(undefined);
      disconnect = vi.fn();
      send = vi.fn();
      onSignal = vi.fn();
    }
  };
});

describe('WebRTCProvider', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    (global as any).RTCPeerConnection = class {
      createDataChannel = vi.fn().mockReturnValue({
        onopen: null,
        onclose: null,
        onmessage: null,
        send: vi.fn(),
        readyState: 'open',
      });
      setLocalDescription = vi.fn().mockResolvedValue(undefined);
      setRemoteDescription = vi.fn().mockResolvedValue(undefined);
      createOffer = vi.fn().mockResolvedValue({ type: 'offer', sdp: '' });
      createAnswer = vi.fn().mockResolvedValue({ type: 'answer', sdp: '' });
      addIceCandidate = vi.fn().mockResolvedValue(undefined);
      close = vi.fn();
      ondatachannel = null;
      onicecandidate = null;
      onconnectionstatechange = null;
    };
    (global as any).RTCSessionDescription = class {
      type: string;
      sdp: string;
      constructor(init: RTCSessionDescriptionInit) {
        this.type = init.type;
        this.sdp = init.sdp || '';
      }
    };
  });

  afterEach(() => { vi.clearAllTimers(); vi.useRealTimers(); });

  it('versions native heartbeat requests and replies without accepting future versions', async () => {
    const provider = new WebRTCProvider(); provider.onMessage(vi.fn());
    const connecting = provider.connect('gig-1', 'host-1', true);
    const signal = (provider as any).signaling.onSignal.mock.calls[0][0];
    await signal({ type: 'JOIN', from: 'client-1' });
    const channel = (provider as any).channels.get('client-1'); channel.onopen(); await connecting;
    vi.advanceTimersByTime(5000);
    expect(JSON.parse(channel.send.mock.calls.at(-1)[0])).toMatchObject({ type: 'PING', protocolVersion: 1 });
    channel.send.mockClear();
    channel.onmessage({ data: JSON.stringify({ type: 'PING', from: 'client-1', timestamp: 1, protocolVersion: 2 }) });
    expect(channel.send).not.toHaveBeenCalled();
    channel.onmessage({ data: JSON.stringify({ type: 'PING', from: 'client-1', timestamp: 1 }) });
    expect(JSON.parse(channel.send.mock.calls.at(-1)[0])).toMatchObject({ type: 'PONG', protocolVersion: 1 });
    provider.disconnect();
  });

  it('does not report connected before a host data channel opens', async () => {
    const provider = new WebRTCProvider();
    const status = vi.fn();
    provider.onStatusChange(status);
    let settled = false;
    const connecting = provider.connect('gig-1', 'host-1', true);
    connecting.then(() => { settled = true; });
    await Promise.resolve();
    await Promise.resolve();
    expect(provider.status).toBe('connecting');
    expect(status).not.toHaveBeenCalledWith('connected');
    expect(settled).toBe(false);
    const signal = (provider as any).signaling.onSignal.mock.calls[0][0];
    await signal({ type: 'JOIN', from: 'client-1' });
    (provider as any).channels.get('client-1').onopen();
    await connecting;
    provider.disconnect();
  });

  it('removes host connected status when its final channel closes', async () => {
    const provider = new WebRTCProvider();
    const connecting = provider.connect('gig-1', 'host-1', true);
    const signal = (provider as any).signaling.onSignal.mock.calls[0][0];
    await signal({ type: 'JOIN', from: 'client-1' });
    const channel = (provider as any).channels.get('client-1');
    channel.onopen();
    await connecting;
    channel.readyState = 'closed';
    channel.onclose();
    expect(provider.status).toBe('reconnecting');
    expect(vi.getTimerCount()).toBe(0);
    provider.disconnect();
  });

  it('bounds host connection attempts when no peer channel opens', async () => {
    const provider = new WebRTCProvider();
    const connecting = provider.connect('gig-1', 'host-1', true);
    let failure: unknown;
    connecting.catch(error => { failure = error; });
    await vi.advanceTimersByTimeAsync(7000);
    expect(failure).toEqual(new Error('WebRTC connection timeout'));
    expect(provider.status).toBe('disconnected');
    provider.disconnect();
  });

  it('cancels a pending connection and clears its timeout on disconnect', async () => {
    const provider = new WebRTCProvider();
    const connecting = provider.connect('gig-1', 'client-1', false);
    let failure: unknown;
    connecting.catch(error => { failure = error; });
    provider.disconnect();
    await vi.advanceTimersByTimeAsync(0);
    expect(failure).toEqual(new Error('WebRTC disconnected'));
    expect(vi.getTimerCount()).toBe(0);
  });

  it('does not send a late JOIN after signaling completes for a disconnected session', async () => {
    const provider = new WebRTCProvider();
    const signaling = (provider as any).signaling;
    let finishSignaling!: () => void;
    signaling.connect.mockImplementation(() => new Promise<void>(resolve => { finishSignaling = resolve; }));
    const connecting = provider.connect('gig-1', 'client-1', false);
    connecting.catch(() => {});
    provider.disconnect();
    finishSignaling();
    await vi.advanceTimersByTimeAsync(0);
    expect(signaling.send).not.toHaveBeenCalled();
    expect(provider.status).toBe('disconnected');
  });

  it('continues sending to healthy LAN peers when another channel send throws', async () => {
    const provider = new WebRTCProvider();
    const connecting = provider.connect('gig-1', 'host-1', true);
    const signal = (provider as any).signaling.onSignal.mock.calls[0][0];
    await signal({ type: 'JOIN', from: 'client-1' });
    await signal({ type: 'JOIN', from: 'client-2' });
    const first = (provider as any).channels.get('client-1');
    const second = (provider as any).channels.get('client-2');
    first.onopen();
    await connecting;
    first.send.mockImplementation(() => { throw new Error('channel closed'); });
    const warning = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const message = { type: 'SONG_CHANGE' as const, songId: 'song-1', timestamp: 123, messageId: 'event-1' };
    expect(() => provider.send(message)).not.toThrow();
    expect(second.send).toHaveBeenCalledWith(JSON.stringify(message));
    warning.mockRestore();
    provider.disconnect();
  });

  it('rejects authority events received by the host from an untrusted LAN peer', async () => {
    const warning = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const provider = new WebRTCProvider();
    const connecting = provider.connect('gig-1', 'host-1', true);
    const signal = (provider as any).signaling.onSignal.mock.calls[0][0];
    await signal({ type: 'JOIN', from: 'client-1' });
    await signal({ type: 'JOIN', from: 'client-2' });
    const first = (provider as any).channels.get('client-1');
    const second = (provider as any).channels.get('client-2');
    first.onopen();
    await connecting;
    const handler = vi.fn();
    provider.onMessage(handler);
    const message = { type: 'SONG_CHANGE', songId: 'song-1', timestamp: 123, messageId: 'event-1' };
    first.onmessage({ data: JSON.stringify(message) });
    expect(second.send).not.toHaveBeenCalledWith(JSON.stringify(message));
    expect(handler).not.toHaveBeenCalled();
    expect(warning).toHaveBeenCalledWith('Ignored authority event from a non-host WebRTC peer');
    warning.mockRestore();
    provider.disconnect();
  });

  it('rejects authority received by a musician from any unauthenticated peer channel', async () => {
    const provider = new WebRTCProvider();
    const connecting = provider.connect('gig-1', 'client-1', false);
    const signal = (provider as any).signaling.onSignal.mock.calls[0][0];
    await signal({ type: 'OFFER', from: 'attacker', to: 'client-1', sdp: {} });
    const channel = { readyState: 'open', send: vi.fn(), onopen: null as any, onmessage: null as any };
    (provider as any).peers.get('attacker').ondatachannel({ channel });
    channel.onopen();
    await connecting;
    const handler = vi.fn();
    provider.onMessage(handler);
    channel.onmessage({ data: JSON.stringify({ type: 'SONG_CHANGE', songId: 'forged', timestamp: 123 }) });
    expect(handler).not.toHaveBeenCalled();
    provider.disconnect();
  });

  it('connects as host', async () => {
    const provider = new WebRTCProvider();
    const statusHandler = vi.fn();
    provider.onStatusChange(statusHandler);
    
    const connectPromise = provider.connect('gig-1', 'host-1', true);
    
    // Trigger onopen manually
    // The problem is we need to simulate a signal to create a channel
    const signalHandler = (provider as any).signaling.onSignal.mock.calls[0][0];
    await signalHandler({ type: 'JOIN', from: 'client-1' });
    
    const channel = (provider as any).channels.get('client-1');
    channel.onopen();
    
    await connectPromise;
    expect(statusHandler).toHaveBeenCalledWith('connected');
  });

  it('connects as client and sends JOIN', async () => {
    const provider = new WebRTCProvider();
    const statusHandler = vi.fn();
    provider.onStatusChange(statusHandler);
    
    const connectPromise = provider.connect('gig-1', 'client-1', false);
    
    const signalHandler = (provider as any).signaling.onSignal.mock.calls[0][0];
    await signalHandler({ type: 'OFFER', from: 'host-1', to: 'client-1', sdp: {} });
    
    const pc = (provider as any).peers.get('host-1');
    pc.ondatachannel({
      channel: {
        onopen: null,
        onclose: null,
        onmessage: null,
        send: vi.fn(),
        readyState: 'open',
      }
    });
    
    const channel = (provider as any).channels.get('host-1');
    if (channel && channel.onopen) {
      channel.onopen();
    }
    
    await connectPromise;
    expect(statusHandler).toHaveBeenCalledWith('connected');
  });
});

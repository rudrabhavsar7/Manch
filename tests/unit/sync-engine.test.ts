import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { SyncEngine } from '../../src/lib/sync/sync-engine';
import { ConnectionStatus, SyncMessage, TransportProvider } from '../../src/lib/sync/message-types';

class TestTransport implements TransportProvider {
  status: ConnectionStatus = 'disconnected';
  private messageHandler?: (message: SyncMessage) => void;
  private statusHandler?: (status: ConnectionStatus) => void;
  constructor(public type: 'webrtc' | 'supabase') {}
  connect = vi.fn(async () => { this.transition('connected'); });
  disconnect = vi.fn(() => { this.transition('disconnected'); });
  send = vi.fn<(message: SyncMessage) => void>();
  onMessage(handler: (message: SyncMessage) => void) { this.messageHandler = handler; }
  onStatusChange(handler: (status: ConnectionStatus) => void) { this.statusHandler = handler; }
  receive(message: SyncMessage) { this.messageHandler?.(message); }
  transition(status: ConnectionStatus) {
    this.status = status;
    this.statusHandler?.(status);
  }
}

describe('SyncEngine', () => {
  let webrtc: TestTransport;
  let supabase: TestTransport;
  let engine: SyncEngine;

  beforeEach(() => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    webrtc = new TestTransport('webrtc');
    supabase = new TestTransport('supabase');
    engine = new SyncEngine(webrtc, supabase);
  });
  afterEach(() => vi.restoreAllMocks());

  it('drops future versions before deduplication but accepts legacy v1', async () => {
    const received = vi.fn(); engine.onMessage(received);
    await engine.connect('gig-1', 'user-1', true);
    const legacy: SyncMessage = { type: 'PING', from: 'other', timestamp: 1, messageId: 'same-id' };
    supabase.receive({ ...legacy, protocolVersion: 2 });
    expect(received).not.toHaveBeenCalled();
    supabase.receive(legacy);
    expect(received).toHaveBeenCalledWith(legacy);
  });

  it('reports control disconnected while a LAN peer remains connected', async () => {
    const status = vi.fn();
    engine.onStatusChange(status);
    await engine.connect('gig-1', 'user-1', true);
    supabase.transition('disconnected');
    expect(webrtc.status).toBe('connected');
    expect(status).toHaveBeenLastCalledWith('disconnected', 'none');
    supabase.transition('connected');
    expect(status).toHaveBeenLastCalledWith('connected', 'supabase');
  });

  it('uses Supabase immediately while WebRTC is still connecting', async () => {
    let openWebRTC!: () => void;
    webrtc.connect.mockImplementation(() => new Promise<void>(resolve => {
      webrtc.transition('connecting');
      openWebRTC = () => { webrtc.transition('connected'); resolve(); };
    }));
    const connecting = engine.connect('gig-1', 'user-1', true);
    await Promise.resolve();
    expect(supabase.connect).toHaveBeenCalledWith('gig-1', 'user-1', true);
    await connecting;
    expect(engine.activeTransport).toBe(supabase);
    openWebRTC();
    await Promise.resolve();
    expect(engine.activeTransport).toBe(supabase);
  });

  it('keeps LAN available when Supabase fails', async () => {
    supabase.connect.mockRejectedValue(new Error('offline'));
    await engine.connect('gig-1', 'user-1', true);
    engine.send({ type: 'SONG_CHANGE', songId: 'song-1', timestamp: 123 });
    expect(engine.activeTransport).toBeNull();
    expect(webrtc.send).toHaveBeenCalledOnce();
    expect(supabase.send).not.toHaveBeenCalled();
  });

  it('uses Supabase when WebRTC fails', async () => {
    webrtc.connect.mockRejectedValue(new Error('timeout'));
    await engine.connect('gig-1', 'user-1', true);
    expect(engine.activeTransport).toBe(supabase);
  });

  it('rejects when neither transport connects without reporting connected', async () => {
    webrtc.connect.mockRejectedValue(new Error('timeout'));
    supabase.connect.mockRejectedValue(new Error('offline'));
    const status = vi.fn();
    engine.onStatusChange(status);
    await expect(engine.connect('gig-1', 'user-1', true)).rejects.toThrow();
    expect(engine.activeTransport).toBeNull();
    expect(status.mock.calls.some(([state]) => state === 'connected')).toBe(false);
  });

  it('reports authenticated cloud control availability even when LAN remains open', async () => {
    const status = vi.fn();
    engine.onStatusChange(status);
    await engine.connect('gig-1', 'user-1', true);
    expect(engine.activeTransport).toBe(supabase);
    supabase.transition('disconnected');
    expect(status).toHaveBeenLastCalledWith('disconnected', 'none');
    supabase.transition('connected');
    webrtc.transition('reconnecting');
    expect(engine.activeTransport).toBe(supabase);
    expect(status).toHaveBeenLastCalledWith('connected', 'supabase');
    webrtc.transition('disconnected');
    supabase.transition('disconnected');
    expect(engine.activeTransport).toBeNull();
    expect(status).toHaveBeenLastCalledWith('disconnected', 'none');
  });

  it('sends each event on both connected transports with one shared identity', async () => {
    await engine.connect('gig-1', 'user-1', true);
    const message: SyncMessage = { type: 'SONG_CHANGE', songId: 'song-1', timestamp: 123 };
    engine.send(message);
    expect(webrtc.send).toHaveBeenCalledOnce();
    expect(supabase.send).toHaveBeenCalledOnce();
    const wireMessage = webrtc.send.mock.calls[0][0];
    expect(wireMessage.protocolVersion).toBe(1);
    expect(wireMessage).toEqual({
      ...message,
      protocolVersion: 1,
      messageId: expect.any(String),
      senderId: 'user-1',
      senderSessionId: expect.any(String),
      sequence: 1,
    });
    expect(supabase.send).toHaveBeenCalledWith(wireMessage);
    expect(message).not.toHaveProperty('messageId');
    engine.send(message);
    expect(webrtc.send.mock.calls[1][0]).not.toEqual(wireMessage);
  });

  it('queues only the latest authoritative state until Supabase connects', async () => {
    let connectSupabase!: () => void;
    supabase.connect.mockImplementation(() => new Promise<void>(resolve => {
      supabase.transition('connecting');
      connectSupabase = () => {
        supabase.transition('connected');
        resolve();
      };
    }));

    await engine.connect('gig-1', 'user-1', true);
    engine.send({ type: 'SONG_CHANGE', songId: 'song-1', timestamp: 100 });
    engine.send({ type: 'SONG_CHANGE', songId: 'song-2', timestamp: 200 });
    expect(supabase.send).not.toHaveBeenCalled();

    connectSupabase();
    await Promise.resolve();

    expect(supabase.send).toHaveBeenCalledOnce();
    expect(supabase.send).toHaveBeenCalledWith(expect.objectContaining({
      type: 'SONG_CHANGE',
      songId: 'song-2',
      timestamp: 200,
    }));
  });

  it('requeues a message when Supabase acknowledgement fails', async () => {
    vi.useFakeTimers();
    supabase.send.mockRejectedValueOnce(new Error('timed out'));
    await engine.connect('gig-1', 'user-1', true);

    engine.send({ type: 'SONG_CHANGE', songId: 'song-1', timestamp: 100 });
    await Promise.resolve();
    await vi.advanceTimersByTimeAsync(250);

    expect(supabase.send).toHaveBeenCalledTimes(2);
    expect(supabase.send.mock.calls[1][0]).toEqual(supabase.send.mock.calls[0][0]);
    vi.useRealTimers();
  });

  it('does not replay an old gig publish failure into a new connection', async () => {
    vi.useFakeTimers();
    try {
      let reject!: (error:Error)=>void;
      supabase.send.mockImplementationOnce(()=>new Promise<void>((_,fail)=>{reject=fail;}));
      await engine.connect('old-gig','user-1',true);
      engine.send({type:'SONG_CHANGE',songId:'old-song',timestamp:100});
      engine.disconnect();
      await engine.connect('new-gig','user-1',true);
      reject(new Error('late failure'));
      await vi.advanceTimersByTimeAsync(1000);
      expect(supabase.send).toHaveBeenCalledTimes(1);
    } finally { vi.useRealTimers(); }
  });

  it('keeps the newest queued state when acknowledgements fail out of order', async () => {
    vi.useFakeTimers();
    await engine.connect('gig-1', 'user-1', true);
    supabase.send.mockRejectedValueOnce(new Error('new failed'))
      .mockRejectedValueOnce(new Error('old failed'));

    engine.send({ type: 'SONG_CHANGE', songId: 'new', timestamp: 200 });
    engine.send({ type: 'SONG_CHANGE', songId: 'old', timestamp: 100 });
    await Promise.resolve();
    await vi.advanceTimersByTimeAsync(250);

    expect(supabase.send.mock.calls.at(-1)?.[0]).toEqual(expect.objectContaining({
      songId: 'new',
      timestamp: 200,
    }));
    vi.useRealTimers();
  });

  it('still sends the baseline when WebRTC send throws', async () => {
    await engine.connect('gig-1', 'user-1', true);
    webrtc.send.mockImplementation(() => { throw new Error('channel closed'); });
    expect(() => engine.send({ type: 'GIG_STATUS', status: 'paused', timestamp: 123 })).not.toThrow();
    expect(supabase.send).toHaveBeenCalledOnce();
  });

  it('keeps non-host authority events off unauthenticated WebRTC peers', async () => {
    await engine.connect('gig-1', 'user-2', false);
    engine.send({ type: 'SONG_CHANGE', songId: 'song-1', timestamp: 123 });

    expect(webrtc.send).not.toHaveBeenCalled();
    expect(supabase.send).toHaveBeenCalledOnce();
  });

  it.each(['webrtc', 'supabase'] as const)('dispatches dual delivery once when %s arrives first', async first => {
    await engine.connect('gig-1', 'user-1', true);
    const handler = vi.fn();
    engine.onMessage(handler);
    const message = { type: 'SONG_CHANGE' as const, songId: 'song-1', timestamp: 123, messageId: 'event-1' };
    const firstTransport = first === 'webrtc' ? webrtc : supabase;
    const secondTransport = first === 'webrtc' ? supabase : webrtc;
    firstTransport.receive(message);
    secondTransport.receive(JSON.parse(JSON.stringify(message)));
    expect(handler).toHaveBeenCalledExactlyOnceWith(message);
  });

  it('dispatches distinct identities even when payloads and timestamps match', async () => {
    await engine.connect('gig-1', 'user-1', true);
    const handler = vi.fn();
    engine.onMessage(handler);
    webrtc.receive({ type: 'GIG_STATUS', status: 'paused', timestamp: 123, messageId: 'event-1' });
    supabase.receive({ type: 'GIG_STATUS', status: 'paused', timestamp: 123, messageId: 'event-2' });
    expect(handler).toHaveBeenCalledTimes(2);
  });

  it('suppresses relayed echoes of locally sent events', async () => {
    await engine.connect('gig-1', 'user-1', true);
    const handler = vi.fn();
    engine.onMessage(handler);
    engine.send({ type: 'GIG_STATUS', status: 'paused', timestamp: 123 });
    supabase.receive(webrtc.send.mock.calls[0][0]);
    expect(handler).not.toHaveBeenCalled();
  });

  it('bounds remembered identities while keeping recent duplicates suppressed', async () => {
    await engine.connect('gig-1', 'user-1', true);
    const handler = vi.fn();
    engine.onMessage(handler);
    for (let index = 0; index < 1100; index++) {
      webrtc.receive({ type: 'GIG_STATUS', status: 'paused', timestamp: 123, messageId: `event-${index}` });
    }
    supabase.receive({ type: 'GIG_STATUS', status: 'paused', timestamp: 123, messageId: 'event-1099' });
    expect(handler).toHaveBeenCalledTimes(1100);
    supabase.receive({ type: 'GIG_STATUS', status: 'paused', timestamp: 123, messageId: 'event-0' });
    expect(handler).toHaveBeenCalledTimes(1101);
  });

  it('accepts legacy messages without identities', async () => {
    await engine.connect('gig-1', 'user-1', true);
    const handler = vi.fn();
    engine.onMessage(handler);
    supabase.receive({ type: 'SONG_CHANGE', songId: 'song-1', timestamp: 123 });
    expect(handler).toHaveBeenCalledOnce();
  });

  it('ignores late status and message callbacks after disconnect', async () => {
    await engine.connect('gig-1', 'user-1', true);
    const handler = vi.fn();
    const status = vi.fn();
    engine.onMessage(handler);
    engine.onStatusChange(status);
    engine.disconnect();
    webrtc.transition('connected');
    webrtc.receive({ type: 'GIG_STATUS', status: 'paused', timestamp: 123 });
    engine.send({ type: 'GIG_STATUS', status: 'paused', timestamp: 123 });
    expect(engine.activeTransport).toBeNull();
    expect(status).toHaveBeenLastCalledWith('disconnected', 'none');
    expect(handler).not.toHaveBeenCalled();
    expect(webrtc.send).not.toHaveBeenCalled();
  });
});

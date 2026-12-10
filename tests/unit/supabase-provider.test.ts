import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { SupabaseRealtimeProvider } from '../../src/lib/sync/supabase-provider';
import { createClient } from '../../src/lib/supabase/client';

vi.mock('../../src/lib/supabase/client', () => ({
  createClient: vi.fn(),
}));

describe('SupabaseRealtimeProvider', () => {
  let mockChannel: any;
  let mockSupabase: any;

  beforeEach(() => {
    mockChannel = {
      on: vi.fn().mockReturnThis(),
      subscribe: vi.fn((callback) => {
        callback('SUBSCRIBED');
      }),
      unsubscribe: vi.fn(),
      send: vi.fn().mockResolvedValue('ok'),
    };
    mockSupabase = {
      channel: vi.fn().mockReturnValue(mockChannel),
      rpc: vi.fn().mockResolvedValue({error:null}),
    };
    (createClient as any).mockReturnValue(mockSupabase);
    vi.useFakeTimers();
  });

  afterEach(() => { vi.clearAllTimers(); vi.useRealTimers(); });

  it('connects to supabase sync channel', async () => {
    const provider = new SupabaseRealtimeProvider();
    await provider.connect('gig-1', 'user-1', true);
    
    expect(mockSupabase.channel).toHaveBeenCalledWith('gig-sync-gig-1', {
      config: { private: true, broadcast: { ack: true } },
    });
    expect(mockSupabase.channel).toHaveBeenCalledWith('gig-control-gig-1', {
      config: { private: true, broadcast: { ack: true } },
    });
  });

  it('routes authority events separately from member protocol messages', async () => {
    const makeChannel = () => ({
      on: vi.fn().mockReturnThis(),
      subscribe: vi.fn((callback) => callback('SUBSCRIBED')),
      unsubscribe: vi.fn(),
      send: vi.fn().mockResolvedValue('ok'),
    });
    const controlChannel = makeChannel();
    const memberChannel = makeChannel();
    mockSupabase.channel.mockImplementation((topic: string) =>
      topic.includes('control') ? controlChannel : memberChannel);
    const provider = new SupabaseRealtimeProvider();
    await provider.connect('gig-1', 'user-1', true);

    await provider.send({ type: 'SONG_CHANGE', songId: 'song-1', timestamp: 1 });
    await provider.send({ type: 'GIG_STATE_REQUEST', from: 'user-1', timestamp: 2 });

    expect(controlChannel.send).not.toHaveBeenCalled();
    expect(mockSupabase.rpc).toHaveBeenCalledWith('broadcast_gig_control', {p_gig_id:'gig-1',p_message:{type:'SONG_CHANGE',songId:'song-1',timestamp:1}});
    expect(memberChannel.send).toHaveBeenCalledOnce();
  });

  it('rejects timed-out subscriptions without leaving the transport connecting', async () => {
    mockChannel.subscribe.mockImplementation((callback: (status: string) => void) => callback('TIMED_OUT'));
    const provider = new SupabaseRealtimeProvider();
    const connecting = provider.connect('gig-1', 'user-1', true);
    let failure: unknown;
    connecting.catch(error => { failure = error; });
    await vi.advanceTimersByTimeAsync(0);
    expect(failure).toEqual(new Error('Supabase realtime error: TIMED_OUT'));
    expect(provider.status).toBe('disconnected');
    expect(vi.getTimerCount()).toBe(0);
  });

  it('ignores stale subscription callbacks after disconnect', async () => {
    const provider = new SupabaseRealtimeProvider();
    await provider.connect('gig-1', 'user-1', true);
    const subscribed = mockChannel.subscribe.mock.calls[0][0];
    provider.disconnect();
    subscribed('SUBSCRIBED');
    expect(provider.status).toBe('disconnected');
    expect(vi.getTimerCount()).toBe(0);
  });

  it('restores connected status after both private channels recover', async () => {
    const provider = new SupabaseRealtimeProvider();
    await provider.connect('gig-1', 'user-1', true);
    const controlStatus = mockChannel.subscribe.mock.calls[0][0];

    controlStatus('CHANNEL_ERROR');
    expect(provider.status).toBe('disconnected');
    controlStatus('SUBSCRIBED');
    expect(provider.status).toBe('connected');
  });

  it('rejects authority-shaped payloads delivered on the member channel', async () => {
    const provider = new SupabaseRealtimeProvider();
    const handler = vi.fn();
    const warning = vi.spyOn(console, 'warn').mockImplementation(() => {});
    provider.onMessage(handler);
    await provider.connect('gig-1', 'user-1', false);

    const memberMessage = mockChannel.on.mock.calls[1][2];
    memberMessage({ payload: { type: 'SONG_CHANGE', songId: 'forged', timestamp: 999 } });

    expect(handler).not.toHaveBeenCalled();
    expect(warning).toHaveBeenCalledWith('Ignored authority event on Supabase member channel');
    warning.mockRestore();
  });

  it('preserves shared message identity on both send and receive', async () => {
    const provider = new SupabaseRealtimeProvider();
    const handler = vi.fn();
    provider.onMessage(handler);
    await provider.connect('gig-1', 'user-1', true);
    const message = { type: 'GIG_STATUS' as const, status: 'paused' as const, timestamp: 123, messageId: 'event-1' };
    provider.send(message);
    mockChannel.on.mock.calls[0][2]({ payload: message });
    expect(mockSupabase.rpc).toHaveBeenCalledWith('broadcast_gig_control', {p_gig_id:'gig-1', p_message:message});
    expect(handler).toHaveBeenCalledWith(message);
  });

  it.each(['client', 'subscription'])('reports disconnected when %s setup throws', async failurePoint => {
    if (failurePoint === 'client') {
      vi.mocked(createClient).mockImplementationOnce(() => { throw new Error('setup failed'); });
    } else {
      mockChannel.subscribe.mockImplementation(() => { throw new Error('setup failed'); });
    }
    const provider = new SupabaseRealtimeProvider();
    await expect(provider.connect('gig-1', 'user-1', true)).rejects.toThrow('setup failed');
    expect(provider.status).toBe('disconnected');
    expect(vi.getTimerCount()).toBe(0);
  });

  it.each(['error', 'timed out'])('rejects non-ok broadcast acknowledgements: %s', async status => {
    const provider = new SupabaseRealtimeProvider();
    await provider.connect('gig-1', 'user-1', true);
    mockChannel.send.mockResolvedValue(status);

    await expect(provider.send({ type: 'PING', from: 'user-1', timestamp: 123 }))
      .rejects.toThrow(`Supabase sync send failed: ${status}`);
    provider.disconnect();
  });

  it('sends messages', async () => {
    const provider = new SupabaseRealtimeProvider();
    await provider.connect('gig-1', 'user-1', true);
    
    provider.send({ type: 'SONG_CHANGE', songId: 'song-1', timestamp: 123 });
    
    expect(mockSupabase.rpc).toHaveBeenCalledWith('broadcast_gig_control', {p_gig_id:'gig-1',p_message:{type:'SONG_CHANGE',songId:'song-1',timestamp:123}});
  });

  it('coalesces delayed scroll RPCs while song changes publish immediately', async () => {
    let release!: (value: {error:null})=>void;
    const provider = new SupabaseRealtimeProvider();
    await provider.connect('gig-1','user-1',true);
    mockSupabase.rpc.mockImplementationOnce(()=>new Promise(resolve=>{release=resolve;}));
    const first=provider.send({type:'SCROLL_SYNC',position:1,percentage:.1,timestamp:1});
    const obsolete=provider.send({type:'SCROLL_SYNC',position:2,percentage:.2,timestamp:2});
    await provider.send({type:'SONG_CHANGE',songId:'next',timestamp:3});
    expect(mockSupabase.rpc.mock.calls.map((c:any[])=>c[1].p_message.type)).toEqual(['SCROLL_SYNC','SONG_CHANGE']);
    release({error:null});await Promise.all([first,obsolete]);
    expect(mockSupabase.rpc).toHaveBeenCalledTimes(2);
  });

  it.each([
    { type: 'SONG_CHANGE', songId: 'forged' },
    { type: 'SCROLL_SYNC', position: -1, percentage: 150, timestamp: 123 },
    { type: 'SETLIST_UPDATE', songIds: Array(2001).fill('song'), setlistId: 'setlist', timestamp: 123 },
  ])('rejects invalid control payload %j', async payload => {
    const provider = new SupabaseRealtimeProvider();
    const handler = vi.fn();
    provider.onMessage(handler);
    await provider.connect('gig-1', 'user-1', true);
    mockChannel.on.mock.calls[0][2]({ payload });
    expect(handler).not.toHaveBeenCalled();
    provider.disconnect();
  });

  it('handles incoming messages', async () => {
    const provider = new SupabaseRealtimeProvider();
    const handler = vi.fn();
    provider.onMessage(handler);
    
    await provider.connect('gig-1', 'user-1', true);
    
    const onCallback = mockChannel.on.mock.calls[0][2];
    onCallback({ payload: { type: 'SONG_CHANGE', songId: 'song-1', timestamp: 123 } });
    
    expect(handler).toHaveBeenCalledWith({ type: 'SONG_CHANGE', songId: 'song-1', timestamp: 123 });
  });

  it('preserves validated scroll chart context on receipt',async()=>{
    const provider=new SupabaseRealtimeProvider(),handler=vi.fn();provider.onMessage(handler);
    await provider.connect('gig-1','user-1',false);
    const message={type:'SCROLL_SYNC',songId:'chart-1',position:100,percentage:.2,timestamp:123};
    mockChannel.on.mock.calls[0][2]({payload:message});
    expect(handler).toHaveBeenCalledWith(message);
  });

  it('stays idle without broadcasting application heartbeats', async () => {
    const provider = new SupabaseRealtimeProvider();

    await provider.connect('gig-1', 'user-1', true);
    await vi.advanceTimersByTimeAsync(60_000);

    expect(mockChannel.send).not.toHaveBeenCalled();
  });

  it('does not answer legacy ping broadcasts with pong broadcasts', async () => {
    const provider = new SupabaseRealtimeProvider();
    const handler = vi.fn();
    provider.onMessage(handler);
    
    await provider.connect('gig-1', 'user-1', true);
    
    const onCallback = mockChannel.on.mock.calls[1][2];
    onCallback({ payload: { type: 'PING', from: 'user-2' } });

    expect(mockChannel.send).not.toHaveBeenCalled();
  });
});

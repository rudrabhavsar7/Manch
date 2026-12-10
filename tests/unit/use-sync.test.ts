import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, act, waitFor } from '@testing-library/react';
import { useSync } from '../../src/hooks/use-sync';
import { useGigStore } from '../../src/stores/gig-store';
import { useSyncStore } from '../../src/stores/sync-store';
import { useUIStore } from '../../src/stores/ui-store';

const { fetchSongsByIdsMock, cacheGigStateMock } = vi.hoisted(() => ({
  fetchSongsByIdsMock: vi.fn(),
  cacheGigStateMock: vi.fn().mockResolvedValue(undefined),
}));

vi.mock('../../src/lib/live/setlist-queue', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/live/setlist-queue')>();
  return { ...actual, fetchSongsByIds: fetchSongsByIdsMock };
});

vi.mock('../../src/lib/supabase/client', () => ({
  createClient: () => ({}),
}));

vi.mock('../../src/lib/offline/cache-manager', () => ({
  CacheManager: { cacheGigState: cacheGigStateMock },
}));

vi.mock('../../src/lib/sync/sync-engine', () => {
  return {
    SyncEngine: class {
      connect = vi.fn().mockResolvedValue(undefined);
      disconnect = vi.fn();
      send = vi.fn();
      onMessage = vi.fn((cb) => {
        // mock triggering message
        (global as any).triggerMessage = cb;
      });
      onStatusChange = vi.fn();
    }
  };
});

describe('useSync', () => {
  beforeEach(() => {
    useGigStore.setState(useGigStore.getInitialState());
    useSyncStore.setState(useSyncStore.getInitialState());
    useUIStore.setState(useUIStore.getInitialState());
  });

  it('connects to engine', async () => {
    const { result } = renderHook(() => useSync());
    await act(async () => {
      await result.current.connect('gig-1', 'user-1', false);
    });
    // Just a sanity check
    expect(result.current.send).toBeDefined();
  });

  it('updates store on message', async () => {
    const { result } = renderHook(() => useSync());
    await act(async () => {
      await result.current.connect('gig-1', 'user-1', false);
    });
    
    act(() => {
      if ((global as any).triggerMessage) {
        (global as any).triggerMessage({ type: 'SONG_CHANGE', songId: 'song-2', timestamp: 123 });
      }
    });

    expect(useGigStore.getState().activeSongId).toBe('song-2');
  });

  it('ignores an older song change arriving after a newer transport delivery', async () => {
    const { result } = renderHook(() => useSync());
    await act(async () => {
      await result.current.connect('gig-1', 'user-1', false);
    });

    act(() => {
      (global as any).triggerMessage({ type: 'SONG_CHANGE', songId: 'song-new', timestamp: 200 });
      (global as any).triggerMessage({ type: 'SONG_CHANGE', songId: 'song-old', timestamp: 100 });
    });

    expect(useGigStore.getState().activeSongId).toBe('song-new');
  });

  it.each([false,true])('ignores a delayed old-chart scroll after a song change, sequenced=%s',async sequenced=>{
    const {result}=renderHook(()=>useSync());
    await act(async()=>{await result.current.connect('gig-1','user-1',false);});
    const version=(sequence:number,timestamp:number)=>sequenced?{senderId:'host',senderSessionId:'session',sequence,timestamp}:{timestamp};
    act(()=>{
      (global as any).triggerMessage({type:'SONG_CHANGE',songId:'next',...version(3,100)});
      (global as any).triggerMessage({type:'SCROLL_SYNC',position:500,percentage:.5,...version(2,sequenced?200:50)});
    });
    expect(useGigStore.getState().scrollPosition).toBeNull();
    act(()=>{(global as any).triggerMessage({type:'SCROLL_SYNC',position:100,percentage:.1,...version(4,150)});});
    expect(useGigStore.getState().scrollPosition).toEqual({position:100,percentage:.1});
  });

  it('ignores an old-chart scroll from a different controller',async()=>{
    const {result}=renderHook(()=>useSync());
    await act(async()=>{await result.current.connect('gig-1','user-1',false);});
    act(()=>{
      (global as any).triggerMessage({type:'SONG_CHANGE',songId:'new-chart',timestamp:100,senderId:'coadmin',sequence:1});
      (global as any).triggerMessage({type:'SCROLL_SYNC',songId:'old-chart',position:500,percentage:.5,timestamp:10000,senderId:'host',sequence:20});
    });
    expect(useGigStore.getState().scrollPosition).toBeNull();
  });

  it('orders authority updates per sender sequence instead of cross-device clocks', async () => {
    const { result } = renderHook(() => useSync());
    await act(async () => {
      await result.current.connect('gig-1', 'user-1', false);
    });

    act(() => {
      (global as any).triggerMessage({
        type: 'SONG_CHANGE', songId: 'host-song', timestamp: 10_000,
        senderId: 'host', sequence: 1,
      });
      (global as any).triggerMessage({
        type: 'SONG_CHANGE', songId: 'coadmin-song', timestamp: 100,
        senderId: 'coadmin', sequence: 1,
      });
      (global as any).triggerMessage({
        type: 'SONG_CHANGE', songId: 'delayed-host-song', timestamp: 20_000,
        senderId: 'host', sequence: 0,
      });
    });

    expect(useGigStore.getState().activeSongId).toBe('coadmin-song');
  });

  it('accepts sequence restart from a new sender session after reconnect', async () => {
    const { result } = renderHook(() => useSync());
    await act(async () => {
      await result.current.connect('gig-1', 'user-1', false);
    });

    act(() => {
      (global as any).triggerMessage({
        type: 'SONG_CHANGE', songId: 'before-refresh', timestamp: 100,
        senderId: 'host', senderSessionId: 'session-1', sequence: 20,
      });
      (global as any).triggerMessage({
        type: 'SONG_CHANGE', songId: 'after-refresh', timestamp: 101,
        senderId: 'host', senderSessionId: 'session-2', sequence: 1,
      });
    });

    expect(useGigStore.getState().activeSongId).toBe('after-refresh');
  });

  it('applies a saved photo rotation received from the gig', async () => {
    useUIStore.getState().setPhotoContext('photo-1', 0);
    const { result } = renderHook(() => useSync());
    await act(async () => {
      await result.current.connect('gig-1', 'user-1', false);
    });

    act(() => {
      (global as any).triggerMessage({
        type: 'PHOTO_ROTATION_SAVED',
        photoId: 'photo-1',
        rotation: 270,
        timestamp: 123,
      });
    });

    expect(useUIStore.getState().photoRotation).toBe(270);
    expect(useUIStore.getState().savedPhotoRotations['photo-1']).toBe(270);
  });

  it('does not trust membership identities asserted by MEMBER_JOIN', async () => {
    const { result } = renderHook(() => useSync());
    await act(async () => {
      await result.current.connect('gig-1', 'user-1', false);
    });
    
    act(() => {
      if ((global as any).triggerMessage) {
        (global as any).triggerMessage({ type: 'MEMBER_JOIN', userId: 'user-2', role: 'musician', timestamp: 123 });
      }
    });

    expect(useGigStore.getState().members['user-2']).toBeUndefined();
  });

  describe('SETLIST_UPDATE', () => {
    beforeEach(() => {
      fetchSongsByIdsMock.mockReset();
      cacheGigStateMock.mockClear();
    });

    it('fetches new songs, applies setlist id and keeps current song', async () => {
      useGigStore.getState().setGig('gig-1', 'admin');
      useGigStore.getState().setSongIds(['a', 'b']);
      useGigStore.getState().setActiveSongId('b');
      fetchSongsByIdsMock.mockResolvedValue([{ id: 'b' }, { id: 'c' }]);

      const { result } = renderHook(() => useSync());
      await act(async () => {
        await result.current.connect('gig-1', 'user-1', false);
      });

      act(() => {
        (global as any).triggerMessage({
          type: 'SETLIST_UPDATE',
          songIds: ['b', 'c'],
          setlistId: 'sl-2',
          timestamp: 1,
        });
      });

      await waitFor(() => {
        const state = useGigStore.getState();
        expect(state.songIds).toEqual(['b', 'c']);
        expect(state.activeSetlistId).toBe('sl-2');
        expect(state.songs.map((s) => s.id)).toEqual(['b', 'c']);
        expect(state.activeSongId).toBe('b');
      });

      expect(fetchSongsByIdsMock).toHaveBeenCalledTimes(1);
      expect(cacheGigStateMock).toHaveBeenCalledWith('gig-1', 'sl-2', ['b', 'c']);
    });

    it('resets active song to first of new setlist when current is missing', async () => {
      useGigStore.getState().setGig('gig-1', 'admin');
      useGigStore.getState().setSongIds(['a']);
      useGigStore.getState().setActiveSongId('a');
      fetchSongsByIdsMock.mockResolvedValue([{ id: 'x' }]);

      const { result } = renderHook(() => useSync());
      await act(async () => {
        await result.current.connect('gig-1', 'user-1', false);
      });

      act(() => {
        (global as any).triggerMessage({
          type: 'SETLIST_UPDATE',
          songIds: ['x'],
          setlistId: 'sl-3',
          timestamp: 1,
        });
      });

      await waitFor(() => {
        expect(useGigStore.getState().activeSongId).toBe('x');
      });
    });

    it('does not let an older fetch overwrite a newer setlist update', async () => {
      useGigStore.getState().setGig('gig-1', 'admin');
      useGigStore.getState().setSongIds(['a']);
      let resolveOld!: (songs: any[]) => void;
      let resolveNew!: (songs: any[]) => void;
      fetchSongsByIdsMock
        .mockImplementationOnce(() => new Promise(resolve => { resolveOld = resolve; }))
        .mockImplementationOnce(() => new Promise(resolve => { resolveNew = resolve; }));

      const { result } = renderHook(() => useSync());
      await act(async () => {
        await result.current.connect('gig-1', 'user-1', false);
      });

      act(() => {
        (global as any).triggerMessage({
          type: 'SETLIST_UPDATE', songIds: ['old'], setlistId: 'sl-old', timestamp: 100,
        });
        (global as any).triggerMessage({
          type: 'SETLIST_UPDATE', songIds: ['new'], setlistId: 'sl-new', timestamp: 200,
        });
      });
      await act(async () => resolveNew([{ id: 'new' }]));
      await act(async () => resolveOld([{ id: 'old' }]));

      expect(useGigStore.getState().songIds).toEqual(['new']);
      expect(useGigStore.getState().activeSetlistId).toBe('sl-new');
    });
  });

  describe('GIG_STATE_RESPONSE song refetch', () => {
    beforeEach(() => {
      fetchSongsByIdsMock.mockReset();
      useGigStore.getState().setGig('gig-1', 'admin');
      useGigStore.getState().setSongIds(['a']);
      useGigStore.getState().setSongs([{ id: 'a' } as any]);
    });

    it('refetches songs when response songIds differ', async () => {
      fetchSongsByIdsMock.mockResolvedValue([{ id: 'x' }]);

      const { result } = renderHook(() => useSync());
      await act(async () => {
        await result.current.connect('gig-1', 'user-1', false);
      });

      act(() => {
        (global as any).triggerMessage({
          type: 'GIG_STATE_RESPONSE',
          activeSongId: 'x',
          songIds: ['x'],
          status: 'live',
          timestamp: 1,
        });
      });

      await waitFor(() => {
        expect(useGigStore.getState().songs.map((s) => s.id)).toEqual(['x']);
      });
      expect(fetchSongsByIdsMock).toHaveBeenCalledTimes(1);
    });

    it('does not refetch when response songIds match current', async () => {
      const { result } = renderHook(() => useSync());
      await act(async () => {
        await result.current.connect('gig-1', 'user-1', false);
      });

      act(() => {
        (global as any).triggerMessage({
          type: 'GIG_STATE_RESPONSE',
          activeSongId: 'a',
          songIds: ['a'],
          status: 'live',
          timestamp: 1,
        });
      });

      await waitFor(() => {
        expect(useGigStore.getState().activeSongId).toBe('a');
      });
      expect(fetchSongsByIdsMock).not.toHaveBeenCalled();
    });
  });
});

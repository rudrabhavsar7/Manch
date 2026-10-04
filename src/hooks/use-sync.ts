import { useEffect, useCallback, useRef } from 'react';
import { useGigStore } from '../stores/gig-store';
import { useSyncStore } from '../stores/sync-store';
import { SyncEngine } from '../lib/sync/sync-engine';
import { SyncMessage } from '../lib/sync/message-types';
import { createClient } from '../lib/supabase/client';
import { fetchSongsByIds } from '../lib/live/setlist-queue';
import { CacheManager } from '../lib/offline/cache-manager';
import { useUIStore } from '../stores/ui-store';

export function useSync() {
  const engineRef = useRef<SyncEngine | null>(null);
  const supabaseRef = useRef<ReturnType<typeof createClient> | null>(null);
  const latestLegacyTimestampsRef = useRef(new Map<string, number>());
  const latestSenderSequencesRef = useRef(new Map<string, number>());
  const latestStateGenerationsRef = useRef(new Map<string, number>());
  const nextStateGenerationRef = useRef(0);

  const { setActiveSongId, setStatus, updateMemberRole, setScrollPosition } = useGigStore();
  const { setConnectionStatus, setTransport } = useSyncStore();

  useEffect(() => {
    engineRef.current = new SyncEngine();
    return () => {
      engineRef.current?.disconnect();
    };
  }, []);

  const syncSongs = useCallback(async (songIds: string[], setlistId?: string, generation?: number) => {
    const state = useGigStore.getState();
    const changed = JSON.stringify(songIds) !== JSON.stringify(state.songIds);
    let songs = state.songs;
    if (changed) {
      supabaseRef.current ??= createClient();
      try {
        songs = await fetchSongsByIds(supabaseRef.current, songIds);
      } catch (err) {
        console.error('Failed to fetch songs for setlist sync:', err);
      }
    }
    if (
      generation !== undefined
      && latestStateGenerationsRef.current.get('setlist') !== generation
    ) return;
    useGigStore.getState().applySetlistUpdate({ songIds, songs, setlistId });
    const gigId = useGigStore.getState().gigId;
    if (gigId && setlistId) {
      CacheManager.cacheGigState(gigId, setlistId, songIds).catch((err) =>
        console.error('Failed to cache gig state:', err),
      );
    }
  }, []);

  const connect = useCallback(async (gigIdToConnect: string, userId: string, isHost: boolean) => {
    if (!engineRef.current) return;
    latestLegacyTimestampsRef.current.clear();
    latestSenderSequencesRef.current.clear();
    latestStateGenerationsRef.current.clear();
    nextStateGenerationRef.current = 0;

    const acceptLatest = (key: string, msg: SyncMessage): number | null => {
      if (msg.senderId && msg.sequence !== undefined) {
        const senderKey = `${key}:${msg.senderId}:${msg.senderSessionId ?? 'legacy-session'}`;
        const latestSequence = latestSenderSequencesRef.current.get(senderKey) ?? -Infinity;
        if (msg.sequence <= latestSequence) return null;
        latestSenderSequencesRef.current.set(senderKey, msg.sequence);
      } else {
        const latestTimestamp = latestLegacyTimestampsRef.current.get(key) ?? -Infinity;
        if (msg.timestamp < latestTimestamp) return null;
        latestLegacyTimestampsRef.current.set(key, msg.timestamp);
      }
      const generation = ++nextStateGenerationRef.current;
      latestStateGenerationsRef.current.set(key, generation);
      return generation;
    };

    engineRef.current.onStatusChange((status, transport) => {
      setConnectionStatus(status);
      setTransport(transport);
    });

    engineRef.current.onMessage((msg: SyncMessage) => {
      switch (msg.type) {
        case 'SCROLL_SYNC':
          if (acceptLatest('scroll', msg) === null) break;
          setScrollPosition({ position: msg.position, percentage: msg.percentage });
          break;
        case 'SONG_CHANGE':
          if (acceptLatest('active-song', msg) === null) break;
          setActiveSongId(msg.songId);
          break;
        case 'SETLIST_UPDATE':
          {
            const generation = acceptLatest('setlist', msg);
            if (generation === null) break;
            syncSongs(msg.songIds, msg.setlistId, generation);
          }
          break;
        case 'MEMBER_ROLE':
          updateMemberRole(msg.userId, msg.role);
          break;
        case 'MEMBER_JOIN':
          if (msg.userId) {
            const existingRole = useGigStore.getState().members[msg.userId]?.role;
            updateMemberRole(msg.userId, msg.role || existingRole || 'musician');
          }
          break;
        case 'GIG_STATUS':
          if (acceptLatest('gig-status', msg) === null) break;
          setStatus(msg.status);
          break;
        case 'GIG_STATE_REQUEST':
          if (msg.from) {
            const existingRole = useGigStore.getState().members[msg.from]?.role;
            updateMemberRole(msg.from, existingRole || 'musician');
          }
          if (isHost) {
            engineRef.current?.send({
              type: 'GIG_STATE_RESPONSE',
              activeSongId: useGigStore.getState().activeSongId,
              songIds: useGigStore.getState().songIds,
              status: useGigStore.getState().status as 'live' | 'paused' | 'ended',
              timestamp: Date.now(),
            });
          }
          break;
        case 'GIG_STATE_RESPONSE':
          if (acceptLatest('active-song', msg) !== null) setActiveSongId(msg.activeSongId);
          if (acceptLatest('gig-status', msg) !== null) setStatus(msg.status);
          {
            const generation = acceptLatest('setlist', msg);
            if (generation !== null) syncSongs(msg.songIds, undefined, generation);
          }
          break;
        case 'PHOTO_ROTATION_SAVED':
          if (acceptLatest(`photo-rotation:${msg.photoId}`, msg) === null) break;
          useUIStore.getState().applySavedPhotoRotation(msg.photoId, msg.rotation);
          break;
      }
    });

    await engineRef.current.connect(gigIdToConnect, userId, isHost);

    engineRef.current.send({
      type: 'MEMBER_JOIN',
      userId,
      role: isHost ? 'admin' : (useGigStore.getState().myRole || 'musician'),
      timestamp: Date.now(),
    });

    if (!isHost) {
      engineRef.current.send({ type: 'GIG_STATE_REQUEST', from: userId, timestamp: Date.now() });
    }
  }, [setActiveSongId, setStatus, updateMemberRole, setScrollPosition, setConnectionStatus, setTransport, syncSongs]);

  const disconnect = useCallback(() => {
    engineRef.current?.disconnect();
    setConnectionStatus('disconnected');
    setTransport('none');
  }, [setConnectionStatus, setTransport]);

  const send = useCallback((message: SyncMessage) => {
    engineRef.current?.send(message);
  }, []);

  return { connect, disconnect, send };
}

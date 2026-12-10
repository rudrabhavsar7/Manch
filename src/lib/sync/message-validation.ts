import { SYNC_PROTOCOL_VERSION } from '@/lib/version';
import { z } from 'zod';
import type { SyncMessage } from './message-types';
import type { SignalMessage } from './signaling';

const id = z.string().min(1).max(128);
const timestamp = z.number().finite().nonnegative();
const envelope = {
  timestamp,
  protocolVersion: z.literal(SYNC_PROTOCOL_VERSION).optional(),
  messageId: id.optional(), senderId: id.optional(), senderSessionId: id.optional(),
  sequence: z.number().int().nonnegative().optional(),
};
const songs = z.array(id).max(2000);
const status = z.enum(['live', 'paused', 'ended']);
const schema = z.discriminatedUnion('type', [
  z.object({ ...envelope, type: z.literal('SONG_CHANGE'), songId: id }),
  z.object({ ...envelope, type: z.literal('PHOTO_ROTATION_SAVED'), photoId: id, rotation: z.union([z.literal(0), z.literal(90), z.literal(180), z.literal(270)]) }),
  z.object({ ...envelope, type: z.literal('SCROLL_SYNC'), songId:id.optional(), position: z.number().finite().nonnegative(), percentage: z.number().min(0).max(100) }),
  z.object({ ...envelope, type: z.literal('SETLIST_UPDATE'), songIds: songs, setlistId: id }),
  z.object({ ...envelope, type: z.literal('MEMBER_ROLE'), userId: id, role: z.enum(['co-admin', 'musician']) }),
  z.object({ ...envelope, type: z.literal('MEMBER_JOIN'), userId: id, role: z.enum(['admin', 'co-admin', 'musician']).optional() }),
  z.object({ ...envelope, type: z.literal('GIG_STATUS'), status }),
  z.object({ ...envelope, type: z.literal('GIG_STATE_REQUEST'), from: id }),
  z.object({ ...envelope, type: z.literal('GIG_STATE_RESPONSE'), activeSongId: id.nullable(), songIds: songs, status }),
  z.object({ ...envelope, type: z.literal('PING'), from: id }),
  z.object({ ...envelope, type: z.literal('PONG'), from: id }),
]);

export function parseSyncMessage(input: unknown): SyncMessage | null {
  const result = schema.safeParse(input);
  return result.success ? result.data : null;
}

const signalSchema = z.discriminatedUnion('type', [
  z.object({ protocolVersion: z.literal(SYNC_PROTOCOL_VERSION).optional(), type: z.literal('JOIN'), from: id }),
  z.object({ protocolVersion: z.literal(SYNC_PROTOCOL_VERSION).optional(), type: z.literal('OFFER'), from: id, to: id,
    sdp: z.object({ type: z.literal('offer'), sdp: z.string().max(65536) }) }),
  z.object({ protocolVersion: z.literal(SYNC_PROTOCOL_VERSION).optional(), type: z.literal('ANSWER'), from: id, to: id,
    sdp: z.object({ type: z.literal('answer'), sdp: z.string().max(65536) }) }),
  z.object({ protocolVersion: z.literal(SYNC_PROTOCOL_VERSION).optional(), type: z.literal('ICE_CANDIDATE'), from: id, to: id,
    candidate: z.object({ candidate: z.string().max(8192).optional(),
      sdpMid: z.string().max(128).nullable().optional(),
      sdpMLineIndex: z.number().int().nonnegative().nullable().optional(),
      usernameFragment: z.string().max(256).nullable().optional() }) }),
]);

export function parseSignalMessage(input: unknown): SignalMessage | null {
  const result = signalSchema.safeParse(input);
  return result.success ? result.data : null;
}

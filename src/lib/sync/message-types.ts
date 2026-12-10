export type TransportType = 'webrtc' | 'supabase' | 'none';

export type SyncMessage = (
  | { type: 'SONG_CHANGE'; songId: string; timestamp: number }
  | { type: 'PHOTO_ROTATION_SAVED'; photoId: string; rotation: 0 | 90 | 180 | 270; timestamp: number }
  | { type: 'SCROLL_SYNC'; songId?: string; position: number; percentage: number; timestamp: number }
  | { type: 'SETLIST_UPDATE'; songIds: string[]; setlistId: string; timestamp: number }
  | { type: 'MEMBER_ROLE'; userId: string; role: 'co-admin' | 'musician'; timestamp: number }
  | { type: 'MEMBER_JOIN'; userId: string; role?: 'admin' | 'co-admin' | 'musician'; timestamp: number }
  | { type: 'GIG_STATUS'; status: 'live' | 'paused' | 'ended'; timestamp: number }
  | { type: 'GIG_STATE_REQUEST'; from: string; timestamp: number }
  | { type: 'GIG_STATE_RESPONSE'; activeSongId: string | null; songIds: string[]; status: 'live' | 'paused' | 'ended'; timestamp: number }
  | { type: 'PING'; from: string; timestamp: number }
  | { type: 'PONG'; from: string; timestamp: number }
) & { protocolVersion?: number; messageId?: string; senderId?: string; senderSessionId?: string; sequence?: number };

export type ConnectionStatus = 'connected' | 'connecting' | 'reconnecting' | 'disconnected';

export function isAuthorityMessage(message: SyncMessage): boolean {
  return message.type === 'SONG_CHANGE'
    || message.type === 'PHOTO_ROTATION_SAVED'
    || message.type === 'SCROLL_SYNC'
    || message.type === 'SETLIST_UPDATE'
    || message.type === 'MEMBER_ROLE'
    || message.type === 'GIG_STATUS'
    || message.type === 'GIG_STATE_RESPONSE';
}

export interface TransportProvider {
  type: 'webrtc' | 'supabase';
  status: ConnectionStatus;
  connect(gigId: string, userId: string, isHost: boolean): Promise<void>;
  disconnect(): void;
  send(message: SyncMessage): void | Promise<void>;
  onMessage(handler: (message: SyncMessage) => void): void;
  onStatusChange(handler: (status: ConnectionStatus) => void): void;
}

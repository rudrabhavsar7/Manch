import { SYNC_PROTOCOL_VERSION } from '@/lib/version';
import { SyncMessage, ConnectionStatus, TransportProvider, isAuthorityMessage } from './message-types';
import { WebRTCProvider } from './webrtc-provider';
import { SupabaseRealtimeProvider } from './supabase-provider';

export class SyncEngine {
  private webrtc: TransportProvider;
  private supabase: TransportProvider;
  public activeTransport: TransportProvider | null = null;
  private enabled = false;
  private seenMessageIds = new Set<string>();
  private supabaseOutbox = new Map<string, SyncMessage>();
  private isHost = false;
  private supabaseRetryTimer: ReturnType<typeof setTimeout> | null = null;
  private supabaseRetryDelay = 250;
  private senderId: string | null = null;
  private senderSessionId: string | null = null;
  private nextSequence = 0;
  
  private onMessageHandler: ((msg: SyncMessage) => void) | null = null;
  private onStatusChangeHandler: ((status: ConnectionStatus, transport: 'webrtc' | 'supabase' | 'none') => void) | null = null;
  
  constructor(webrtc?: TransportProvider, supabase?: TransportProvider) {
    this.webrtc = webrtc || new WebRTCProvider();
    this.supabase = supabase || new SupabaseRealtimeProvider();
    
    this.webrtc.onMessage(this.handleMessage.bind(this));
    this.supabase.onMessage(this.handleMessage.bind(this));
    
    this.webrtc.onStatusChange(() => this.updateTransportStatus());
    this.supabase.onStatusChange(() => this.updateTransportStatus());
  }
  
  async connect(gigId: string, userId: string, isHost: boolean): Promise<void> {
    this.enabled = true;
    this.isHost = isHost;
    this.senderId = userId;
    this.senderSessionId = globalThis.crypto?.randomUUID?.()
      || `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;
    this.nextSequence = 0;
    this.seenMessageIds.clear();
    this.supabaseOutbox.clear();
    this.clearSupabaseRetry();
    this.onStatusChangeHandler?.('connecting', 'supabase');
    const connectTransport = async (transport: TransportProvider) => {
      try {
        await transport.connect(gigId, userId, isHost);
        this.updateTransportStatus();
      } catch (error) {
        console.warn(`${transport.type} failed to connect`, error);
        this.updateTransportStatus();
        throw error;
      }
    };
    // Resolve as soon as either path is usable; the other keeps connecting.
    await Promise.any([connectTransport(this.supabase), connectTransport(this.webrtc)]);
  }

  disconnect(): void {
    this.enabled = false;
    this.isHost = false;
    this.senderId = null;
    this.senderSessionId = null;
    this.nextSequence = 0;
    this.webrtc.disconnect();
    this.supabase.disconnect();
    this.activeTransport = null;
    this.seenMessageIds.clear();
    this.supabaseOutbox.clear();
    this.clearSupabaseRetry();
    this.onStatusChangeHandler?.('disconnected', 'none');
  }
  
  send(message: SyncMessage): void {
    if (!this.enabled) return;
    const wireMessage: SyncMessage = {
      ...message,
      protocolVersion: SYNC_PROTOCOL_VERSION,
      messageId: message.messageId || globalThis.crypto?.randomUUID?.()
        || `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`,
      senderId: message.senderId || this.senderId || undefined,
      senderSessionId: message.senderSessionId || this.senderSessionId || undefined,
      sequence: message.sequence ?? ++this.nextSequence,
    };
    this.rememberMessage(wireMessage.messageId!);
    if (this.webrtc.status === 'connected' && (this.isHost || !isAuthorityMessage(wireMessage))) {
      this.sendOn(this.webrtc, wireMessage);
    }
    if (this.supabase.status === 'connected') {
      this.sendOn(this.supabase, wireMessage);
    } else {
      this.queueForSupabase(wireMessage);
    }
  }

  onMessage(handler: (message: SyncMessage) => void): void {
    this.onMessageHandler = handler;
  }

  onStatusChange(handler: (status: ConnectionStatus, transport: 'webrtc' | 'supabase' | 'none') => void): void {
    this.onStatusChangeHandler = handler;
  }
  
  private handleMessage(msg: SyncMessage) {
    if (!this.enabled) return;
    if (msg.protocolVersion !== undefined && msg.protocolVersion !== SYNC_PROTOCOL_VERSION) return;
    if (msg.messageId) {
      if (this.seenMessageIds.has(msg.messageId)) return;
      this.rememberMessage(msg.messageId);
    }
    this.onMessageHandler?.(msg);
  }

  private rememberMessage(messageId: string) {
    this.seenMessageIds.add(messageId);
    if (this.seenMessageIds.size > 1024) {
      this.seenMessageIds.delete(this.seenMessageIds.values().next().value!);
    }
  }

  private sendOn(transport: TransportProvider, message: SyncMessage) {
    const session=this.senderSessionId;
    try {
      const result = transport.send(message);
      if (result && typeof result.then === 'function') {
        void result.then(() => {
          if (session===this.senderSessionId && transport.type === 'supabase') this.supabaseRetryDelay = 250;
        }).catch(error => {
          if(this.enabled && session===this.senderSessionId) this.handleSendFailure(transport,message,error);
        });
      }
    } catch (error) {
      this.handleSendFailure(transport, message, error);
    }
  }

  private handleSendFailure(
    transport: TransportProvider,
    message: SyncMessage,
    error: unknown,
  ) {
    console.warn(`${transport.type} failed to send sync message`, error);
    if (transport.type !== 'supabase' || !this.enabled) return;
    if (error && typeof error === 'object' && 'retryable' in error && error.retryable === false) return;
    this.queueForSupabase(message);
    this.scheduleSupabaseRetry();
  }

  private queueForSupabase(message: SyncMessage) {
    const key = this.outboxKey(message);
    if (!key) return;
    const existing = this.supabaseOutbox.get(key);
    if (!existing || message.timestamp >= existing.timestamp) {
      this.supabaseOutbox.set(key, message);
    }
  }

  private outboxKey(message: SyncMessage): string | null {
    switch (message.type) {
      case 'PING':
      case 'PONG':
        return null;
      case 'MEMBER_ROLE':
      case 'MEMBER_JOIN':
        return `${message.type}:${message.userId}`;
      case 'GIG_STATE_REQUEST':
        return `${message.type}:${message.from}`;
      case 'PHOTO_ROTATION_SAVED':
        return `${message.type}:${message.photoId}`;
      default:
        return message.type;
    }
  }

  private flushSupabaseOutbox() {
    if (this.supabase.status !== 'connected' || this.supabaseOutbox.size === 0) return;
    this.clearSupabaseRetry(false);
    const queued = [...this.supabaseOutbox.values()];
    this.supabaseOutbox.clear();
    queued.forEach(message => this.sendOn(this.supabase, message));
  }

  private scheduleSupabaseRetry() {
    if (
      this.supabaseRetryTimer
      || this.supabase.status !== 'connected'
      || this.supabaseOutbox.size === 0
    ) return;
    const delay = this.supabaseRetryDelay;
    this.supabaseRetryDelay = Math.min(this.supabaseRetryDelay * 2, 4000);
    this.supabaseRetryTimer = setTimeout(() => {
      this.supabaseRetryTimer = null;
      this.flushSupabaseOutbox();
    }, delay);
  }

  private clearSupabaseRetry(resetDelay = true) {
    if (this.supabaseRetryTimer) clearTimeout(this.supabaseRetryTimer);
    this.supabaseRetryTimer = null;
    if (resetDelay) this.supabaseRetryDelay = 250;
  }

  private updateTransportStatus() {
    if (!this.enabled) return;
    // An open LAN channel does not carry authenticated live control authority.
    this.activeTransport = this.supabase.status === 'connected' ? this.supabase : null;
    this.flushSupabaseOutbox();
    if (this.activeTransport) {
      this.onStatusChangeHandler?.('connected', this.activeTransport.type);
      return;
    }
    const pending = [this.supabase].find(transport =>
      transport.status === 'connecting' || transport.status === 'reconnecting');
    this.onStatusChangeHandler?.(pending?.status || 'disconnected', pending?.type || 'none');
  }
}

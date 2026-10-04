import { createClient } from '../supabase/client';
import { SyncMessage, ConnectionStatus, TransportProvider, isAuthorityMessage } from './message-types';
import { RealtimeChannel } from '@supabase/supabase-js';

export class SupabaseRealtimeProvider implements TransportProvider {
  type = 'supabase' as const;
  
  private gigId: string | null = null;
  private userId: string | null = null;
  private isHost: boolean = false;
  
  private controlChannel: RealtimeChannel | null = null;
  private memberChannel: RealtimeChannel | null = null;
  private subscribedKinds = new Set<'control' | 'member'>();
  
  private onMessageHandler: ((msg: SyncMessage) => void) | null = null;
  private onStatusChangeHandler: ((status: ConnectionStatus) => void) | null = null;
  public status: ConnectionStatus = 'disconnected';
  
  private pingInterval: ReturnType<typeof setInterval> | null = null;

  private setStatus(status: ConnectionStatus) {
    if (this.status !== status) {
      this.status = status;
      this.onStatusChangeHandler?.(status);
    }
  }

  async connect(gigId: string, userId: string, isHost: boolean): Promise<void> {
    this.gigId = gigId;
    this.userId = userId;
    this.isHost = isHost;
    
    this.setStatus('connecting');
    
    try {
      const supabase = createClient();
      const config = { private: true, broadcast: { ack: true } } as const;
      const controlChannel = supabase.channel(`gig-control-${gigId}`, { config });
      const memberChannel = supabase.channel(`gig-sync-${gigId}`, { config });
      this.controlChannel = controlChannel;
      this.memberChannel = memberChannel;
      this.subscribedKinds.clear();
      this.setupChannel(controlChannel, 'control');
      this.setupChannel(memberChannel, 'member');

      await Promise.all([
        this.subscribeChannel(controlChannel, 'control'),
        this.subscribeChannel(memberChannel, 'member'),
      ]);
      if (this.controlChannel !== controlChannel || this.memberChannel !== memberChannel) {
        throw new Error('Supabase realtime connection superseded');
      }
    } catch (error) {
      this.stopHeartbeat();
      this.setStatus('disconnected');
      throw error;
    }
  }

  disconnect(): void {
    this.stopHeartbeat();
    const channels = new Set([this.controlChannel, this.memberChannel]);
    this.controlChannel = null;
    this.memberChannel = null;
    this.subscribedKinds.clear();
    channels.forEach(channel => channel?.unsubscribe());
    
    this.setStatus('disconnected');
    this.gigId = null;
    this.userId = null;
  }

  async send(message: SyncMessage): Promise<void> {
    const channel = isAuthorityMessage(message) ? this.controlChannel : this.memberChannel;
    if (!channel || this.status !== 'connected') return;

    const status = await channel.send({
      type: 'broadcast',
      event: 'sync',
      payload: message,
    });
    if (status !== 'ok') {
      throw new Error(`Supabase sync send failed: ${status}`);
    }
  }

  onMessage(handler: (message: SyncMessage) => void): void {
    this.onMessageHandler = handler;
  }

  onStatusChange(handler: (status: ConnectionStatus) => void): void {
    this.onStatusChangeHandler = handler;
  }

  private setupChannel(channel: RealtimeChannel, kind: 'control' | 'member') {
    channel.on('broadcast', { event: 'sync' }, (payload) => {
      if (this.controlChannel !== channel && this.memberChannel !== channel) return;
      if (this.status !== 'connected') return;
      const msg = payload.payload as SyncMessage;
      if (!this.onMessageHandler) return;
      if (kind === 'member' && isAuthorityMessage(msg)) {
        console.warn('Ignored authority event on Supabase member channel');
        return;
      }
      if (kind === 'control' && !isAuthorityMessage(msg)) {
        console.warn('Ignored member event on Supabase control channel');
        return;
      }
      if (msg.type === 'PING') {
        void this.send({ type: 'PONG', from: this.userId!, timestamp: Date.now() })
          .catch(error => console.warn('Supabase pong failed', error));
      }
      this.onMessageHandler(msg);
    });
  }

  private subscribeChannel(
    channel: RealtimeChannel,
    kind: 'control' | 'member',
  ): Promise<void> {
    return new Promise((resolve, reject) => {
      channel.subscribe((status) => {
        const isCurrent = kind === 'control'
          ? this.controlChannel === channel
          : this.memberChannel === channel;
        if (!isCurrent) return;
        if (status === 'SUBSCRIBED') {
          this.subscribedKinds.add(kind);
          if (this.subscribedKinds.size === 2) {
            this.setStatus('connected');
            this.startHeartbeat();
          }
          resolve();
        } else if (status === 'CLOSED' || status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
          this.subscribedKinds.delete(kind);
          this.setStatus('disconnected');
          this.stopHeartbeat();
          reject(new Error(`Supabase realtime error: ${status}`));
        }
      });
    });
  }
  
  private startHeartbeat() {
    this.stopHeartbeat();
    this.pingInterval = setInterval(() => {
      if (this.userId) {
        void this.send({ type: 'PING', from: this.userId, timestamp: Date.now() })
          .catch(error => console.warn('Supabase heartbeat failed', error));
      }
    }, 5000);
  }
  
  private stopHeartbeat() {
    if (this.pingInterval) {
      clearInterval(this.pingInterval);
      this.pingInterval = null;
    }
  }
}

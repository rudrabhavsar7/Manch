import { createClient } from '../supabase/client';
import { SyncMessage, ConnectionStatus, TransportProvider, isAuthorityMessage } from './message-types';
import { RealtimeChannel } from '@supabase/supabase-js';
import { parseSyncMessage } from './message-validation';
import type { Json } from '@/types/database';
import { ScrollPublisher } from './scroll-publisher';

export class SupabaseRealtimeProvider implements TransportProvider {
  type = 'supabase' as const;
  
  private gigId: string | null = null;
  private userId: string | null = null;
  private isHost: boolean = false;
  private client: ReturnType<typeof createClient> | null = null;
  private scrollPublisher: ScrollPublisher | null = null;
  
  private controlChannel: RealtimeChannel | null = null;
  private memberChannel: RealtimeChannel | null = null;
  private subscribedKinds = new Set<'control' | 'member'>();
  
  private onMessageHandler: ((msg: SyncMessage) => void) | null = null;
  private onStatusChangeHandler: ((status: ConnectionStatus) => void) | null = null;
  public status: ConnectionStatus = 'disconnected';
  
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
      this.client = supabase;
      this.scrollPublisher?.close();
      this.scrollPublisher = new ScrollPublisher(async message => {
        const {error} = await supabase.rpc('broadcast_gig_control',{p_gig_id:gigId,p_message:message as unknown as Json});
        if(error) throw Object.assign(new Error('Control publish failed'),{retryable:error.code!=='42501'});
      });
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
      this.setStatus('disconnected');
      throw error;
    }
  }

  disconnect(): void {
    this.scrollPublisher?.close();
    this.scrollPublisher = null;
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
    if (this.status !== 'connected' || !this.client) return;
    if (isAuthorityMessage(message)) {
      if(message.type==='SCROLL_SYNC' && this.scrollPublisher) return this.scrollPublisher.send(message);
      if(message.type==='SONG_CHANGE' || message.type==='SETLIST_UPDATE') this.scrollPublisher?.discardBefore(message);
      const { error } = await this.client.rpc('broadcast_gig_control', {
        p_gig_id: this.gigId!, p_message: message as unknown as Json,
      });
      if (error) throw Object.assign(new Error('Control publish failed'), { retryable: error.code !== '42501' });
      return;
    }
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
      const msg = parseSyncMessage(payload.payload);
      if (!msg) return;
      if (!this.onMessageHandler) return;
      if (kind === 'member' && isAuthorityMessage(msg)) {
        console.warn('Ignored authority event on Supabase member channel');
        return;
      }
      if (kind === 'control' && !isAuthorityMessage(msg)) {
        console.warn('Ignored member event on Supabase control channel');
        return;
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
          }
          resolve();
        } else if (status === 'CLOSED' || status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
          this.subscribedKinds.delete(kind);
          this.setStatus('disconnected');
          reject(new Error(`Supabase realtime error: ${status}`));
        }
      });
    });
  }
  
}

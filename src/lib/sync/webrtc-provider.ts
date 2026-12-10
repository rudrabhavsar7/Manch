import { SYNC_PROTOCOL_VERSION } from '@/lib/version';
import { SyncMessage, ConnectionStatus, TransportProvider, isAuthorityMessage } from './message-types';
import { WebRTCSignaling, SignalMessage } from './signaling';
import { parseSyncMessage } from './message-validation';

const ICE_SERVERS = {
  iceServers: [
    { urls: 'stun:stun.l.google.com:19302' },
  ]
};

export class WebRTCProvider implements TransportProvider {
  type = 'webrtc' as const;
  
  private gigId: string | null = null;
  private userId: string | null = null;
  private isHost: boolean = false;
  
  private peers: Map<string, RTCPeerConnection> = new Map();
  private channels: Map<string, RTCDataChannel> = new Map();
  
  private onMessageHandler: ((msg: SyncMessage) => void) | null = null;
  private onStatusChangeHandler: ((status: ConnectionStatus) => void) | null = null;
  
  private signaling: WebRTCSignaling;
  public status: ConnectionStatus = 'disconnected';
  
  private pingInterval: ReturnType<typeof setInterval> | null = null;
  
  constructor() {
    this.signaling = new WebRTCSignaling();
    this.signaling.onSignal(this.handleSignal.bind(this));
  }
  
  private setStatus(status: ConnectionStatus) {
    if (this.status !== status) {
      this.status = status;
      this.onStatusChangeHandler?.(status);
    }
  }

  private connectPromiseResolve: (() => void) | null = null;
  private connectPromiseReject: ((err: Error) => void) | null = null;
  private connectionAttempt = 0;

  async connect(gigId: string, userId: string, isHost: boolean): Promise<void> {
    const attempt = ++this.connectionAttempt;
    this.gigId = gigId;
    this.userId = userId;
    this.isHost = isHost;
    
    this.setStatus('connecting');
    
    return new Promise((resolve, reject) => {
      let isResolved = false;
      let timeout: ReturnType<typeof setTimeout> | null = null;

      this.connectPromiseResolve = () => {
        if (isResolved) return;
        isResolved = true;
        if (timeout) clearTimeout(timeout);
        resolve();
      };
      this.connectPromiseReject = (err: Error) => {
        if (isResolved) return;
        isResolved = true;
        if (timeout) clearTimeout(timeout);
        this.setStatus('disconnected');
        reject(err);
      };

      timeout = setTimeout(() => {
        if (!isResolved) {
          this.connectPromiseReject?.(new Error('WebRTC connection timeout'));
        }
      }, 7000);

      this.signaling.connect(gigId, userId).then(() => {
        if (attempt !== this.connectionAttempt) return;
        if (!isHost) {
          this.signaling.send({ type: 'JOIN', from: userId });
        }
      }).catch(e => {
        if (attempt !== this.connectionAttempt) return;
        this.connectPromiseReject?.(e);
      });
    });
  }

  disconnect(): void {
    this.connectionAttempt++;
    this.connectPromiseReject?.(new Error('WebRTC disconnected'));
    this.connectPromiseResolve = null;
    this.connectPromiseReject = null;
    this.stopHeartbeat();
    this.signaling.disconnect();
    
    this.peers.forEach(peer => peer.close());
    this.peers.clear();
    this.channels.clear();
    
    this.setStatus('disconnected');
    this.gigId = null;
    this.userId = null;
  }

  send(message: SyncMessage): void {
    const data = JSON.stringify(message);
    this.channels.forEach(channel => {
      if (channel.readyState === 'open') {
        this.sendToChannel(channel, data);
      }
    });
  }

  private sendToChannel(channel: RTCDataChannel, data: string) {
    try {
      channel.send(data);
    } catch (error) {
      console.warn('WebRTC sync send failed', error);
    }
  }

  onMessage(handler: (message: SyncMessage) => void): void {
    this.onMessageHandler = handler;
  }

  onStatusChange(handler: (status: ConnectionStatus) => void): void {
    this.onStatusChangeHandler = handler;
  }
  
  private async handleSignal(msg: SignalMessage) {
    if (!this.userId) return;
    
    if (msg.type === 'JOIN' && this.isHost) {
      const peerId = msg.from;
      const pc = this.createPeerConnection(peerId);
      
      const channel = pc.createDataChannel('sync');
      this.setupDataChannel(peerId, channel);
      
      const offer = await pc.createOffer();
      await pc.setLocalDescription(offer);
      
      this.signaling.send({
        type: 'OFFER',
        from: this.userId,
        to: peerId,
        sdp: offer
      });
    }
    else if (msg.type === 'OFFER' && msg.to === this.userId) {
      const peerId = msg.from;
      const pc = this.createPeerConnection(peerId);
      
      pc.ondatachannel = (event) => {
        this.setupDataChannel(peerId, event.channel);
      };
      
      await pc.setRemoteDescription(new RTCSessionDescription(msg.sdp));
      const answer = await pc.createAnswer();
      await pc.setLocalDescription(answer);
      
      this.signaling.send({
        type: 'ANSWER',
        from: this.userId,
        to: peerId,
        sdp: answer
      });
    }
    else if (msg.type === 'ANSWER' && msg.to === this.userId) {
      const pc = this.peers.get(msg.from);
      if (pc) {
        await pc.setRemoteDescription(new RTCSessionDescription(msg.sdp));
      }
    }
    else if (msg.type === 'ICE_CANDIDATE' && msg.to === this.userId) {
      const pc = this.peers.get(msg.from);
      if (pc) {
        await pc.addIceCandidate(new RTCIceCandidate(msg.candidate));
      }
    }
  }
  
  private createPeerConnection(peerId: string): RTCPeerConnection {
    const pc = new RTCPeerConnection(ICE_SERVERS);
    this.peers.set(peerId, pc);
    
    pc.onicecandidate = (event) => {
      if (event.candidate && this.userId) {
        this.signaling.send({
          type: 'ICE_CANDIDATE',
          from: this.userId,
          to: peerId,
          candidate: event.candidate.toJSON()
        });
      }
    };
    
    pc.onconnectionstatechange = () => {
      if (pc.connectionState === 'disconnected' || pc.connectionState === 'failed') {
        this.peers.delete(peerId);
        this.channels.delete(peerId);
        this.updateOverallStatus();
      }
    };
    
    return pc;
  }
  
  private setupDataChannel(peerId: string, channel: RTCDataChannel) {
    this.channels.set(peerId, channel);
    
    channel.onopen = () => {
      this.updateOverallStatus();
    };
    
    channel.onclose = () => {
      this.channels.delete(peerId);
      this.updateOverallStatus();
    };
    
    channel.onmessage = (event) => {
      if (this.onMessageHandler) {
        try {
          if (typeof event.data !== 'string' || event.data.length > 65536) return;
          const msg = parseSyncMessage(JSON.parse(event.data));
          if (!msg) return;
          // Signaling payloads do not bind a peer to host authority. Only the
          // authenticated cloud control channel may deliver authoritative state.
          if (isAuthorityMessage(msg)) {
            console.warn('Ignored authority event from a non-host WebRTC peer');
            return;
          }
          if (msg.type === 'PING') {
            channel.send(JSON.stringify({ type: 'PONG', protocolVersion: SYNC_PROTOCOL_VERSION, from: this.userId, timestamp: Date.now() }));
            return;
          }
          
          if (this.isHost && msg.type !== 'GIG_STATE_REQUEST') {
            // Rebroadcast to all other peers
            this.channels.forEach((otherChannel, otherPeerId) => {
              if (otherPeerId !== peerId && otherChannel.readyState === 'open') {
                this.sendToChannel(otherChannel, event.data);
              }
            });
          }
          
          this.onMessageHandler(msg);
        } catch (e) {
          console.error('Failed to parse WebRTC message', e);
        }
      }
    };
  }
  
  private updateOverallStatus() {
    let hasOpen = false;
    this.channels.forEach(channel => {
      if (channel.readyState === 'open') hasOpen = true;
    });
    
    if (hasOpen) {
      if (this.status !== 'connected') {
        this.setStatus('connected');
        this.startHeartbeat();
        this.connectPromiseResolve?.();
      }
    } else {
      if (this.status === 'connected') {
        this.stopHeartbeat();
        this.setStatus('reconnecting');
        if (!this.isHost && this.userId) {
          this.signaling.send({ type: 'JOIN', from: this.userId });
        }
      }
    }
  }
  
  private startHeartbeat() {
    this.stopHeartbeat();
    this.pingInterval = setInterval(() => {
      if (this.userId) {
        this.send({ type: 'PING', protocolVersion: SYNC_PROTOCOL_VERSION, from: this.userId, timestamp: Date.now() });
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

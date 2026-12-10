import type {SyncMessage} from './message-types';

type ScrollMessage = Extract<SyncMessage,{type:'SCROLL_SYNC'}>;
type Version = Pick<SyncMessage,'timestamp'|'sequence'|'senderSessionId'>;
type Pending = {
  message: ScrollMessage;
  promise: Promise<void>;
  resolve: ()=>void;
  reject: (error:unknown)=>void;
};

function compare(a:Version,b:Version):number {
  if(a.senderSessionId && a.senderSessionId===b.senderSessionId && a.sequence!==undefined && b.sequence!==undefined) return a.sequence-b.sequence;
  return a.timestamp-b.timestamp;
}

// Scroll is replaceable state: one active request and one shared pending promise.
// Superseded callers complete when the newest pending snapshot completes.
// No timer changes the existing UI cadence, and critical controls use another path.
export class ScrollPublisher {
  private active:Pending|null=null;
  private pending:Pending|null=null;
  private latest:Version|null=null;
  private floor:Version|null=null;
  private closed=false;

  constructor(private publish:(message:ScrollMessage)=>Promise<void>) {}

  send(message:ScrollMessage):Promise<void> {
    if(this.closed) return Promise.reject(Object.assign(new Error('Scroll connection closed'),{retryable:false}));
    if((this.floor && compare(message,this.floor)<=0) || (this.latest && compare(message,this.latest)<0)) return Promise.resolve();
    this.latest=message;
    if(this.pending){this.pending.message=message;return this.pending.promise;}
    let resolve!:()=>void,reject!:(error:unknown)=>void;
    const promise=new Promise<void>((ok,fail)=>{resolve=ok;reject=fail;});
    const entry={message,promise,resolve,reject};
    if(this.active) this.pending=entry;
    else this.start(entry);
    return promise;
  }

  discardBefore(version:Version):void {
    if(!this.floor || compare(version,this.floor)>0) this.floor=version;
    if(this.pending && compare(this.pending.message,version)<=0){
      this.pending.resolve();this.pending=null;
    }
  }

  close():void {
    this.closed=true;
    this.pending?.reject(Object.assign(new Error('Scroll connection closed'),{retryable:false}));
    this.pending=null;
  }

  private start(entry:Pending):void {
    this.active=entry;
    const finish=()=>{
      this.active=null;
      const next=this.pending;this.pending=null;
      if(next && !this.closed) this.start(next);
    };
    try{
      void this.publish(entry.message).then(()=>{
        finish();entry.resolve();
      },error=>{
        finish();entry.reject(error);
      });
    }catch(error){finish();entry.reject(error);}
  }
}

import {performance} from 'node:perf_hooks';

export function appendSocketDiagnostic(report,sample) {
 if(report.socketDiagnostics.length>=5000){report.socketDiagnostics.shift();report.droppedSocketDiagnostics=(report.droppedSocketDiagnostics||0)+1;}
 report.socketDiagnostics.push(sample);
}

// SDK logger arguments can contain authenticated URLs. Keep only fixed labels
// and standard codes; never serialize events, targets or arbitrary messages.
const errorNames=new Set(['Error','TypeError','DOMException','NetworkError','ErrorEvent','CloseEvent','Event','AssertionError']);
const errorCodes=new Set(['ECONNRESET','ETIMEDOUT','ENOTFOUND','EAI_AGAIN','ECONNREFUSED','UND_ERR_SOCKET','UND_ERR_CONNECT_TIMEOUT','UND_ERR_HEADERS_TIMEOUT','ERR_ASSERTION','DEPLOYMENT_ACCESS_NETWORK_ERROR']);
function classifyReason(value){
 const text=typeof value==='string'?value.toLowerCase():'';
 if(/\beconnreset\b/.test(text))return 'connection-reset';
 if(/too many messages per second|tenant_events/.test(text))return 'event-limit';
 if(/too many connected users|connectionratelimitreached/.test(text))return 'connection-limit';
 if(/heartbeat timeout/.test(text))return 'heartbeat-timeout';
 if(/invalid opcode|invalid frame|rsv1|invalid websocket frame/.test(text))return 'invalid-frame';
 if(/network error or non-101/.test(text))return 'network-or-upgrade';
 if(/transport failure/.test(text))return 'transport-failure';
 return text?'unclassified':null;
}
export function summarizeSocketError(error) {
 const causes=[],seen=new Set();
 for(let current=error;current&&causes.length<5&&!seen.has(current);current=current.cause??current.error){
  seen.add(current);const entry={};
  if(errorNames.has(current.name))entry.name=current.name;
  if(errorCodes.has(current.code)||(Number.isInteger(current.code)&&current.code>=1000&&current.code<=4999))entry.code=current.code;
  if(typeof current.wasClean==='boolean')entry.wasClean=current.wasClean;
  const reason=classifyReason(typeof current==='string'?current:current.reason||current.message);
  if(reason)entry.reason=reason;
  causes.push(entry);
 }
 return {causes};
}
export function socketTransportLogger(onSample) {
 return (kind,message,data)=>{
  if(kind!=='transport')return;
  if(message==='error'||message==='close')onSample({event:message,...summarizeSocketError(data)});
  else if(message==='heartbeat timeout. Attempting to re-establish connection')onSample({event:'heartbeat-timeout'});
 };
}

export function instrumentFetch(implementation,onSample,now=()=>performance.now()) {
 return async(input,init)=>{
  const path=new URL(typeof input==='string'?input:input instanceof URL?input.href:input.url).pathname,start=now();
  try{
   const response=await implementation(input,init);
   const number=name=>{const raw=response.headers.get(name);return raw!==null&&Number.isFinite(Number(raw))?Number(raw):null;};
   onSample({path,status:response.status,headerMs:now()-start,upstreamMs:number('x-kong-upstream-latency'),proxyMs:number('x-kong-proxy-latency'),requestId:response.headers.get('sb-request-id')});
   return response;
  }catch(error){onSample({path,headerMs:now()-start,failureName:error.name});throw error;}
 };
}

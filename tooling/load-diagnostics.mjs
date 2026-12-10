import {performance} from 'node:perf_hooks';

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

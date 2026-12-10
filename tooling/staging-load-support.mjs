import assert from 'node:assert/strict';

export function validateTarget({ref,project,target}) {
 assert.equal(ref,'jptintgbtccevxbczfud','Only isolated staging backend supported');
 assert.equal(project,'prj_es3uCLPZdbVSuY2scmBC3N0euhHh','Only isolated staging Vercel project supported');
 const url=new URL(target);
 assert(url.protocol==='https:' && !url.username && !url.password && !url.port &&
  (url.hostname==='manch-staging.vercel.app' || /^manch-staging-[a-z0-9]+-rudra-bhavsars-projects\.vercel\.app$/.test(url.hostname)),'Unsafe staging destination');
 return url;
}
export function summarize(samples) {
 const values=[...samples].sort((a,b)=>a-b);
 const at=p=>values.length?values[Math.max(0,Math.ceil(p*values.length)-1)]:null;
 return {count:values.length,min:values[0]??null,p50:at(.5),p95:at(.95),p99:at(.99),max:values.at(-1)??null};
}
export function primaryHealthy(report,run,now=Date.now()) {
 const latest=report.generator?.at(-1),age=now-Date.parse(latest?.at);
 return report.run===run && Array.isArray(report.errors) && !report.errors.length &&
  !report.finishedAt && !report.cleanup && latest?.connected===200 && age>=0 && age<=15000;
}
export class DeliveryTracker {
 messages=new Map();crossGig=0;duplicates=0;
 expect(id,gig,recipients,start,inputStart=start) {this.messages.set(id,{gig,recipients:new Set(recipients),start,inputStart,received:new Map()});}
 receive(id,gig,recipient,now) {
  const message=this.messages.get(id);if(!message)return;
  if(message.gig!==gig){this.crossGig++;return;}
  if(!message.recipients.has(recipient))return;
  if(message.received.has(recipient)){this.duplicates++;return;}
  message.received.set(recipient,now-message.start);
 }
 overdue(now,deadlineMs=5000) {
  return [...this.messages.values()].filter(m=>now-m.inputStart>deadlineMs).reduce((n,m)=>n+m.recipients.size-m.received.size,0);
 }
 lateCount(deadlineMs=5000) {
  return [...this.messages.values()].reduce((n,m)=>n+[...m.received.values()].filter(ms=>ms+m.start-m.inputStart>deadlineMs).length,0);
 }
 finish() {
  const messages=[...this.messages.values()],latencies=messages.flatMap(m=>[...m.received.values()]);
  const expected=messages.reduce((n,m)=>n+m.recipients.size,0);
  const slowest=[...this.messages].flatMap(([messageId,m])=>[...m.received.entries()].map(([recipient,latencyMs])=>({messageId,recipient,latencyMs}))).sort((a,b)=>b.latencyMs-a.latencyMs).slice(0,10);
  const inputLatencies=messages.flatMap(m=>[...m.received.values()].map(ms=>ms+m.start-m.inputStart));
  return {messages:messages.length,expected,received:latencies.length,missing:expected-latencies.length,late:this.lateCount(),crossGig:this.crossGig,duplicates:this.duplicates,latency:summarize(latencies),inputToDelivery:summarize(inputLatencies),slowest};
 }
}

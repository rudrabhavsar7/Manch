import {describe,it,expect,vi} from 'vitest';
import {ScrollPublisher} from '../../src/lib/sync/scroll-publisher';

const scroll=(n:number)=>({type:'SCROLL_SYNC' as const,position:n,percentage:n/100,timestamp:n,sequence:n,senderSessionId:'session'});

describe('ScrollPublisher',()=>{
 it('publishes immediately, bounds concurrent RPCs, and retains only the latest pending snapshot',async()=>{
  let release!:()=>void;
  const publish=vi.fn().mockImplementationOnce(()=>new Promise<void>(resolve=>{release=resolve;})).mockResolvedValue(undefined);
  const publisher=new ScrollPublisher(publish);
  const first=publisher.send(scroll(1));
  const pending=Array.from({length:99},(_,i)=>publisher.send(scroll(i+2)));
  expect(publish).toHaveBeenCalledTimes(1);
  release();await Promise.all([first,...pending]);
  expect(publish).toHaveBeenCalledTimes(2);
  expect(publish.mock.calls[1][0].position).toBe(100);
 });
 it('does not impose a timer when the network is healthy',async()=>{
  const publish=vi.fn().mockResolvedValue(undefined),publisher=new ScrollPublisher(publish);
  await publisher.send(scroll(1));await publisher.send(scroll(2));
  expect(publish).toHaveBeenCalledTimes(2);
 });
 it('propagates failures, drains the latest snapshot, and ignores an older retry',async()=>{
  let reject!:(error:Error)=>void;
  const publish=vi.fn().mockImplementationOnce(()=>new Promise<void>((_,r)=>{reject=r;})).mockResolvedValue(undefined);
  const publisher=new ScrollPublisher(publish),first=publisher.send(scroll(1));
  const failure=expect(first).rejects.toThrow('offline');
  const latest=publisher.send(scroll(2));reject(new Error('offline'));
  await failure;await latest;await publisher.send(scroll(1));
  expect(publish).toHaveBeenCalledTimes(2);
 });
 it('allows the same latest snapshot to be retried after a failure',async()=>{
  const publish=vi.fn().mockRejectedValueOnce(new Error('offline')).mockResolvedValue(undefined),publisher=new ScrollPublisher(publish);
  await expect(publisher.send(scroll(1))).rejects.toThrow('offline');
  await publisher.send(scroll(1));expect(publish).toHaveBeenCalledTimes(2);
 });
 it('discards pending chart scrolls before a song change while preserving newer scrolls',async()=>{
  let release!:()=>void;
  const publish=vi.fn().mockImplementationOnce(()=>new Promise<void>(r=>{release=r;})).mockResolvedValue(undefined);
  const publisher=new ScrollPublisher(publish),first=publisher.send(scroll(1)),obsolete=publisher.send(scroll(2));
  publisher.discardBefore({timestamp:3,sequence:3,senderSessionId:'session'});
  const latest=publisher.send(scroll(4));release();await Promise.all([first,obsolete,latest]);
  await publisher.send(scroll(2));
  expect(publish.mock.calls.map(c=>c[0].position)).toEqual([1,4]);
 });
 it('closes pending work without draining it after an old connection completes',async()=>{
  let release!:()=>void;
  const publish=vi.fn().mockImplementation(()=>new Promise<void>(r=>{release=r;}));
  const publisher=new ScrollPublisher(publish),first=publisher.send(scroll(1)),pending=publisher.send(scroll(2));
  const failure=expect(pending).rejects.toMatchObject({retryable:false});
  publisher.close();release();await first;await failure;
  await expect(publisher.send(scroll(3))).rejects.toMatchObject({retryable:false});
  expect(publish).toHaveBeenCalledTimes(1);
 });
});

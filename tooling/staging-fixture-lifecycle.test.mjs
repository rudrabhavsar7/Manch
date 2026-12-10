import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createFixtureAccounts,cleanupStagingFixtures,closeFixtureTransports} from './staging-fixture-lifecycle.mjs';

test('no account creation can complete after failure cleanup starts', async()=>{
  const events=[], pending=[];
  const create=role=>{
    const operation=(async()=>{
      if(role==='host')throw new Error('Account creation failed');
      await new Promise(resolve=>setTimeout(resolve,20));
      events.push('account-created');
    })();
    pending.push(operation);return operation;
  };
  await assert.rejects(createFixtureAccounts(create,['host','member']));
  events.push('cleanup');
  await Promise.allSettled(pending);
  assert(!events.slice(events.indexOf('cleanup')+1).includes('account-created'));
});

test('cleanup attempts every owned resource and aggregates failures', async()=>{
  const events=[];
  let failure;
  try {
    await cleanupStagingFixtures([
      async()=>{events.push('browser');throw new Error('Browser close failed');},
      async()=>{events.push('gig');throw new Error('Gig delete failed');},
      async()=>{events.push('accounts');},
    ]);
  }catch(error){failure=error;}
  assert.deepEqual(events,['browser','gig','accounts']);
  assert(failure instanceof AggregateError);
  assert.equal(failure.errors.length,2);
});

test('all synthetic sockets stop before waiting for any unsubscribe acknowledgement',async()=>{
 const events=[];
 const clients=[0,1,2].map(id=>({client:{auth:{stopAutoRefresh:()=>{}},realtime:{disconnect:()=>events.push(`close-${id}`)},removeAllChannels:async()=>{assert.equal(events.filter(e=>e.startsWith('close')).length,3);events.push(`remove-${id}`);}}}));
 await closeFixtureTransports(clients);
 assert.equal(events.length,6);
});

test('one disconnect failure does not leave other synthetic sockets running',async()=>{
 const events=[];
 const clients=[0,1].map(id=>({client:{auth:{stopAutoRefresh:()=>{}},realtime:{disconnect:()=>{events.push(id);if(id===0)throw new Error('socket failure');}},removeAllChannels:async()=>{}}}));
 await assert.rejects(closeFixtureTransports(clients),AggregateError);assert.deepEqual(events,[0,1]);
});

test('async socket and refresh failures are awaited and aggregated before fixture deletion',async()=>{
 const events=[];
 const clients=[0,1].map(id=>({client:{auth:{stopAutoRefresh:async()=>{if(id===0)throw new Error('refresh failure');}},realtime:{disconnect:async()=>{events.push(id);if(id===0)throw new Error('async socket failure');}},removeAllChannels:async()=>events.push(`remove-${id}`)}}));
 await assert.rejects(closeFixtureTransports(clients),e=>e instanceof AggregateError&&e.errors.length===2);
 assert.deepEqual(events,[0,1,'remove-0','remove-1']);
});

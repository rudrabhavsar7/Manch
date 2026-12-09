import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createFixtureAccounts,cleanupStagingFixtures} from './staging-fixture-lifecycle.mjs';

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

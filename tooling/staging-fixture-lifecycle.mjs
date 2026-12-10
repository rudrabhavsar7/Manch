export async function createFixtureAccounts(createAccount, roles) {
  const accounts = [];
  for (const role of roles) accounts.push(await createAccount(role));
  return accounts;
}

export async function cleanupStagingFixtures(operations) {
  const errors = [];
  for (const operation of operations) {
    try { await operation(); } catch (error) { errors.push(error); }
  }
  if (errors.length) throw new AggregateError(errors, 'Synthetic staging cleanup failed');
}

export async function closeFixtureTransports(people) {
  const errors=[],stopping=[];
  // Stop every socket first: awaiting one leave acknowledgement must not let
  // the other 199 clients enter a provider-limit reconnect storm.
  for(const person of people){
    try{stopping.push(Promise.resolve(person.client.auth.stopAutoRefresh()));}catch(error){errors.push(error);}
    try{stopping.push(Promise.resolve(person.client.realtime.disconnect()));}catch(error){errors.push(error);}
  }
  for(const result of await Promise.allSettled(stopping))if(result.status==='rejected')errors.push(result.reason);
  for(const person of people){
    try{await person.client.removeAllChannels();await person.api?.dispose();}catch(error){errors.push(error);}
  }
  if(errors.length)throw new AggregateError(errors,'Synthetic transport cleanup failed');
}

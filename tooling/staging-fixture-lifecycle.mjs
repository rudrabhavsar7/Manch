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

import { Client } from 'pg';
import { assertDisposableTestEnvironment } from '../support/test-environment';

export async function resetSeedPasswords() {
  assertDisposableTestEnvironment();
  const client = new Client({ connectionString: process.env.DATABASE_URL || 'postgresql://postgres:postgres@127.0.0.1:54322/postgres' });
  await client.connect();
  
  // Set all seed user passwords to 'Password123!' and confirm emails
  await client.query(
    `UPDATE auth.users 
     SET encrypted_password = extensions.crypt('Password123!', extensions.gen_salt('bf')),
         email_confirmed_at = now(), confirmation_token = '', recovery_token = '',
         email_change = '', email_change_token_new = '', email_change_token_current = '',
         phone_change = '', phone_change_token = '', reauthentication_token = ''
     WHERE id in ('00000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000002',
                  '00000000-0000-0000-0000-000000000003', '00000000-0000-0000-0000-000000000004')`
  );

  // Ensure sample live gig is active
  await client.query(
    `UPDATE public.gigs 
     SET status = 'live', pin = '4821' 
     WHERE id = '30000000-0000-0000-0000-000000000001'`
  );

  // Remove Priya from gig_members so she can test joining via PIN
  await client.query(
    `DELETE FROM public.gig_members 
     WHERE gig_id = '30000000-0000-0000-0000-000000000001' 
       AND user_id = '00000000-0000-0000-0000-000000000004'`
  );

  await client.end();
}

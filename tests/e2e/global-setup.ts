import { assertDisposableTestEnvironment } from '../support/test-environment';
import { loadDisposableCredentials } from '../support/local-supabase';

export default function globalSetup() {
  assertDisposableTestEnvironment();
  loadDisposableCredentials();
}

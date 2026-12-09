import { beforeEach, describe, expect, it, vi } from 'vitest';

const database = vi.hoisted(() => ({ connect: vi.fn(), query: vi.fn(), end: vi.fn() }));
vi.mock('pg', () => ({ Client: class {
  connect = database.connect;
  query = database.query;
  end = database.end;
} }));

import { resetSeedPasswords } from '../e2e/test-helpers';

describe('destructive E2E fixture safety', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.unstubAllEnvs();
    vi.stubEnv('MANCH_E2E_RESET', 'local-disposable');
    vi.stubEnv('DATABASE_URL', 'postgresql://postgres:postgres@127.0.0.1:54322/postgres');
    vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', 'http://127.0.0.1:54321');
    vi.stubEnv('PLAYWRIGHT_TEST_BASE_URL', 'http://127.0.0.1:3100');
  });

  it.each([
    ['DATABASE_URL', 'postgresql://postgres:secret@db.production.supabase.co:5432/postgres'],
    ['DATABASE_URL', 'postgresql://postgres:secret@127.0.0.1:5432/postgres'],
    ['NEXT_PUBLIC_SUPABASE_URL', 'https://production.supabase.co'],
    ['PLAYWRIGHT_TEST_BASE_URL', 'https://manch.app'],
    ['MANCH_E2E_RESET', ''],
  ])('refuses unsafe %s before connecting or writing', async (name, value) => {
    vi.stubEnv(name, value);
    await expect(resetSeedPasswords()).rejects.toThrow(/disposable local/i);
    expect(database.connect).not.toHaveBeenCalled();
    expect(database.query).not.toHaveBeenCalled();
  });

  it('permits explicitly selected disposable loopback fixtures', async () => {
    await resetSeedPasswords();
    expect(database.connect).toHaveBeenCalledOnce();
    expect(database.query).toHaveBeenCalledTimes(3);
    expect(database.end).toHaveBeenCalledOnce();
  });
});

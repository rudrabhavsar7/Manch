import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, act } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { JoinGigForm } from '@/components/gigs/join-gig-form';
import { CacheManager } from '@/lib/offline/cache-manager';

let lastScanSuccessCallback: ((text: string) => void) | null = null;

vi.mock('html5-qrcode', () => {
  class MockHtml5Qrcode {
    isScanning = false;
    start = vi.fn().mockImplementation((_config: any, _settings: any, onSuccess: (text: string) => void) => {
      this.isScanning = true;
      lastScanSuccessCallback = onSuccess;
      return Promise.resolve();
    });
    stop = vi.fn().mockImplementation(() => {
      this.isScanning = false;
      return Promise.resolve();
    });
  }

  return {
    Html5Qrcode: MockHtml5Qrcode,
  };
});

const mockPush = vi.fn();

vi.mock('next/navigation', () => ({
  useRouter: () => ({
    push: mockPush,
    replace: vi.fn(),
    prefetch: vi.fn(),
    back: vi.fn(),
    forward: vi.fn(),
    refresh: vi.fn(),
  }),
}));

vi.mock('@/lib/offline/cache-manager', () => ({
  CacheManager: {
    cacheSongs: vi.fn().mockResolvedValue(undefined),
    cacheSetlist: vi.fn().mockResolvedValue(undefined),
    cacheGigState: vi.fn().mockResolvedValue(undefined),
  },
}));

const mockGetUser = vi.fn();
const mockAdmission = vi.fn();
const mockFetch = vi.fn(async () => {
  const result = await mockAdmission();
  const body = result.data?.[0] || {error_code:'unavailable'};
  return { status: result.error ? 503 : body.error_code==='rate_limited' ? 429 : body.error_code ? 400 : 200,
    json: async () => body };
});
const mockGigsSelect = vi.fn();
const mockMembersUpsert = vi.fn();
const mockSetlistsSelect = vi.fn();
const mockUsersUpsert = vi.fn();

const mockFrom = vi.fn((table: string) => {
  if (table === 'gigs') {
    return {
      select: mockGigsSelect,
    };
  }
  if (table === 'gig_members') {
    return {
      upsert: mockMembersUpsert,
    };
  }
  if (table === 'setlists') {
    return {
      select: mockSetlistsSelect,
    };
  }
  if (table === 'users') {
    return {
      upsert: mockUsersUpsert,
    };
  }
  return {};
});

vi.mock('@/hooks/use-supabase', () => ({
  useSupabase: () => ({
    auth: {
      getUser: mockGetUser,
    },
    from: mockFrom,
  }),
}));

describe('JoinGigForm', () => {
  const sampleSong = {
    id: 'song-1',
    title: 'Comfortably Numb',
    artist: 'Pink Floyd',
    key: 'Bm',
    bpm: 127,
    content: '[Bm]Hello',
    structure: [],
    owner_id: 'user-1',
    created_at: '2026-01-01',
    updated_at: '2026-01-01',
  };

  const sampleGig = {
    id: 'gig-live-99',
    setlist_id: 'set-1',
    status: 'live',
  };

  const sampleSetlist = {
    id: 'set-1',
    name: 'Friday Live Set',
    owner_id: 'user-admin',
    privacy: 'public',
    created_at: '2026-01-01',
    updated_at: '2026-01-01',
    setlist_songs: [
      {
        id: 'ss-1',
        setlist_id: 'set-1',
        song_id: 'song-1',
        position: 0,
        songs: sampleSong,
      },
    ],
  };

  beforeEach(() => {
    vi.clearAllMocks();
    lastScanSuccessCallback = null;
    vi.stubGlobal('fetch', mockFetch);

    mockGetUser.mockResolvedValue({
      data: { user: { id: 'musician-1', email: 'musician@band.com' } },
    });

    mockGigsSelect.mockImplementation(() => {
      const builder: any = {
        eq: vi.fn((field: string, val: string) => {
          if (field === 'status') {
            return builder;
          }
          if (field === 'id') {
            return {
              single: vi.fn().mockResolvedValue({
                data: { ...sampleGig, id: val },
                error: null,
              }),
            };
          }
          return {
            single: vi.fn().mockResolvedValue({
              data: sampleGig,
              error: null,
            }),
          };
        }),
      };
      return builder;
    });

    mockSetlistsSelect.mockReturnValue({
      eq: vi.fn(() => ({
        single: vi.fn().mockResolvedValue({
          data: sampleSetlist,
          error: null,
        }),
      })),
    });

    mockAdmission.mockResolvedValue({ data: [{ gig_id: sampleGig.id, setlist_id: sampleGig.setlist_id, error_code: null }], error: null });
    mockMembersUpsert.mockResolvedValue({ error: null });
    mockUsersUpsert.mockResolvedValue({ error: null });
  });

  it('renders title, tabs, and PIN form elements', () => {
    render(<JoinGigForm />);

    expect(screen.getAllByText('Join Gig')).toHaveLength(2);
    expect(screen.getByRole('tab', { name: /enter pin/i })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: /scan qr/i })).toBeInTheDocument();
    expect(screen.getByLabelText(/4-digit pin/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /join gig/i })).toBeDisabled();
  });

  it('formats pin input to allow only 4 digits and enables submit button when complete', async () => {
    const user = userEvent.setup();
    render(<JoinGigForm />);

    const pinInput = screen.getByLabelText(/4-digit pin/i);
    const joinButton = screen.getByRole('button', { name: /join gig/i });

    await user.type(pinInput, 'abc12345');
    expect(pinInput).toHaveValue('1234');
    expect(joinButton).toBeEnabled();
  });

  it('joins gig by PIN, adds musician member with onConflict, pre-caches data, and redirects to /gigs/[id]', async () => {
    const user = userEvent.setup();
    render(<JoinGigForm />);

    const pinInput = screen.getByLabelText(/4-digit pin/i);
    await user.type(pinInput, '1234');

    const joinButton = screen.getByRole('button', { name: /join gig/i });
    await user.click(joinButton);

    await waitFor(() => {
      expect(mockFetch).toHaveBeenCalledWith('/api/gigs/join', expect.objectContaining({method:'POST', body:JSON.stringify({pin:'1234'})}));
      expect(mockMembersUpsert).not.toHaveBeenCalled();
      expect(mockGigsSelect).not.toHaveBeenCalled();
      expect(CacheManager.cacheSongs).toHaveBeenCalledWith([sampleSong]);
      expect(CacheManager.cacheSetlist).toHaveBeenCalledWith(sampleSetlist);
      expect(CacheManager.cacheGigState).toHaveBeenCalledWith(
        'gig-live-99',
        'set-1',
        ['song-1'],
      );
      expect(mockPush).toHaveBeenCalledWith('/gigs/gig-live-99');
    });
  });

  it('displays error when no active gig matches the PIN', async () => {
    const user = userEvent.setup();
    mockAdmission.mockResolvedValue({ data: [{ gig_id: null, setlist_id: null, error_code: 'invalid_pin' }], error: null });

    render(<JoinGigForm />);

    const pinInput = screen.getByLabelText(/4-digit pin/i);
    await user.type(pinInput, '9999');

    const joinButton = screen.getByRole('button', { name: /join gig/i });
    await user.click(joinButton);

    expect(
      await screen.findByText('No active gig found with this PIN'),
    ).toBeInTheDocument();
    expect(mockPush).not.toHaveBeenCalled();
    expect(CacheManager.cacheSongs).not.toHaveBeenCalled();
  });

  it('ensures public.users profile exists before authenticated join RPC', async () => {
    const user = userEvent.setup();
    render(<JoinGigForm />);

    await user.type(screen.getByLabelText(/4-digit pin/i), '1234');
    await user.click(screen.getByRole('button', { name: /join gig/i }));

    await waitFor(() => {
      expect(mockUsersUpsert).toHaveBeenCalledWith(
        expect.objectContaining({ id: 'musician-1' }),
        { onConflict: 'id' },
      );
      expect(mockAdmission).toHaveBeenCalled();
    });

    expect(mockUsersUpsert.mock.invocationCallOrder[0]).toBeLessThan(mockAdmission.mock.invocationCallOrder[0]);
  });

  it('shows error and does not redirect when gig_members insert fails', async () => {
    const user = userEvent.setup();
    mockAdmission.mockResolvedValue({
      data: null,
      error: {
        code: '23503',
        message: 'insert or update on table "gig_members" violates foreign key constraint',
      },
    });

    render(<JoinGigForm />);

    await user.type(screen.getByLabelText(/4-digit pin/i), '1234');
    await user.click(screen.getByRole('button', { name: /join gig/i }));

    expect(
      await screen.findByText(/failed to join gig/i),
    ).toBeInTheDocument();
    expect(mockPush).not.toHaveBeenCalled();
  });

  it('switches to QR tab and starts QR scanner', async () => {
    const user = userEvent.setup();
    render(<JoinGigForm />);

    const qrTab = screen.getByRole('tab', { name: /scan qr/i });
    await user.click(qrTab);

    const scanButton = screen.getByRole('button', { name: /scan qr code/i });
    expect(scanButton).toBeInTheDocument();

    await user.click(scanButton);
    expect(lastScanSuccessCallback).not.toBeNull();
  });

  it('joins gig when QR code containing PIN json is scanned', async () => {
    const user = userEvent.setup();
    render(<JoinGigForm />);

    const qrTab = screen.getByRole('tab', { name: /scan qr/i });
    await user.click(qrTab);

    const scanButton = screen.getByRole('button', { name: /scan qr code/i });
    await user.click(scanButton);

    // Simulate QR code scanned with json
    act(() => {
      lastScanSuccessCallback?.(JSON.stringify({ pin: '1234' }));
    });

    await waitFor(() => {
      expect(mockFetch).toHaveBeenCalledWith('/api/gigs/join', expect.objectContaining({method:'POST', body:JSON.stringify({pin:'1234'})}));
      expect(mockPush).toHaveBeenCalledWith('/gigs/gig-live-99');
    });
  });

  it('rejects a QR containing only a public gig ID', async () => {
    const user = userEvent.setup();
    render(<JoinGigForm />);

    const qrTab = screen.getByRole('tab', { name: /scan qr/i });
    await user.click(qrTab);

    const scanButton = screen.getByRole('button', { name: /scan qr code/i });
    await user.click(scanButton);

    // Simulate QR code scanned with gigId
    act(() => {
      lastScanSuccessCallback?.(JSON.stringify({ gigId: 'direct-gig-789' }));
    });

    expect(await screen.findByText(/QR code has no PIN/i)).toBeInTheDocument();
    expect(mockAdmission).not.toHaveBeenCalled();
    expect(mockPush).not.toHaveBeenCalled();
  });
});

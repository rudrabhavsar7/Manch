import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { SongPicker } from '@/components/setlists/song-picker';
import type { Database } from '@/types/database';

type Song = Database['public']['Tables']['songs']['Row'];

const mockGetUser = vi.fn();
const mockSelect = vi.fn();
const mockEq = vi.fn();
const mockOrder = vi.fn();

vi.mock('@/hooks/use-supabase', () => ({
  useSupabase: () => ({
    auth: {
      getUser: mockGetUser,
    },
    from: vi.fn(() => ({
      select: mockSelect,
    })),
  }),
}));

const sampleSongs: Song[] = [
  {
    id: 'song-1',
    title: 'Comfortably Numb',
    artist: 'Pink Floyd',
    key: 'Bm',
    bpm: 127,
    content: '[Bm]Hello',
    structure: [],
    owner_id: 'user-1',
    created_at: '2026-01-01T00:00:00Z',
    updated_at: '2026-01-01T00:00:00Z',
  },
  {
    id: 'song-2',
    title: 'Hotel California',
    artist: 'Eagles',
    key: 'Bm',
    bpm: 147,
    content: '[Bm]On a dark desert highway',
    structure: [],
    owner_id: 'user-1',
    created_at: '2026-01-01T00:00:00Z',
    updated_at: '2026-01-01T00:00:00Z',
  },
  {
    id: 'song-3',
    title: 'Wish You Were Here',
    artist: 'Pink Floyd',
    key: 'G',
    bpm: 60,
    content: '[G]So, so you think you can tell',
    structure: [],
    owner_id: 'user-1',
    created_at: '2026-01-01T00:00:00Z',
    updated_at: '2026-01-01T00:00:00Z',
  },
];

describe('SongPicker', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockGetUser.mockResolvedValue({
      data: { user: { id: 'user-1' } },
    });
    mockSelect.mockReturnValue({ eq: mockEq });
    mockEq.mockReturnValue({ order: mockOrder });
    mockOrder.mockResolvedValue({ data: sampleSongs });
  });

  it('renders "Add Song" trigger button', () => {
    render(<SongPicker onSelect={vi.fn()} />);

    expect(screen.getByRole('button', { name: /add song/i })).toBeInTheDocument();
  });

  it('opens dialog and displays songs when clicked', async () => {
    const user = userEvent.setup();
    render(<SongPicker onSelect={vi.fn()} />);

    await user.click(screen.getByRole('button', { name: /add song/i }));

    expect(await screen.findByText('Add Song to Setlist')).toBeInTheDocument();
    expect(await screen.findByText('Comfortably Numb')).toBeInTheDocument();
    expect(screen.getByText('Hotel California')).toBeInTheDocument();
    expect(screen.getByText('Wish You Were Here')).toBeInTheDocument();
  });

  it('excludes songs passed in excludeSongIds', async () => {
    const user = userEvent.setup();
    render(<SongPicker excludeSongIds={['song-2']} onSelect={vi.fn()} />);

    await user.click(screen.getByRole('button', { name: /add song/i }));

    expect(await screen.findByText('Comfortably Numb')).toBeInTheDocument();
    expect(screen.queryByText('Hotel California')).not.toBeInTheDocument();
    expect(screen.getByText('Wish You Were Here')).toBeInTheDocument();
  });

  it('filters songs by search term matching title or artist', async () => {
    const user = userEvent.setup();
    render(<SongPicker onSelect={vi.fn()} />);

    await user.click(screen.getByRole('button', { name: /add song/i }));
    await screen.findByText('Comfortably Numb');

    const searchInput = screen.getByLabelText('Search songs');
    await user.type(searchInput, 'Floyd');

    expect(screen.getByText('Comfortably Numb')).toBeInTheDocument();
    expect(screen.getByText('Wish You Were Here')).toBeInTheDocument();
    expect(screen.queryByText('Hotel California')).not.toBeInTheDocument();

    // Now search for something not found
    await user.clear(searchInput);
    await user.type(searchInput, 'NonExistentSong');

    expect(await screen.findByText('No songs found')).toBeInTheDocument();
  });

  it('calls onSelect with chosen song and closes dialog', async () => {
    const user = userEvent.setup();
    const handleSelect = vi.fn();
    render(<SongPicker onSelect={handleSelect} />);

    await user.click(screen.getByRole('button', { name: /add song/i }));
    const songButton = await screen.findByText('Hotel California');

    await user.click(songButton);

    expect(handleSelect).toHaveBeenCalledWith(sampleSongs[1]);
    await waitFor(() => {
      expect(screen.queryByText('Add Song to Setlist')).not.toBeInTheDocument();
    });
  });

  it('shows only 20 songs per page and advances with compact pagination controls', async () => {
    const user = userEvent.setup();
    const manySongs = Array.from({ length: 23 }, (_, index) => ({
      ...sampleSongs[0],
      id: `song-${index + 1}`,
      title: `Song ${index + 1}`,
    }));
    mockOrder.mockResolvedValue({ data: manySongs });
    render(<SongPicker onSelect={vi.fn()} />);

    await user.click(screen.getByRole('button', { name: /add song/i }));

    expect(await screen.findByText('Song 1')).toBeInTheDocument();
    expect(screen.getByText('Song 20')).toBeInTheDocument();
    expect(screen.queryByText('Song 21')).not.toBeInTheDocument();
    expect(screen.getByText('1–20 of 23')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Previous' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Next' })).toBeEnabled();

    await user.click(screen.getByRole('button', { name: 'Next' }));
    expect(screen.queryByText('Song 1')).not.toBeInTheDocument();
    expect(screen.getByText('Song 21')).toBeInTheDocument();
    expect(screen.getByRole('navigation', { name: 'Song pagination' })).toHaveTextContent('21–23 of 23');
    expect(screen.getByRole('button', { name: 'Previous' })).toBeEnabled();
    expect(screen.getByRole('button', { name: 'Next' })).toBeDisabled();
  });

  it('resets to first page when search changes and hides pagination for 20 or fewer results', async () => {
    const user = userEvent.setup();
    const manySongs = Array.from({ length: 23 }, (_, index) => ({
      ...sampleSongs[0],
      id: `song-${index + 1}`,
      title: `Song ${index + 1}`,
      artist: index === 0 ? 'Target Artist' : 'Other Artist',
    }));
    mockOrder.mockResolvedValue({ data: manySongs });
    render(<SongPicker onSelect={vi.fn()} />);

    await user.click(screen.getByRole('button', { name: /add song/i }));
    await screen.findByText('Song 1');
    await user.click(screen.getByRole('button', { name: 'Next' }));
    await user.type(screen.getByLabelText('Search songs'), 'Target');

    expect(screen.getByText('Song 1')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Previous' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Next' })).not.toBeInTheDocument();
    expect(screen.queryByText(/of 23/)).not.toBeInTheDocument();
  });

  it('clamps current page when exclusions shrink the result set', async () => {
    const user = userEvent.setup();
    const manySongs = Array.from({ length: 23 }, (_, index) => ({
      ...sampleSongs[0],
      id: `song-${index + 1}`,
      title: `Song ${index + 1}`,
    }));
    mockOrder.mockResolvedValue({ data: manySongs });
    const { rerender } = render(<SongPicker onSelect={vi.fn()} />);

    await user.click(screen.getByRole('button', { name: /add song/i }));
    await screen.findByText('Song 1');
    await user.click(screen.getByRole('button', { name: 'Next' }));
    rerender(<SongPicker excludeSongIds={manySongs.slice(0, 5).map((song) => song.id)} onSelect={vi.fn()} />);

    await screen.findByText('Song 18');
    expect(screen.getByText('Song 23')).toBeInTheDocument();
    expect(screen.getByText('Song 18')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Next' })).not.toBeInTheDocument();
  });
});

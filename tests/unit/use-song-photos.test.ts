import { describe, expect, it, vi } from 'vitest';
import { renderHook, waitFor } from '@testing-library/react';
import { useSongPhotos } from '@/hooks/use-song-photos';

const { createSignedUrl } = vi.hoisted(() => ({
  createSignedUrl: vi.fn().mockResolvedValue({
    data: { signedUrl: 'https://example.com/photo.jpg' },
  }),
}));

vi.mock('@/lib/supabase/client', () => ({
  createClient: () => ({
    from: () => ({
      select: () => ({
        eq: () => ({
          order: () => Promise.resolve({
            data: [{
              id: 'photo-1',
              song_id: 'song-1',
              storage_path: 'owner/song-1/photo.jpg',
              position: 0,
              rotation_degrees: 270,
              created_at: '',
            }],
            error: null,
          }),
        }),
      }),
    }),
    storage: {
      from: () => ({ createSignedUrl }),
    },
  }),
}));

describe('useSongPhotos', () => {
  it('loads each persisted rotation with its signed photo URL', async () => {
    const { result } = renderHook(() => useSongPhotos('song-1'));

    await waitFor(() => {
      expect(result.current).toEqual([{
        id: 'photo-1',
        url: 'https://example.com/photo.jpg',
        rotation: 270,
        loadedAt: expect.any(Number),
      }]);
    });
  });
});

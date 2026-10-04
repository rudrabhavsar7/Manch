import { describe, it, expect, beforeEach } from 'vitest';
import { useUIStore } from '@/stores/ui-store';

describe('UI Store Photo & View Controls', () => {
  beforeEach(() => {
    useUIStore.setState({
      photoScale: 1,
      photoIndex: 0,
      photoCount: 0,
      isViewingPhoto: false,
      photoId: null,
      photoRotation: 0,
      savedPhotoRotations: {},
      savedPhotoRotationVersions: {},
    });
  });

  it('updates and resets photo scale', () => {
    expect(useUIStore.getState().photoScale).toBe(1);
    useUIStore.getState().setPhotoScale(1.5);
    expect(useUIStore.getState().photoScale).toBe(1.5);
    useUIStore.getState().resetPhotoScale();
    expect(useUIStore.getState().photoScale).toBe(1);
  });

  it('updates photo index and photo count', () => {
    useUIStore.getState().setPhotoCount(3);
    expect(useUIStore.getState().photoCount).toBe(3);
    useUIStore.getState().setPhotoIndex(2);
    expect(useUIStore.getState().photoIndex).toBe(2);
  });

  it('toggles isViewingPhoto', () => {
    expect(useUIStore.getState().isViewingPhoto).toBe(false);
    useUIStore.getState().setIsViewingPhoto(true);
    expect(useUIStore.getState().isViewingPhoto).toBe(true);
  });

  it('tracks temporary rotation separately from saved rotation', () => {
    useUIStore.getState().setPhotoContext('photo-1', 90);

    expect(useUIStore.getState().photoId).toBe('photo-1');
    expect(useUIStore.getState().photoRotation).toBe(90);

    useUIStore.getState().rotatePhoto();
    expect(useUIStore.getState().photoRotation).toBe(180);
    expect(useUIStore.getState().savedPhotoRotations['photo-1']).toBe(90);

    useUIStore.getState().markPhotoRotationSaved('photo-1', 180);
    expect(useUIStore.getState().savedPhotoRotations['photo-1']).toBe(180);
  });

  it('uses a live saved rotation when returning to a photo', () => {
    useUIStore.getState().markPhotoRotationSaved('photo-2', 270);
    useUIStore.getState().setPhotoContext('photo-2', 0);

    expect(useUIStore.getState().photoRotation).toBe(270);
  });

  it('accepts a freshly fetched saved rotation unless current photo is locally dirty', () => {
    useUIStore.getState().setPhotoContext('photo-1', 0, 100);
    useUIStore.getState().setPhotoContext('photo-1', 90, 200);
    expect(useUIStore.getState().photoRotation).toBe(90);

    useUIStore.getState().rotatePhoto();
    useUIStore.getState().setPhotoContext('photo-1', 270, 300);
    expect(useUIStore.getState().photoRotation).toBe(180);
    expect(useUIStore.getState().savedPhotoRotations['photo-1']).toBe(270);
  });

  it('replaces an off-screen cached rotation with a newer database load', () => {
    useUIStore.getState().markPhotoRotationSaved('photo-2', 90, 100);
    useUIStore.getState().setPhotoContext('photo-2', 270, 200);

    expect(useUIStore.getState().photoRotation).toBe(270);
    expect(useUIStore.getState().savedPhotoRotations['photo-2']).toBe(270);
  });
});

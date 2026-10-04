import { create } from 'zustand';
import { persist } from 'zustand/middleware';

export type PhotoRotation = 0 | 90 | 180 | 270;

interface UIState {
  theme: 'dark' | 'light';
  fontSize: number;
  scrollLock: boolean;
  autoScroll: boolean;
  autoScrollSpeed: number;
  transposeMap: Record<string, number>;
  photoScale: number;
  photoIndex: number;
  photoCount: number;
  isViewingPhoto: boolean;
  photoId: string | null;
  photoRotation: PhotoRotation;
  savedPhotoRotations: Record<string, PhotoRotation>;
  savedPhotoRotationVersions: Record<string, number>;
  
  setTheme: (theme: 'dark' | 'light') => void;
  setFontSize: (size: number) => void;
  setScrollLock: (lock: boolean) => void;
  setAutoScroll: (auto: boolean) => void;
  setAutoScrollSpeed: (speed: number) => void;
  setTranspose: (songId: string, amount: number) => void;
  getTranspose: (songId: string) => number;
  setPhotoScale: (scale: number) => void;
  resetPhotoScale: () => void;
  setPhotoIndex: (index: number) => void;
  setPhotoCount: (count: number) => void;
  setIsViewingPhoto: (isViewing: boolean) => void;
  setPhotoContext: (photoId: string, savedRotation: PhotoRotation, loadedAt?: number) => void;
  setPhotoRotation: (rotation: PhotoRotation) => void;
  rotatePhoto: () => void;
  markPhotoRotationSaved: (photoId: string, rotation: PhotoRotation, savedAt?: number) => void;
  applySavedPhotoRotation: (photoId: string, rotation: PhotoRotation, savedAt?: number) => void;
}

export const useUIStore = create<UIState>()(
  persist(
    (set, get) => ({
      theme: 'dark',
      fontSize: 16,
      scrollLock: false,
      autoScroll: false,
      autoScrollSpeed: 50,
      transposeMap: {},
      photoScale: 1,
      photoIndex: 0,
      photoCount: 0,
      isViewingPhoto: false,
      photoId: null,
      photoRotation: 0,
      savedPhotoRotations: {},
      savedPhotoRotationVersions: {},

      setTheme: (theme) => set({ theme }),
      setFontSize: (size) => set({ fontSize: size }),
      setScrollLock: (lock) => set({ scrollLock: lock }),
      setAutoScroll: (auto) => set({ autoScroll: auto }),
      setAutoScrollSpeed: (speed) => set({ autoScrollSpeed: speed }),
      setTranspose: (songId, amount) => set((state) => ({
        transposeMap: {
          ...state.transposeMap,
          [songId]: amount
        }
      })),
      getTranspose: (songId) => get().transposeMap[songId] || 0,
      setPhotoScale: (scale) => set({ photoScale: scale }),
      resetPhotoScale: () => set({ photoScale: 1 }),
      setPhotoIndex: (index) => set({ photoIndex: index }),
      setPhotoCount: (count) => set({ photoCount: count }),
      setIsViewingPhoto: (isViewing) => set({ isViewingPhoto: isViewing }),
      setPhotoContext: (photoId, savedRotation, loadedAt = 0) => set((state) => {
        const previousSaved = state.savedPhotoRotations[photoId];
        const previousVersion = state.savedPhotoRotationVersions[photoId] ?? -Infinity;
        const incomingIsNewer = loadedAt >= previousVersion;
        const baseline = incomingIsNewer ? savedRotation : (previousSaved ?? savedRotation);
        const samePhoto = state.photoId === photoId;
        const locallyDirty = samePhoto
          && previousSaved !== undefined
          && state.photoRotation !== previousSaved;
        return {
          photoId,
          photoRotation: locallyDirty ? state.photoRotation : baseline,
          savedPhotoRotations: {
            ...state.savedPhotoRotations,
            [photoId]: baseline,
          },
          savedPhotoRotationVersions: {
            ...state.savedPhotoRotationVersions,
            [photoId]: Math.max(previousVersion, loadedAt),
          },
        };
      }),
      setPhotoRotation: (photoRotation) => set({ photoRotation }),
      rotatePhoto: () => set((state) => ({
        photoRotation: ((state.photoRotation + 90) % 360) as PhotoRotation,
      })),
      markPhotoRotationSaved: (photoId, rotation, savedAt = Date.now()) => set((state) => {
        if (savedAt < (state.savedPhotoRotationVersions[photoId] ?? -Infinity)) return state;
        return {
          savedPhotoRotations: { ...state.savedPhotoRotations, [photoId]: rotation },
          savedPhotoRotationVersions: { ...state.savedPhotoRotationVersions, [photoId]: savedAt },
        };
      }),
      applySavedPhotoRotation: (photoId, rotation, savedAt = Date.now()) => set((state) => {
        if (savedAt < (state.savedPhotoRotationVersions[photoId] ?? -Infinity)) return state;
        return {
          savedPhotoRotations: { ...state.savedPhotoRotations, [photoId]: rotation },
          savedPhotoRotationVersions: { ...state.savedPhotoRotationVersions, [photoId]: savedAt },
          ...(state.photoId === photoId ? { photoRotation: rotation } : {}),
        };
      }),
    }),
    {
      name: 'ui-storage',
      partialize: (state) => ({
        theme: state.theme,
        fontSize: state.fontSize,
        autoScrollSpeed: state.autoScrollSpeed,
        transposeMap: state.transposeMap,
      }),
    }
  )
);

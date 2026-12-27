export * from '../electron/types';
import type { DiskLensAPI } from '../electron/preload';

declare global {
  interface Window {
    diskLens: DiskLensAPI;
  }
}

import type { LoopiApi } from '@shared/types';

declare global {
  interface Window {
    loopi: LoopiApi;
  }
}

export {};

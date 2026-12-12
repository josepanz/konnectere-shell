/// <reference types="vite/client" />

declare const __APP_VERSION__: string;
declare const __BUILD_TIME__: string;

interface Window {
  /** Config runtime inyectada por `/config/env.js` (ver src/config/env.ts). */
  __KNX_ENV__?: Record<string, unknown>;
}

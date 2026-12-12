import type { KonnectereModule } from '@konnectere/contracts';
import { authModule } from '@/auth';
// import { adminModule } from '@konnectere/admin-web';
// import { crmModule } from '@konnectere/crm-web';
// import { contentModule } from '@konnectere/content-web';

/**
 * ÚNICO punto para agregar un MFE en build-time: agregá su manifest a esta lista
 * (y su dependencia en package.json). Navegación, rutas, permisos y contexto salen solos del manifest.
 * Para modo Module Federation en runtime ver `/config/remotes.json` (README).
 */
export const registeredModules: readonly KonnectereModule[] = [
  authModule,
  // adminModule,
  // crmModule,
  // contentModule,
];

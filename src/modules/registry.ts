import type { KonnectereModule } from '@konnectere/contracts';
import { authModule } from '@/auth';
// mfe:imports:start
import { adminModule } from '@konnectere/admin-web';
import { crmModule } from '@konnectere/crm-web';
import { contentModule } from '@konnectere/content-web';
// mfe:imports:end

/**
 * ÚNICO punto para agregar un MFE en build-time. Se mantiene con `pnpm mfe:add <id>` (instala el paquete,
 * agrega el import y el registro entre los marcadores `mfe:*`; ver README). Navegación, rutas, permisos y contexto
 * salen solos del manifest. Para modo Module Federation en runtime ver `/config/remotes.json` (README).
 */
export const registeredModules: readonly KonnectereModule[] = [
  authModule,
  // mfe:modules:start
  adminModule,
  crmModule,
  contentModule,
  // mfe:modules:end
];
